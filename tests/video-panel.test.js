import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

test('video pages resolve to signed links, save through Chrome downloads with a fresh link, and skip image checks',async()=>{
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch','createImageBitmap'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const thread='https://forum.example/threads/example.12/';
  const videos=[1,2].map(id=>({id,post:'5',kind:'video-page',source:`https://video.example/d/v${id}`,original:'',preview:''}));
  const messages=[],downloads=[],requests=[];let fetched=0,pages=0,sign=0;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async options=>{requests.push(...options.origins);return true;},contains:async()=>true},
      tabs:{get:async()=>({url:thread}),create:async()=>({id:9})},
      scripting:{executeScript:async()=>[{result:{url:thread,title:'Example',posts:1,items:videos}}]},
      runtime:{sendMessage:async message=>{messages.push(message);const id=message.url.split('/').pop();return {url:`https://files.example/${id}.mp4?sig=${++sign}`,name:`clip ${id}.mp4`,thumb:`https://cdn.example/${id}.jpg`};}},
      downloads:{download:async options=>{downloads.push(options);return downloads.length;},search:async()=>[{state:'complete'}]}},
    // Only the video page HTML may be read (for its share image); video files never are.
    fetch:async url=>{
      if(/^https:\/\/video\.example\/d\/v\d$/.test(url)){pages++;const id=url.split('/').pop();return {ok:true,status:200,text:async()=>`<meta content="https://cdn.example/page-${id}.jpg" property="og:image">`};}
      fetched++;throw Error('videos must not be fetched into memory');},
    createImageBitmap:async()=>{throw Error('videos are not decoded');}});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('UI did not settle');};
  try{
    await import('../extension/panel.js?video');await until(()=>$('grid').children.length===2);
    assert.equal($('grid').querySelector('.type').textContent,'视频');
    await until(()=>$('grid').querySelector('img').src==='https://cdn.example/page-v1.jpg');
    assert.equal(pages,2,'each video page is read once for its preview');
    assert.equal($('videoPreviews').hidden,true,'access already allowed, no button');
    assert.equal($('resolve').disabled,false);
    $('resolve').click();await until(()=>/2/.test($('download').textContent)&&!$('rescan').disabled);
    assert.ok(messages.every(m=>m.type==='video'));
    assert.equal($('grid').querySelector('img').src,'https://cdn.example/page-v1.jpg','an existing preview is kept after resolving');
    assert.equal($('dedup').disabled,true,'videos are not part of exact-image checks');
    $('folder').value='thread_page-1';
    $('download').click();await until(()=>downloads.length===2&&!$('rescan').disabled);
    assert.equal(fetched,0);
    assert.deepEqual(downloads.map(d=>d.filename).sort(),['帖子图片/thread_page-1/001_clip v1.mp4','帖子图片/thread_page-1/002_clip v2.mp4']);
    assert.ok(downloads.every(d=>/sig=[3-4]$/.test(d.url)),'each save uses a link signed after resolving');
    assert.ok(requests.every(origin=>origin==='https://video.example/*'),'only the video page origin is requested');
    assert.match($('summary').textContent,/2 张已完成/);
  }finally{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();}
});

test('without access to the video site, previews wait for an explicit click',async()=>{
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const thread='https://forum.example/threads/example.12/';let granted=false,pages=0;const asked=[];
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async o=>{asked.push(...o.origins);granted=true;return true;},contains:async()=>granted},tabs:{get:async()=>({url:thread})},
      scripting:{executeScript:async()=>[{result:{url:thread,title:'Example',posts:1,items:[{id:1,post:'5',kind:'video-page',source:'https://video.example/d/v1',original:'',preview:''}]}}]},runtime:{sendMessage:async()=>({})}},
    fetch:async()=>{pages++;return {ok:true,status:200,text:async()=>`<meta property='og:image' content='https://cdn.example/v1.jpg?a=1&amp;b=2'>`};}});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('UI did not settle');};
  try{
    await import('../extension/panel.js?video-preview-access');await until(()=>!$('videoPreviews').hidden);
    assert.equal(pages,0,'nothing is read before access is allowed');
    $('videoPreviews').click();await until(()=>$('grid').querySelector('img').src==='https://cdn.example/v1.jpg?a=1&b=2');
    assert.deepEqual(asked,['https://video.example/*']);assert.equal($('videoPreviews').hidden,true);
  }finally{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();}
});
