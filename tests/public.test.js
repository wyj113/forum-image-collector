import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {scanPage,readHost,scanGallery,allowedImage} from '../extension/core.js';

test('viewer identity requires the exact expected origin',()=>{
  const html='<img alt="Full resolution" src="https://assets.example.org/full.jpg"><a download href="https://assets.example.org/full.jpg">Download Image</a>';
  const expected='https://images.example/img/one';
  for(const url of ['https://www.images.example/img/one','https://images.example:8443/img/one','http://images.example/img/one']){
    assert.equal(readHost(new JSDOM(html,{url}).window.document,expected),'');
  }
  assert.equal(readHost(new JSDOM(html,{url:expected}).window.document,expected),'https://assets.example.org/full.jpg');
});

test('forum and image extraction works on unrelated HTTPS domains',()=>{
  const dom=new JSDOM('<article class="message--post" id="js-post-1"><div class="message-body"><div class="bbWrapper"><img class="bbImage" src="https://photos.example.net/photo.jpg"><a href="https://pictures.example.org/img/one"><img class="bbImage" src="https://photos.example.net/thumb.jpg"></a></div></div></article>',{url:'https://community.example.org/threads/travel.1/'});
  const data=scanPage(dom.window.document);
  assert.equal(data.thread?.baseUrl,'https://community.example.org/threads/travel.1/');
  assert.deepEqual(data.items.map(x=>x.kind),['direct','host']);
  assert.equal(allowedImage(data.items[0].original),true);
});

test('phpBB and Discourse-style bodies support current-page collection without invented pagination',()=>{
  for(const body of ['<div class="post" id="p1"><div class="postbody"><div class="content"><img src="https://photos.example.net/photo.jpg"></div></div><div class="signature"><img src="https://photos.example.net/signature.jpg"></div></div>', '<article data-post-id="1"><div class="cooked"><img src="https://photos.example.net/photo.jpg"><img class="emoji" src="https://photos.example.net/emoji.png"></div></article>']){
    const dom=new JSDOM(body,{url:'https://community.example.org/topic/1'});
    const data=scanPage(dom.window.document);
    assert.equal(data.items.length,1);assert.equal(data.thread,null);
  }
});

test('gallery and image-viewer templates have no deployment hostname dependency',()=>{
  const dom=new JSDOM('<h1>Travel</h1><div id="galleryGrid"><div class="theItem"><span class="type-Image"></span><p class="theName">photo.jpg</p><img class="grid-images_box-img" src="https://assets.example.org/thumb.jpg"><a href="/f/one"></a></div></div>',{url:'https://photos.example.org/a/travel'});
  assert.equal(scanGallery(dom.window.document).items[0]?.source,'https://photos.example.org/f/one');
  const viewer=new JSDOM('<img alt="Full resolution" src="https://assets.example.org/full.jpg"><a download href="https://assets.example.org/full.jpg">Download Image</a>',{url:'https://photos.example.org/img/one'});
  assert.equal(readHost(viewer.window.document),'https://assets.example.org/full.jpg');
});
