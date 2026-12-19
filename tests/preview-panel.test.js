import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

test('a preview the page cannot load is read with site access, after a click when access is missing',async()=>{
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const thread='https://forum.example/threads/example.12/';
  const pictures=[1,2].map(id=>({id,post:'7',kind:'host',source:`https://images.example/img/p${id}`,original:'',preview:`https://thumbs.example/p${id}.jpg`}));
  const granted=new Set(['https://forum.example/*']);const asked=[],reads=[];
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async o=>{asked.push(...o.origins);o.origins.forEach(x=>granted.add(x));return true;},contains:async o=>o.origins.every(x=>granted.has(x))},
      tabs:{get:async()=>({url:thread})},scripting:{executeScript:async()=>[{result:{url:thread,title:'Example',posts:1,items:pictures}}]},runtime:{sendMessage:async()=>({})}},
    fetch:async(url,options)=>{reads.push(url);assert.equal(options.credentials,'include');return {ok:true,status:200,blob:async()=>new Blob(['x'],{type:'image/jpeg'})};}});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('UI did not settle');};
  try{
    await import('../extension/panel.js?preview-fallback');await until(()=>$('grid').children.length===2);
    const imgs=[...$('grid').querySelectorAll('img')];
    imgs[0].dispatchEvent(new dom.window.Event('error'));
    await until(()=>!$('videoPreviews').hidden);
    assert.equal(reads.length,0,'nothing is read without access');
    assert.equal($('videoPreviews').textContent,'加载预览');
    $('videoPreviews').click();
    await until(()=>imgs[0].src.startsWith('blob:'));
    assert.deepEqual(asked,['https://thumbs.example/*']);
    imgs[1].dispatchEvent(new dom.window.Event('error'));
    await until(()=>imgs[1].src.startsWith('blob:'));
    assert.deepEqual(reads,['https://thumbs.example/p1.jpg','https://thumbs.example/p2.jpg']);
    imgs[1].dispatchEvent(new dom.window.Event('error'));
    await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(reads.length,2,'a failed or replaced preview is not retried in a loop');
    assert.equal($('download').disabled,true,'previews never make a picture downloadable');
  }finally{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();}
});

test('after resolving, a broken preview is replaced by the original while working previews are kept',async()=>{
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const thread='https://forum.example/threads/example.12/';
  const pictures=[1,2].map(id=>({id,post:'7',kind:'host',source:`https://images.example/img/p${id}`,original:'',preview:`https://thumbs.example/p${id}.jpg`}));
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async()=>true,contains:async()=>true},tabs:{get:async()=>({url:thread})},
      scripting:{executeScript:async()=>[{result:{url:thread,title:'Example',posts:1,items:pictures}}]},
      runtime:{sendMessage:async m=>({url:`https://media.image-cdn.example/images4/${m.url.split('/').pop()}.jpg`})}},
    fetch:async()=>({ok:false,status:403,blob:async()=>new Blob(['<html>'],{type:'text/html'})})});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('UI did not settle');};
  try{
    await import('../extension/panel.js?preview-original');await until(()=>$('grid').children.length===2);
    const imgs=[...$('grid').querySelectorAll('img')];
    imgs[0].dispatchEvent(new dom.window.Event('error'));       // thumbnail blocked, fallback read also refused
    imgs[1].dispatchEvent(new dom.window.Event('load'));        // thumbnail fine
    await new Promise(resolve=>setTimeout(resolve,50));
    $('resolve').click();await until(()=>/2/.test($('download').textContent)&&!$('rescan').disabled);
    assert.equal(imgs[0].src,'https://media.image-cdn.example/images4/p1.jpg');
    assert.equal(imgs[1].src,'https://thumbs.example/p2.jpg');
  }finally{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();}
});
