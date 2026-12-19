import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import * as core from '../extension/core.js';
import * as workflow from '../extension/workflow.js';
import {collectThread} from '../extension/thread.js';
const base='https://files.example/f/FOLDER';
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const doc=(html,url)=>new JSDOM(html,{url}).window.document;
const tile=(slug,name,n,{type='images',button=slug}={})=>`<div class="file-item" data-type="${type}" data-name="${name}" onclick="window.location.href='/d/${slug}'"><div class="file-preview"><img src="/t/${uuid(n)}" alt="${name}"></div><div class="file-info"><div class="file-name">${name}</div><div class="file-meta">12.5 MB</div></div><button class="download-btn" onclick="event.stopPropagation(); downloadFile('${button}')">↓</button></div>`;
const nav=(page,total,cls='')=>`<div class="pagination ${cls}"><span class="page-info">${cls?'Page ':''}${page} / ${total}</span>${page>1?`<a href="?page=${page-1}" class="page-link">←</a>`:''}${page<total?`<a href="?page=${page+1}" class="page-link">→</a>`:''}</div>`;
const folder=(page,total,tiles)=>`<h1>files.example</h1><h1 class="folder-title">Sample Folder</h1>${nav(page,total)}<div id="filesGrid">${tiles}</div>${nav(page,total,'pagination-bottom')}`;
const detail=({name='00.jpg',id=uuid(1),src=`https://node2.cdn.example/v2/${uuid(1)}.jpg?token=sample`,download='<span>↓</span> <span>Download</span>'}={})=>`<h1>files.example</h1><h1 id="fileTitle"> ${name} </h1><div class="media-container"><img id="imagePreview" alt="${name}" ${src?`src="${src}"`:''}></div><a id="downloadButton" href="#">${download}</a><div id="detailsContent"><div><span>UUID</span> <span>${id}</span></div><div><span>Type</span> <span>image/jpeg</span></div></div><a class="related-file-item" href="/d/other"><img src="/t/${uuid(9)}" alt="other.jpg"></a>`;

test('folder page lists image files only, keyed by their file page, with same-folder pagination',()=>{
  const html=folder(1,3,tile('one','00.jpg',1)+tile('clip','clip.mp4',2,{type:'videos'})+tile('doc','notes.txt',3,{type:'other'})+tile('two','01.png',4)+tile('one','00.jpg',1)+tile('odd','02.jpg',5,{button:'else'})+tile('svg','icon.svg',6));
  const result=core.scanFolder(doc(html,base));
  assert.equal(result.ready,true);assert.equal(result.title,'Sample Folder');
  assert.deepEqual(result.items.map(x=>x.source),['https://files.example/d/one','https://files.example/d/two']);
  assert.deepEqual(result.items.map(x=>x.name),['00.jpg','01.png']);
  assert.equal(result.items[0].kind,'gallery-file');assert.equal(result.items[0].original,'');
  assert.equal(result.items[0].preview,`https://files.example/t/${uuid(1)}`);
  assert.equal(result.items[0].size,'12.5 MB');
  assert.deepEqual(result.thread,{layout:'folder',baseUrl:base,page:1,total:3,nextUrl:base+'?page=2',error:''});
});

test('folder pagination fails closed on wrong pages, foreign links, or missing next links',()=>{
  const files=tile('one','00.jpg',1);
  const last=core.scanFolder(doc(folder(3,3,files),base+'?page=3'));
  assert.equal(last.thread.error,'');assert.equal(last.thread.nextUrl,'');assert.equal(last.items[0].page,3);
  assert.equal(core.scanFolder(doc(`<h1 class="folder-title">All</h1><div id="filesGrid">${files}</div>`,base)).thread.total,1,'already expanded folder is one page');
  for(const [html,url] of [
    [folder(4,3,''),base+'?page=4'],
    [folder(1,3,files),base+'?page=2'],
    [folder(1,3,files).replaceAll('href="?page=2"','href="/f/OTHER?page=2"'),base],
    [folder(1,3,files).replaceAll('href="?page=2"','href="?page=3"'),base],
    [folder(1,3,files).replace('1 / 3','1 / 4'),base],
  ])assert.ok(core.scanFolder(doc(html,url)).thread.error,html);
  assert.equal(core.scanFolder(doc('<h1>Log in</h1>',base)).ready,false);
  assert.equal(core.scanFolder(doc(folder(1,3,files),base),base+'?page=2').ready,false);
  assert.equal(core.scanFolder(doc(folder(1,3,files),base),'https://files.example/f/OTHER').ready,false);
  assert.equal(core.scanFolder(doc(folder(1,3,files),'https://files.example/d/one')).ready,false);
});

test('file page returns only the signed stored file named by its details UUID',()=>{
  const url='https://files.example/d/one';
  assert.equal(core.readDetailImage(doc(detail(),url)),`https://node2.cdn.example/v2/${uuid(1)}.jpg?token=sample`);
  assert.equal(core.readDetailImage(doc(detail(),url),url),`https://node2.cdn.example/v2/${uuid(1)}.jpg?token=sample`);
  for(const options of [{name:'clip.mp4'},{id:uuid(2)},{src:''},{src:`http://node2.cdn.example/v2/${uuid(1)}.jpg`},{src:`https://node2.cdn.example/t/${uuid(1)}`},{src:`https://node2.cdn.example/v2/${uuid(1)}.mp4`},{download:'Report'}])
    assert.equal(core.readDetailImage(doc(detail(options),url)),'',JSON.stringify(options));
  assert.equal(core.readDetailImage(doc(detail().replace('<span>UUID</span>','<span>MD5</span>'),url)),'');
  assert.equal(core.readDetailImage(doc(detail(),url),'https://files.example/d/two'),'');
});

test('file page resolver and folder page reader use temporary tabs and close them',async()=>{
  const closed=[];
  const api=(url,result)=>({tabs:{create:async options=>{assert.deepEqual(options,{url,active:false});return {id:closed.length+1};},get:async()=>({status:'complete',url}),remove:async id=>closed.push(id)},scripting:{executeScript:async options=>{assert.deepEqual(options.args,[null,url]);return [{result:result(options.func)}];}}});
  const file='https://files.example/d/one';
  assert.match(await workflow.resolveHost(file,api(file,func=>{assert.equal(func.name,'readDetailImage');return `https://node2.cdn.example/v2/${uuid(1)}.jpg?token=fresh`;})),/token=fresh$/);
  const page=base+'?page=2';
  const data=await workflow.resolveThreadPage(page,api(page,func=>{assert.equal(func.name,'scanFolder');return {ready:true,posts:0,items:[]};}));
  assert.equal(data.ready,true);assert.deepEqual(closed,[1,2]);
  await assert.rejects(workflow.resolveThreadPage(base+'?page=0',{}),/无效/);
  await assert.rejects(workflow.resolveHost('http://files.example/d/one',{}),/支持/);
});

test('whole folder collection reads ?page=N in order and accepts pages without images',async()=>{
  const state={layout:'folder',baseUrl:base,nextPage:1,total:3};const urls=[],merged=[];
  const result=page=>({ready:true,posts:0,items:[],albums:[],thread:{layout:'folder',baseUrl:base,page,total:3,nextUrl:page<3?`${base}?page=${page+1}`:'',error:''}});
  await collectThread(state,{concurrency:2,pause:async()=>{},readPage:async url=>{urls.push(url);return result(Number(new URL(url).searchParams.get('page')||1));},onPage:data=>merged.push(data.thread.page)});
  assert.deepEqual(urls,[base,base+'?page=2',base+'?page=3']);assert.deepEqual(merged,[1,2,3]);assert.equal(state.complete,true);
  await assert.rejects(collectThread({layout:'folder',baseUrl:'https://files.example/threads/x/',nextPage:1,total:1},{readPage:async()=>result(1),onPage:()=>{}}),/无效/);
  const redirected={...result(1),thread:{...result(1).thread,baseUrl:'https://files.example/f/OTHER'}};
  const failed={layout:'folder',baseUrl:base,nextPage:1,total:3};
  await assert.rejects(collectThread(failed,{readPage:async()=>redirected,onPage:()=>assert.fail('must not merge'),pause:async()=>{}}),/跳转/);
  assert.equal(failed.nextPage,1);
});
