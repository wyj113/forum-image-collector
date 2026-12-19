import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {scanFolder} from '../extension/core.js';
const base='https://files.example/f/FOLDER';
const tile=(slug,name,type='images')=>`<div class="file-item" data-type="${type}" data-name="${name}" onclick="window.location.href='/d/${slug}'"><div class="file-preview"><img src="/t/${slug}" alt="${name}"></div><div class="file-info"><div class="file-name">${name}</div><div class="file-meta">12.5 MB</div></div><button class="download-btn" onclick="event.stopPropagation(); downloadFile('${slug}')">↓</button></div>`;
const pages={1:tile('a','00.jpg')+tile('clip','clip.mp4','videos')+tile('b','01.jpg'),2:tile('c','02.png')};
function page(number){
  const nav=`<div class="pagination"><span class="page-info">${number} / 2</span>${number===1?'<a href="?page=2" class="page-link">→</a>':'<a href="?page=1" class="page-link">←</a>'}</div>`;
  const dom=new JSDOM(`<h1 class="folder-title">Sample Folder</h1>${nav}<div id="filesGrid">${pages[number]}</div>`,{url:base+(number===1?'':`?page=${number}`)});
  const result=scanFolder(dom.window.document);dom.window.close();return result;
}

test('folder page entry collects every folder page, resolves file pages and saves with file names',async()=>{
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch','createImageBitmap'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const listed=[],requests=[],saved=[];let resolutions=0;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async options=>{requests.push(options.origins);return true;},contains:async()=>true},
      tabs:{get:async()=>({url:base})},
      scripting:{executeScript:async({func})=>{assert.equal(func.name,'scanFolder');return [{result:page(1)}];}},
      runtime:{sendMessage:async message=>{
        if(message.type==='threadPage'){const number=Number(new URL(message.url).searchParams.get('page')||1);listed.push(message.url);return {page:page(number)};}
        if(message.type==='resolve'){resolutions++;return {url:`https://node${resolutions%2+1}.cdn.example/v2/${message.url.split('/').pop()}.jpg?token=fresh${resolutions}`};}
        throw Error('unexpected message');
      }},
      downloads:{download:async options=>{saved.push(options.filename);return saved.length;},search:async()=>[{state:'complete'}]}},
    fetch:async(url,options)=>{assert.equal(options.redirect,'error');return {ok:true,url,blob:async()=>new Blob(['image'],{type:'image/jpeg'})};},
    createImageBitmap:async()=>({width:4000,height:6000,close(){}})});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<300;i++){if(condition())return;await new Promise(r=>setTimeout(r,10));}throw Error('UI did not settle: '+$('status').textContent);};
  try{
    await import('../extension/panel.js?folder');await until(()=>$('grid').children.length===2);
    assert.equal($('folder').value,'Sample Folder_FOLDER');
    assert.equal($('scanThread').hidden,false);assert.equal($('scanThread').textContent,'扫描文件夹全部页');
    $('scanThread').click();await until(()=>!$('rescan').disabled&&$('grid').children.length===3);
    assert.deepEqual(listed,[base,base+'?page=2']);
    assert.deepEqual(requests,[['https://files.example/*']]);
    assert.match($('status').textContent,/文件夹扫描完成.*2\/2 页，3 张图片。/);assert.doesNotMatch($('status').textContent,/相册/);
    assert.equal($('folder').value,'Sample Folder_FOLDER','folder name covers all pages');
    assert.deepEqual([...$('grid').querySelectorAll('.post')].map(x=>x.textContent),['00.jpg','01.jpg','02.png']);
    $('resolve').click();await until(()=>$('status').textContent.startsWith('解析结束'));
    assert.equal($('grid').querySelectorAll('input:checked').length,3);
    $('download').click();await until(()=>$('grid').querySelectorAll('.state.done').length===3);
    assert.deepEqual(requests.at(-1).sort(),['https://files.example/*','https://node1.cdn.example/*','https://node2.cdn.example/*']);
    assert.equal(resolutions,6,'signed file addresses are refreshed before each save');
    assert.deepEqual(saved.sort(),['帖子图片/Sample Folder_FOLDER/001_00.jpg','帖子图片/Sample Folder_FOLDER/002_01.jpg','帖子图片/Sample Folder_FOLDER/003_02.jpg']);
  }finally{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();}
});
