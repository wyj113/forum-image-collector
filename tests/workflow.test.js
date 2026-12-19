import test from 'node:test';
import assert from 'node:assert/strict';
let w={};
try { w=await import('../extension/workflow.js'); } catch(e) {if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;}
test('temporary host tab closes after a successful original extraction',async()=>{
  assert.equal(typeof w.resolveHost,'function');
  const removed=[];
  const api={tabs:{create:async o=>{assert.equal(o.active,false);return {id:17};},get:async()=>({status:'complete',url:'https://images.example/img/abc'}),remove:async id=>removed.push(id)},scripting:{executeScript:async()=>[{result:'https://media.image-cdn.example/images4/original.jpg'}]}};
  assert.equal(await w.resolveHost('https://images.example/img/abc',api), 'https://media.image-cdn.example/images4/original.jpg');
  assert.deepEqual(removed,[17]);
});
test('script failure still closes the temporary tab, never substitutes a thumbnail',async()=>{
  assert.equal(typeof w.resolveHost,'function');
  const removed=[];
  const api={tabs:{create:async()=>({id:9}),get:async()=>({status:'complete',url:'https://images.example/img/abc'}),remove:async id=>removed.push(id)},scripting:{executeScript:async()=>{throw Error('permission');}}};
  await assert.rejects(w.resolveHost('https://images.example/img/abc',api),/permission/);
  assert.deepEqual(removed,[9]);
});
test('resolver never navigates to unknown sites',async()=>{
  assert.equal(typeof w.resolveHost,'function');
  await assert.rejects(w.resolveHost('http://images.example/img/a',{}),/支持/);
});
test('interrupted downloads are not reported as complete',async()=>{
  assert.equal(typeof w.waitForDownload,'function');
  await assert.rejects(w.waitForDownload(5,{downloads:{search:async()=>[{state:'interrupted',error:'SERVER_FORBIDDEN'}]}}),/SERVER_FORBIDDEN/);
  assert.equal(await w.waitForDownload(5,{downloads:{search:async()=>[{state:'complete'}]}}),true);
});
test('a host redirect to a different image ID cannot download that unrelated image',async()=>{
  let closed=false;
  const api={tabs:{create:async()=>({id:9}),get:async()=>({status:'complete',url:'https://images.example/img/DIFFERENT'}),remove:async()=>{closed=true;}},scripting:{executeScript:async()=>[{result:'https://media.image-cdn.example/images4/unrelated.jpg'}]}};
  await assert.rejects(w.resolveHost('https://images.example/img/abc',api),/跳转/);
  assert.equal(closed,true);
});

test('thread page reader returns body data and closes its own background tab',async()=>{
  assert.equal(typeof w.resolveThreadPage,'function');
  const url='https://forum.example/threads/example.12/page-2';const closed=[];
  const api={tabs:{create:async opts=>{assert.deepEqual(opts,{url,active:false});return {id:12};},get:async()=>({status:'complete',url}),remove:async id=>closed.push(id)},scripting:{executeScript:async opts=>{assert.deepEqual(opts.args,[null,url]);return [{result:{ready:true,posts:20,items:[]}}];}}};
  assert.equal((await w.resolveThreadPage(url,api)).posts,20);assert.deepEqual(closed,[12]);
  await assert.rejects(w.resolveThreadPage('http://forum.example/threads/example.12/',api),/帖子/);
});

test('thread login/error page stops scanning and closes the temporary tab',async()=>{
  assert.equal(typeof w.resolveThreadPage,'function');
  const url='https://forum.example/threads/example.12/';let closed=false;
  const api={tabs:{create:async()=>({id:12}),get:async()=>({status:'complete',url}),remove:async()=>{closed=true;}},scripting:{executeScript:async()=>[{result:{ready:false,posts:0,items:[]}}]}};
  await assert.rejects(w.resolveThreadPage(url,api),/正文|登录|验证/);assert.equal(closed,true);
});

test('an anti-bot interstitial that never clears stops with a challenge for that page and closes the tab',async()=>{
  const url='https://images.example/img/abc';let closed=false,injected=0;
  const api={tabs:{create:async()=>({id:5}),get:async()=>({status:'complete',url,title:'Just a moment...'}),remove:async()=>{closed=true;}},scripting:{executeScript:async()=>{injected++;return [{result:''}];}}};
  const error=await w.resolveHost(url,api).then(()=>null,e=>e);
  assert.ok(error instanceof w.ChallengeError);
  assert.equal(error.challenge,url);
  assert.match(error.message,/真人验证/);
  assert.equal(injected,0,'never scripts the interstitial itself');
  assert.equal(closed,true);
});

test('an interstitial that clears by itself continues to the original image',async()=>{
  const url='https://images.example/img/abc';let calls=0;
  const api={tabs:{create:async()=>({id:6}),get:async()=>({status:'complete',url,title:++calls<3?'请稍候…':'Image abc'}),remove:async()=>{}},scripting:{executeScript:async()=>[{result:'https://media.image-cdn.example/images4/abc.jpg'}]}};
  assert.equal(await w.resolveHost(url,api),'https://media.image-cdn.example/images4/abc.jpg');
});

test('challenge responses are told apart from ordinary HTTP errors',()=>{
  const res=(status,headers)=>({status,ok:status>=200&&status<300,headers:new Headers(headers)});
  assert.equal(w.isChallengeResponse(res(403,{'cf-mitigated':'challenge','content-type':'text/html'})),true);
  assert.equal(w.isChallengeResponse(res(503,{'content-type':'text/html; charset=UTF-8'})),true);
  assert.equal(w.isChallengeResponse(res(404,{'content-type':'text/html'})),false);
  assert.equal(w.isChallengeResponse(res(403,{'content-type':'image/jpeg'})),false);
  assert.equal(w.isChallengeResponse(res(200,{'content-type':'image/jpeg'})),false);
});

test('video page already verified: reads the signed link in the background and closes the tab',async()=>{
  const url='https://video.example/d/abc';const closed=[];const updates=[];
  const api={tabs:{create:async o=>{assert.equal(o.active,false);return {id:31};},get:async()=>({status:'complete',url,title:'Download clip.mp4'}),update:async(...a)=>updates.push(a),remove:async id=>closed.push(id)},
    scripting:{executeScript:async opts=>{assert.deepEqual(opts.args,[null,url]);return [{result:{state:'ready',url:'https://files.example/abc.mp4?sig=1',name:'clip.mp4',thumb:''}}];}}};
  assert.deepEqual(await w.resolveVideo(url,api),{url:'https://files.example/abc.mp4?sig=1',name:'clip.mp4',thumb:''});
  assert.deepEqual(updates,[],'never brought to the front');assert.deepEqual(closed,[31]);
});

test('video page needing a check is brought to the front; others wait, then reuse the passed check',async()=>{
  let verified=false;const events=[];let next=40;
  const api={
    tabs:{create:async()=>({id:++next}),get:async id=>({status:'complete',url:id===41?'https://video.example/d/one':'https://video.example/d/two',title:'Download',windowId:7}),
      update:async(id,o)=>{events.push(['front',id,o.active]);setTimeout(()=>{verified=true;},1500);},remove:async id=>events.push(['close',id])},
    windows:{update:async(id,o)=>events.push(['focus',id,o.focused])},
    scripting:{executeScript:async opts=>[{result:verified?{state:'ready',url:opts.args[1].replace('video.example/d','files.example')+'.mp4',name:'v.mp4',thumb:''}:{state:'check',name:'v.mp4',thumb:''}}]}
  };
  const [one,two]=await Promise.all([w.resolveVideo('https://video.example/d/one',api),w.resolveVideo('https://video.example/d/two',api)]);
  assert.equal(one.url,'https://files.example/one.mp4');assert.equal(two.url,'https://files.example/two.mp4');
  assert.deepEqual(events.filter(e=>e[0]==='front'),[['front',41,true]],'only one page is shown for the check');
  assert.ok(events.some(e=>e[0]==='focus'));
  assert.ok(events.filter(e=>e[0]==='close').length>=2,'temporary tabs are closed');
});

test('a video check left unanswered ends as a challenge for that page',async()=>{
  const url='https://video.example/d/late';let closed=false;
  const api={tabs:{create:async()=>({id:50}),get:async()=>({status:'complete',url,title:'Download'}),update:async()=>{},remove:async()=>{closed=true;}},
    scripting:{executeScript:async()=>[{result:{state:'check',name:'v.mp4',thumb:''}}]}};
  const error=await w.resolveVideo(url,api,1000).then(()=>null,e=>e);
  assert.ok(error instanceof w.ChallengeError);assert.equal(error.challenge,url);assert.equal(closed,true);
});

test('a page that is not a video download page is skipped without showing it',async()=>{
  const url='https://video.example/d/photo';let shown=false;
  const api={tabs:{create:async()=>({id:51}),get:async()=>({status:'complete',url,title:'photo.jpg'}),update:async()=>{shown=true;},remove:async()=>{}},
    scripting:{executeScript:async()=>[{result:null}]}};
  await assert.rejects(w.resolveVideo(url,api),/视频下载页/);assert.equal(shown,false);
  await assert.rejects(w.resolveVideo('https://video.example/v/abc',api),/视频页/);
});
