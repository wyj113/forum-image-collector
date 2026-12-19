import test from 'node:test';
import assert from 'node:assert/strict';

test('background supports four concurrent readers, rejects a fifth, releases capacity before replying',async()=>{
  const previous=globalThis.chrome;const gates=[],removed=[];let listener,nextId=0;
  const origin='chrome-extension://test/';
  globalThis.chrome={
    action:{onClicked:{addListener(){}}},runtime:{id:'test',getURL:path=>origin+path,onMessage:{addListener:fn=>{listener=fn;}}},
    tabs:{create:async()=>({id:++nextId}),get:async()=>({url:'https://images.example/img/same',status:'complete'}),remove:async id=>removed.push(id)},
    scripting:{executeScript:async()=>new Promise(resolve=>gates.push(()=>resolve([{result:'https://media.image-cdn.example/images4/same.jpg'}])))}
  };
  try{
    globalThis.chrome.permissions={request:async()=>true,contains:async()=>true};
    await import('../extension/background.js?concurrency');
    const replies=[];const sender={id:'test',url:origin+'panel.html?tab=1'};
    const send=reply=>listener({type:'resolve',url:'https://images.example/img/same'},sender,reply);
    for(let i=0;i<4;i++)assert.equal(send(response=>replies.push(response)),true);
    let overflow;send(response=>{overflow=response;});assert.match(overflow.error,/4/);
    await new Promise(resolve=>setImmediate(resolve));assert.equal(gates.length,4);
    gates.splice(0).forEach(release=>release());
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(replies.length,4);assert.ok(replies.every(reply=>reply.url));assert.equal(removed.length,4);
    // Sending from a response callback must see the slot just released.
    let nestedReturn;
    send(()=>{nestedReturn=send(response=>replies.push(response));});
    await new Promise(resolve=>setImmediate(resolve));gates.shift()();
    await new Promise(resolve=>setImmediate(resolve));assert.equal(nestedReturn,true);gates.shift()();
    await new Promise(resolve=>setImmediate(resolve));
  }finally{globalThis.chrome=previous;}
});

test('background forwards the challenge URL so the panel can offer the check page',async()=>{
  const previous=globalThis.chrome;let listener;
  const origin='chrome-extension://test/';const url='https://images.example/img/abc';
  globalThis.chrome={
    action:{onClicked:{addListener(){}}},runtime:{id:'test',getURL:path=>origin+path,onMessage:{addListener:fn=>{listener=fn;}}},
    tabs:{create:async()=>({id:1}),get:async()=>({url,status:'complete',title:'Just a moment...'}),remove:async()=>{}},
    scripting:{executeScript:async()=>[{result:''}]},
    permissions:{request:async()=>true,contains:async()=>true}
  };
  try{
    await import('../extension/background.js?challenge');
    const reply=await new Promise(resolve=>listener({type:'resolve',url},{id:'test',url:origin+'panel.html?tab=1'},resolve));
    assert.equal(reply.challenge,url);
    assert.match(reply.error,/真人验证/);
  }finally{globalThis.chrome=previous;}
});
