import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const tile='<div class="theItem"><span class="type-Image"></span><img class="grid-images_box-img" src="https://static.thumbs.example/thumbs/one.png"><p class="theName">19.jpg</p><a href="/f/one"></a></div>';
for(const fromForum of [false,true])test(`Gallery ${fromForum?'forum expansion':'album entry'} preserves selection and refreshes signed URL at download`,async()=>{
  const html=await readFile(new URL('../extension/panel.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'https://extension.example/panel.html?tab=42'});
  const album=new JSDOM(`<h1>Sample Album</h1><div id="galleryGrid">${tile}</div>`,{url:'https://gallery.example/a/ALBUM'});
  const source=fromForum ? new JSDOM('<article class="message--post" id="js-post-511"><div class="message-body"><div class="bbWrapper"><a href="https://gallery.example/a/ALBUM">Sample Album</a></div></div></article>',{url:'https://forum.example/threads/test.1/page-26'}) : album;
  const keys=['window','document','location','chrome','fetch','createImageBitmap'];
  const old=new Map(keys.map(k=>[k,globalThis[k]]));
  let resolutions=0,saved=0;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{tabs:{get:async()=>({url:source.window.location.href})},scripting:{executeScript:async({func})=>[{result:func(source.window.document)}]},runtime:{sendMessage:async msg=>{
      if(msg.type==='album'){const {scanGallery}=await import('../extension/core.js');return {album:scanGallery(album.window.document)};}
      resolutions++;return {url:`https://edge1.cdn.example/storage/media/original.jpg?token=fresh${resolutions}`};
    }},downloads:{download:async options=>{assert.ok(options.filename.endsWith('_19.jpg'));saved++;return 1;},search:async()=>[{state:'complete'}]}},
    fetch:async url=>{assert.match(url,/token=fresh2$/,'must refresh immediately before save');return {ok:true,url,blob:async()=>new Blob(['image'],{type:'image/jpeg'})};},
    createImageBitmap:async()=>({width:8000,height:12000,close(){}})});
  const $=id=>dom.window.document.getElementById(id);
  const until=async cond=>{for(let i=0;i<100;i++){if(cond())return;await new Promise(r=>setTimeout(r,10));}throw Error('UI did not settle: '+$('status').textContent);};
  try{
    globalThis.chrome.permissions={request:async()=>true,contains:async()=>true};
    await import(`../extension/panel.js?gallery=${fromForum}`);
    if(fromForum){
      await until(()=>!!$('albums')?.querySelector('button'));assert.equal($('grid').children.length,0);
      const preview=dom.window.document.documentElement.cloneNode(true);preview.querySelector('script')?.remove();preview.querySelector('link').href='../extension/panel.css';
      await mkdir(new URL('../preview/',import.meta.url),{recursive:true});await writeFile(new URL('../preview/gallery.html',import.meta.url),'<!doctype html>'+preview.outerHTML);
      $('albums').querySelector('button').click();
    }
    await until(()=>$('grid').children.length===1);
    assert.equal($('download').disabled,true);
    $('resolve').click();await until(()=>$('status').textContent.startsWith('解析结束'));
    $('download').click();await until(()=>$('grid').querySelector('.state.done'));
    assert.equal(resolutions,2);assert.equal(saved,1);
    assert.equal($('grid').querySelectorAll('img').length,1);
  }finally{for(const k of keys){if(old.get(k)===undefined)delete globalThis[k];else globalThis[k]=old.get(k);}dom.window.close();album.window.close();if(fromForum)source.window.close();}
});
