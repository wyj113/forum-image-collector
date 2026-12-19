import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
let core = {};
try { core = await import('../extension/core.js'); } catch(e) { if(e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
const doc = html => new JSDOM(html,{url:'https://forum.example/threads/example.1/page-9'}).window.document;
const img = (name,attrs='') => `<img class="bbImage" src="https://media.image-cdn.example/images4/${name}.jpg" ${attrs}>`;
const post = body => `<article class="message message--post" id="js-post-123"><header class="message-attribution"><a>#169</a></header><div class="message-user"><img src="https://media.image-cdn.example/data/avatars/user.jpg"></div><article class="message-body"><div class="bbWrapper">${body}</div></article><div class="message-signature">${img('signature')}</div></article>`;
test('only body pictures: excludes avatar, signatures, emoji, quotes, embeds, ads, and reactions',()=>{
  assert.equal(typeof core.scanPage,'function','scanPage must exist');
  const html = img('outside')+post(img('good')+`<blockquote>${img('quote')}</blockquote><div class="bbCodeBlock--quote">${img('quote2')}</div><div class="bbMediaWrapper">${img('poster')}</div><div class="advertisement">${img('ad')}</div><img class="smilie bbImage" src="https://media.image-cdn.example/emoji.jpg"><div class="reactionsBar">${img('reaction')}</div>`);
  const result = core.scanPage(doc(html));
  assert.deepEqual(result.items.map(x=>x.preview),['https://media.image-cdn.example/images4/good.jpg']);
  assert.equal(result.items[0].post,'169');
});
test('known host retains page URL instead of substituting thumbnail; deduplicates',()=>{
  assert.equal(typeof core.scanPage,'function');
  const picture = `<a href="https://images.example/img/sample-image">${img('thumb')}</a>`;
  const result = core.scanPage(doc(post(picture+picture)));
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].kind,'host');
  assert.equal(result.items[0].source,'https://images.example/img/sample-image');
  assert.equal(result.items[0].original,'');
});
test('unknown linked pages stay unsupported; video links become video pages, never downloaded thumbnails',()=>{
  assert.equal(typeof core.scanPage,'function');
  const result=core.scanPage(doc(post(`<a href="https://other.example/view/123">${img('unknown')}</a><a href="https://video.example/v/123">${img('video')}</a>`)));
  assert.deepEqual(result.items.map(x=>x.kind),['video-page','unsupported']);
  assert.ok(result.items.every(x=>x.original===''));
  assert.equal(result.items[0].source,'https://video.example/d/123');
});
test('video page links: watch and download links of one file collapse; quotes and same-site links are skipped',()=>{
  const body=`<a href="https://video.example/d/AbC-12">plain text link</a> <a href="https://video.example/v/AbC-12/">${img('poster')}</a>`+
    `<a href="https://video.example/d/second?x=1">second</a><blockquote><a href="https://video.example/d/quoted">quoted</a></blockquote>`+
    `<a href="https://forum.example/d/own">same site</a><a href="http://video.example/d/insecure">http</a>`;
  const result=core.scanPage(doc(post(body)));
  assert.deepEqual(result.items.map(x=>x.source),['https://video.example/d/AbC-12','https://video.example/d/second']);
  assert.ok(result.items.every(x=>x.kind==='video-page'&&x.original===''&&x.post==='169'));
});
test('embedded video players map to their download page; quoted players and pictures in media wrappers stay out',()=>{
  const body=`<div class="bbMediaWrapper"><iframe src="https://video.example/embed/Emb-1" loading="lazy"></iframe>${img('poster')}</div>`+
    `<span data-s9e-mediaembed="video"><iframe data-s9e-mediaembed-src="https://video.example/embed/Lazy2"></iframe></span>`+
    `<a href="https://video.example/d/Emb-1">same file again</a>`+
    `<blockquote><iframe src="https://video.example/embed/Quoted"></iframe></blockquote>`+
    `<iframe src="https://forum.example/embed/own"></iframe><iframe src="https://social.example/watch?v=x"></iframe>`+
    `<iframe src="https://www.youtube.com/embed/AbCdEfGhIjK"></iframe><iframe data-src="https://www.youtube-nocookie.com/embed/AbCdEfGhIjK"></iframe><a href="https://youtu.be/v/AbCdEfGhIjK">yt</a>`;
  const result=core.scanPage(doc(post(body)));
  assert.deepEqual(result.items.map(x=>[x.kind,x.source]),[['video-page','https://video.example/d/Emb-1'],['video-page','https://video.example/d/Lazy2']]);
  assert.ok(result.items.every(x=>x.original===''&&x.preview===''));
});
test('link preview cards and site logos are skipped; preview cards of supported image pages stay',()=>{
  const card=(url,image)=>`<div class="bbCodeBlock bbCodeBlock--unfurl" data-url="${url}"><div class="contentRow"><img src="${image}"><a href="${url}">${url}</a></div></div>`;
  const body=card('https://files.example/d/folder1','https://files.example/assets/img/logo-small-og.png')+
    card('https://news.example/story','https://news.example/media/share.jpg')+
    card('https://images.example/img/kept','https://media.image-cdn.example/images4/kept.md.jpg')+
    `<img class="bbImage" src="https://files.example/assets/img/logo-small-og.png"><img class="bbImage" src="https://site.example/static/favicon-32.png">`+
    img('good')+`<img class="bbImage" src="https://media.image-cdn.example/images4/logo-design-final.jpg">`;
  const result=core.scanPage(doc(post(body)));
  assert.deepEqual(result.items.map(x=>x.preview),['https://media.image-cdn.example/images4/kept.md.jpg','https://media.image-cdn.example/images4/good.jpg','https://media.image-cdn.example/images4/logo-design-final.jpg']);
  assert.ok(result.ignored>=4);
  // A video link posted bare gets a card with the video's own picture and is still listed.
  const video=core.scanPage(doc(post(card('https://video.example/d/clip1','https://cdn.example/thumbs/clip1.jpg'))));
  assert.deepEqual(video.items.map(x=>[x.kind,x.source]),[['video-page','https://video.example/d/clip1']]);
});
test('video download page is ready only with a signed HTTPS link, and reports a pending human check',()=>{
  const page=(button,extra='',name='clip 01.mp4')=>new JSDOM(`<meta property="og:image" content="https://cdn.example/thumbs/x.jpg"><div id="fileName">${name}</div>${extra}${button}`,{url:'https://video.example/d/x'}).window.document;
  const waiting='<a id="downloadBtn" href="#" class="btn pointer-events-none">Download file</a>';
  assert.deepEqual(core.readVideoPage(page(waiting,'<altcha-widget></altcha-widget>')),{state:'check',name:'clip 01.mp4',thumb:'https://cdn.example/thumbs/x.jpg'});
  assert.equal(core.readVideoPage(page(waiting)).state,'loading');
  assert.deepEqual(core.readVideoPage(page('<a id="downloadBtn" href="https://files.example/x.mp4?sig=1&dl=1" class="btn">Download file</a>')),{state:'ready',url:'https://files.example/x.mp4?sig=1&dl=1',name:'clip 01.mp4',thumb:'https://cdn.example/thumbs/x.jpg'});
  assert.equal(core.readVideoPage(page('<a id="downloadBtn" href="http://files.example/x.mp4">x</a>')).state,'loading');
  assert.equal(core.readVideoPage(page(waiting,'','photo.jpg')),null,'not a video file');
  assert.equal(core.readVideoPage(page(waiting),'https://video.example/d/other'),null,'wrong page');
});
test('lazy body picture is found without loading it, and non-post pages fail closed',()=>{
  assert.equal(typeof core.scanPage,'function');
  const result=core.scanPage(doc(post('<img class="bbImage" src="data:image/gif;base64,AA" data-src="https://media.image-cdn.example/images4/lazy.jpg">')));
  assert.equal(result.items[0].source,'https://media.image-cdn.example/images4/lazy.jpg');
  assert.equal(core.scanPage(doc(img('outside'))).items.length,0);
});
test('Image host only returns the matching full-resolution and Download Image link',()=>{
  assert.equal(typeof core.readHost,'function');
  const d=doc('<img src="/logo.webp"><img alt="Full resolution" src="https://media.image-cdn.example/images4/full.jpg"><a download href="https://media.image-cdn.example/images4/ad.jpg">Advertisement</a><a download href="https://media.image-cdn.example/images4/full.jpg">Download Image</a>');
  assert.equal(core.readHost(d),'https://media.image-cdn.example/images4/full.jpg');
  assert.equal(core.readHost(doc('<a download href="https://media.image-cdn.example/logo.jpg">Download Image</a>')),'');
});
test('rejects credentials, HTTP, avatar, executable and javascript URLs',()=>{
  assert.equal(typeof core.allowedImage,'function');
  for(const u of ['https://name:secret@photos.example/x.jpg','http://photos.example/x.jpg','https://media.image-cdn.example/data/avatars/a.jpg','javascript:alert(1)','https://media.image-cdn.example/x.exe']) assert.equal(core.allowedImage(u),false,u);
  assert.equal(core.allowedImage('https://media.image-cdn.example/images4/a.jpg?key=x'),true);
});
test('HTML or undecodable responses never become saved images',async()=>{
  assert.equal(typeof core.validateBlob,'function');
  await assert.rejects(core.validateBlob(new Blob(['<html>login</html>'],{type:'text/html'}),async()=>({width:1536,height:2048})),/图片/);
  await assert.rejects(core.validateBlob(new Blob(['bad'],{type:'image/jpeg'}),async()=>{throw Error('decode');}),/解码/);
  await assert.rejects(core.validateBlob(new Blob(['small'],{type:'image/jpeg'}),async()=>({width:32,height:32,close(){}})),/过小/);
  assert.deepEqual(await core.validateBlob(new Blob(['fixture'],{type:'image/jpeg'}),async()=>({width:1536,height:2048,close(){}})),{width:1536,height:2048,ext:'jpg'});
});
test('folder names cannot escape the downloads folder',()=>{
  assert.equal(typeof core.safeFolder,'function');
  const value=core.safeFolder('../a\\b:c*?<>|');
  assert.ok(!/[\\/:*?<>|]/.test(value));
  assert.ok(!value.includes('..'));
  assert.ok(core.safeFolder('  '));
});
test('present but rejected image links never fall back to the preview',()=>{
  for(const href of ['http://images.example/img/abc','javascript:alert(1)','http://unknown.test/image']) {
    const [item]=core.scanPage(doc(post(`<a href="${href}">${img('thumb')}</a>`))).items;
    assert.equal(item.kind,'unsupported');
    assert.equal(item.original,'');
  }
});
