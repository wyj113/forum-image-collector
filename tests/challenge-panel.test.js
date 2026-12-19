import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';

// Anti-bot checks pause the queue, offer the check page in a visible tab, and retry on request.
async function harness(name,{resolveReply,fetchReply}){
  const dom=new JSDOM(await readFile(new URL('../extension/panel.html',import.meta.url),'utf8'),{url:'https://extension.example/panel.html?tab=42'});
  const keys=['window','document','location','chrome','fetch','createImageBitmap'];const old=new Map(keys.map(key=>[key,globalThis[key]]));
  const thread='https://forum.example/threads/example.12/';
  const hosts=['a','b','c'].map((id,index)=>({id:index+1,post:'1',kind:'host',source:`https://images.example/img/${id}`,original:'',preview:''}));
  const opened=[],resolves=[],fetches=[];let saved=0;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,
    chrome:{permissions:{request:async()=>true,contains:async()=>true},
      tabs:{get:async()=>({url:thread}),create:async options=>{opened.push(options);return {id:99};}},
      scripting:{executeScript:async()=>[{result:{url:thread,title:'Example',posts:1,items:hosts}}]},
      runtime:{sendMessage:async message=>{resolves.push(message.url);return resolveReply(message.url,resolves.length);}},
      downloads:{download:async()=>++saved,search:async()=>[{state:'complete'}]}},
    fetch:async url=>{fetches.push(url);return fetchReply(url,fetches.length);},
    createImageBitmap:async()=>({width:800,height:1000,close(){}})});
  const $=id=>dom.window.document.getElementById(id);
  const until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('UI did not settle');};
  const restore=()=>{for(const key of keys){if(old.get(key)===undefined)delete globalThis[key];else globalThis[key]=old.get(key);}dom.window.close();};
  await import(`../extension/panel.js?${name}`);await until(()=>$('grid').children.length===3);
  $('concurrency').value='1';
  return {$,until,opened,resolves,fetches,saved:()=>saved,restore};
}
const image=url=>({ok:true,status:200,url,headers:new Headers({'content-type':'image/jpeg'}),blob:async()=>new Blob(['file'],{type:'image/jpeg'})});

test('a challenge while resolving pauses the queue, opens the check page on request, and retries after it',async()=>{
  let passed=false;
  const h=await harness('challenge-resolve',{
    resolveReply:url=>passed ? {url:'https://media.image-cdn.example/images4/'+url.split('/').pop()+'.jpg'} : {error:'需要真人验证',challenge:url},
    fetchReply:image});
  try{
    h.$('resolve').click();await h.until(()=>!h.$('challenge').hidden&&!h.$('rescan').disabled);
    assert.deepEqual(h.resolves,['https://images.example/img/a'],'stops scheduling after the first challenge');
    assert.match(h.$('status').textContent,/暂停/);
    assert.match(h.$('challengeText').textContent,/images\.example/);
    h.$('challengeOpen').click();
    assert.deepEqual(h.opened,[{url:'https://images.example/img/a',active:true}]);
    passed=true;h.$('challengeRetry').click();
    await h.until(()=>h.$('challenge').hidden&&!h.$('rescan').disabled&&h.resolves.length===4);
    assert.equal(h.$('challenge').hidden,true);
    assert.match(h.$('download').textContent,/3/,'all three are resolved and selected');
  }finally{h.restore();}
});

test('a challenge response while downloading pauses with the file host and retries the same selection',async()=>{
  let passed=false;
  const h=await harness('challenge-download',{
    resolveReply:url=>({url:'https://media.image-cdn.example/images4/'+url.split('/').pop()+'.jpg'}),
    fetchReply:url=>passed ? image(url) : {ok:false,status:403,url,headers:new Headers({'cf-mitigated':'challenge','content-type':'text/html'}),blob:async()=>new Blob(['<html>'],{type:'text/html'})}});
  try{
    h.$('resolve').click();await h.until(()=>/3/.test(h.$('download').textContent)&&!h.$('rescan').disabled);
    h.$('download').click();await h.until(()=>!h.$('challenge').hidden&&!h.$('rescan').disabled);
    assert.equal(h.fetches.length,1);assert.equal(h.saved(),0);
    h.$('challengeOpen').click();
    assert.deepEqual(h.opened,[{url:'https://media.image-cdn.example/images4/a.jpg',active:true}]);
    passed=true;h.$('challengeRetry').click();
    await h.until(()=>h.saved()===3&&!h.$('rescan').disabled);
    assert.equal(h.$('challenge').hidden,true);
  }finally{h.restore();}
});
