import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import * as core from '../extension/core.js';
import * as workflow from '../extension/workflow.js';
const doc=(html,url='https://gallery.example/a/ALBUM')=>new JSDOM(html,{url}).window.document;
const tile=(id,name,type='Image')=>`<div class="theItem"><span class="type-${type}"><img src="/images/image.svg"></span><img class="grid-images_box-img" src="https://static.thumbs.example/thumbs/${id}.png"><p class="theName">${name}</p><p class="theSize">33 MB</p><a href="/f/${id}"></a></div>`;
test('Gallery album includes only image tiles, no site icons, videos, or related files',()=>{
  assert.equal(typeof core.scanGallery,'function');
  const result=core.scanGallery(doc(`<h1>My album</h1><div id="galleryGrid">${tile('one','19.jpg')}${tile('video','clip.mp4','Video')}${tile('one','19.jpg')}${tile('two','18.png')}</div><div id="related-files-grid">${tile('other','other.jpg')}</div>`));
  assert.deepEqual(result.items.map(x=>x.source),['https://gallery.example/f/one','https://gallery.example/f/two']);
  assert.equal(result.items[0].original,'');
  assert.equal(result.items[0].name,'19.jpg');
});
test('forum discovers text album links, skips quoted duplicates and preserves existing images',()=>{
  const body='<a href="https://gallery.example/a/ALBUM">album</a><a href="https://gallery.example/a/ALBUM#x">duplicate</a><blockquote><a href="https://gallery.example/a/QUOTE">quoted</a></blockquote><a href="https://images.example/img/old"><img class="bbImage" src="https://media.image-cdn.example/old.jpg"></a><a href="https://gallery.example/f/one"><img class="bbImage" src="https://static.thumbs.example/thumb.png"></a>';
  const result=core.scanPage(doc(`<article class="message--post" id="js-post-511"><div class="message-body"><div class="bbWrapper">${body}</div></div></article>`,'https://forum.example/threads/a.1/page-26'));
  assert.equal(result.albums?.length,1);
  assert.equal(result.albums[0].source,'https://gallery.example/a/ALBUM');
  assert.deepEqual(result.items.map(x=>x.kind),['host','gallery-file']);
});
test('Gallery file parser only accepts the main image, an image filename and its download control',()=>{
  assert.equal(typeof core.readFileImage,'function');
  const html='<h1>19.jpg</h1><img id="img-main" src="https://edge1.cdn.example/storage/media/uuid.jpg?token=sample&amp;ex=9999999999"><a href="https://dl.gallery.example/file/123">Download</a><img src="https://static.thumbs.example/ads.png">';
  assert.equal(core.readFileImage(doc(html,'https://gallery.example/f/one')),'https://edge1.cdn.example/storage/media/uuid.jpg?token=sample&ex=9999999999');
  assert.equal(core.readFileImage(doc(html.replace('19.jpg','video.mp4'),'https://gallery.example/f/one')),'');
  assert.equal(core.readFileImage(doc(html.replace('img-main','poster'),'https://gallery.example/f/one')),'');
  assert.equal(core.readFileImage(doc(html,'https://gallery.example/f/other'),'https://gallery.example/f/one'),'');
  assert.equal(core.allowedImage('https://edge1.cdn.example/storage/media/uuid.jpg?token=sample'),true);
  assert.equal(core.allowedImage('http://cdn.example/storage/media/uuid.jpg'),false);
  assert.equal(core.allowedImage('https://static.thumbs.example/thumbs/uuid.png'),false);
});
test('Gallery resolver uses file adapter and closes tab; wrong image redirect is refused',async()=>{
  let removed=0;
  const api={tabs:{create:async()=>({id:12}),get:async()=>({status:'complete',url:'https://gallery.example/f/one'}),remove:async()=>{removed++;}},scripting:{executeScript:async({func})=>{assert.equal(func.name,'readFileImage');return [{result:'https://edge1.cdn.example/storage/media/uuid.jpg?token=sample'}];}}};
  assert.match(await workflow.resolveHost('https://gallery.example/f/one',api),/uuid\.jpg/);
  assert.equal(removed,1);
  api.tabs.get=async()=>({status:'complete',url:'https://gallery.example/f/other'});
  await assert.rejects(workflow.resolveHost('https://gallery.example/f/one',api),/跳转/);
  assert.equal(removed,2);
});
test('album workflow accepts only an album URL and returns scoped items',async()=>{
  assert.equal(typeof workflow.resolveAlbum,'function');
  let closed=false;
  const api={tabs:{create:async()=>({id:4}),get:async()=>({status:'complete',url:'https://gallery.example/a/ALBUM'}),remove:async()=>{closed=true;}},scripting:{executeScript:async({func})=>[{result:func(doc(`<h1>Album</h1><div id="galleryGrid">${tile('one','1.jpg')}</div>`))}]}};
  assert.equal((await workflow.resolveAlbum('https://gallery.example/a/ALBUM',api)).items.length,1);
  assert.equal(closed,true);
  await assert.rejects(workflow.resolveAlbum('http://gallery.example/a/ALBUM',api),/支持/);
});
test('large original still loading does not block DOM extraction or require full image transfer',async()=>{
  const realNow=Date.now;let clock=0,closed=false;
  Date.now=()=>++clock<=2 ? 0 : 30000;
  const api={tabs:{create:async()=>({id:2}),get:async()=>({status:'loading',url:'https://gallery.example/f/one'}),remove:async()=>{closed=true;}},scripting:{executeScript:async options=>{assert.equal(options.injectImmediately,true);return [{result:'https://edge1.cdn.example/storage/media/full.jpg?token=fresh'}];}}};
  try{assert.match(await workflow.resolveHost('https://gallery.example/f/one',api),/full\.jpg/);assert.equal(closed,true);}finally{Date.now=realNow;}
});
