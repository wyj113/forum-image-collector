import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

test('panel flow: failures stay retryable; concurrent duplicate originals wait for actual success',async()=>{
  const html=await readFile(new URL('../extension/panel.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'https://extension.example/panel.html?tab=42'});
  const forum=new JSDOM('<title>测试帖子 · Page 9</title><article class="message--post" id="js-post-169"><header class="message-attribution"><a>#169</a></header><article class="message-body"><div class="bbWrapper"><a href="https://images.example/img/one"><img class="bbImage" src="https://media.image-cdn.example/images4/thumb1.jpg"></a><a href="https://images.example/img/two"><img class="bbImage" src="https://media.image-cdn.example/images4/thumb2.jpg"></a><a href="https://unknown.test/view/3"><img class="bbImage" src="https://media.image-cdn.example/images4/thumb3.jpg"></a></div></article></article>',{url:'https://forum.example/threads/example.1/page-9'});
  const globals=['window','document','location','chrome','fetch','createImageBitmap'];
  const previous=new Map(globals.map(key=>[key,globalThis[key]]));
  let fail=true,downloadCount=0,fetchCount=0;
  Object.assign(globalThis,{
    window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{tabs:{get:async()=>({url:forum.window.location.href})},scripting:{executeScript:async({func})=>[{result:func(forum.window.document)}]},runtime:{sendMessage:async()=>({url:'https://media.image-cdn.example/images4/same.jpg'})},downloads:{download:async opts=>{assert.match(opts.filename,/^帖子图片\/example\.1_page-9\/001_post-169\.jpg$/);downloadCount++;return 10;},search:async()=>[{state:'complete'}]}},
    fetch:async()=>{fetchCount++;await new Promise(r=>setTimeout(r,20));if(fail)throw Error('模拟网络失败');return {ok:true,url:'https://media.image-cdn.example/images4/same.jpg',blob:async()=>new Blob(['fixture'],{type:'image/jpeg'})};},
    createImageBitmap:async()=>({width:1536,height:2048,close(){}})
  });
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<100;i++){if(condition())return;await new Promise(r=>setTimeout(r,10));}throw Error('UI did not settle');};
  try {
    globalThis.chrome.permissions={request:async()=>true,contains:async()=>true};
    await import('../extension/panel.js');
    await until(()=>$('grid').children.length===3);
    assert.equal($('download').disabled,true);
    $('resolve').click();await until(()=>$('status').textContent.startsWith('解析结束'));
    assert.equal($('grid').querySelectorAll('input:checked').length,2);
    assert.equal($('grid').querySelectorAll('input:disabled').length,1);
    // Produce a static, no-network visual fixture of the real rendered UI.
    const preview=dom.window.document.documentElement.cloneNode(true);
    preview.querySelector('script')?.remove();
    preview.querySelector('link').setAttribute('href','../extension/panel.css');
    preview.querySelectorAll('.picture img').forEach((el,index)=>{el.setAttribute('src','data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="250" height="300"><rect width="250" height="300" fill="${['#d7e8de','#e6ddd1','#dce3e9'][index]}"/><circle cx="125" cy="115" r="38" fill="#fff" opacity=".7"/><path d="M30 270L108 165l45 60 30-32 45 77" fill="#668877" opacity=".45"/><text x="125" y="35" text-anchor="middle" fill="#4b6255" font-size="14">预览示例 ${index+1}</text></svg>`));});
    await mkdir(new URL('../preview/',import.meta.url),{recursive:true});
    await writeFile(new URL('../preview/index.html',import.meta.url),'<!doctype html>'+preview.outerHTML);
    $('download').click();await until(()=>$('status').textContent.startsWith('下载结束'));
    assert.equal(downloadCount,0);
    assert.equal($('grid').querySelectorAll('.state.error').length,2,'both duplicates must report failure, not falsely claim saved');
    assert.equal($('grid').querySelectorAll('input:checked').length,2,'failed pictures remain selected for retry');
    fail=false;
    $('download').click();await until(()=>$('grid').querySelectorAll('.state.done').length===2);
    assert.equal(downloadCount,1,'same original saved once');
    assert.equal(fetchCount,2,'one failed attempt plus one successful shared attempt');
    assert.equal($('download').disabled,true);
  } finally {for(const key of globals){if(previous.get(key)===undefined)delete globalThis[key];else globalThis[key]=previous.get(key);}dom.window.close();forum.window.close();}
});
