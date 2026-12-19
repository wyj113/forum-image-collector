import {scanPage,scanGallery,scanFolder,allowedImage,allowedVideo,readVideoThumb,safeFolder,validateBlob} from './core.js';
import {waitForDownload,ChallengeError,isChallengeResponse} from './workflow.js';
import {FingerprintCache,fingerprintKey} from './dedup.js';
import {RefererRules} from './referer.js';
const referers=new RefererRules();
// The page a browser would show this file on: image host page, else the forum page.
const refererFor=item=>['host','gallery-file'].includes(item.kind) ? item.source : (item.pageUrl || snapshot?.url || item.source);
import {collectThread,pageUrl} from './thread.js';
import {requestAccess,requireAccess,originPattern} from './permissions.js';
const fingerprints=new FingerprintCache();
const $ = id=>document.getElementById(id);
let items=[], albums=[], busy=false, stop=false, snapshot;
let selectionAnchor=null;
let threadState=null;
const sourceId = Number(new URLSearchParams(location.search).get('tab'));
const status = text=>{$('status').textContent=text;};
const isVideo = item=>item.kind==='video-page';
const eligible = item=>Boolean(item.original)&&(isVideo(item)?allowedVideo(item.original):allowedImage(item.original))&&!['done','duplicate'].includes(item.phase);
// Items whose original is found by opening a page: image hosts, gallery files, video pages.
const needsResolve = item=>['host','gallery-file','video-page'].includes(item.kind)&&!item.original;
const taskConcurrency=()=>Math.min(4,Math.max(1,Math.floor(Number($('concurrency').value))||2));
const listingName=()=>(threadState||snapshot?.thread)?.layout==='folder' ? '文件夹' : '整帖';
// Background replies carry a challenge URL when a page or file is behind an anti-bot check.
const fail=reply=>{if(reply?.challenge)throw new ChallengeError(reply.challenge);if(reply?.error)throw Error(reply.error);};

// Pause on an anti-bot check: the person opens it in a visible tab, passes it, then retries.
let challengeRetry=null;
function showChallenge(url,retry){
  challengeRetry=retry;
  $('challengeText').textContent=`需要真人验证：${new URL(url).hostname}。点“打开验证页”，在新标签页里完成验证，看到正常页面或图片后，回来点“验证完成，继续”。`;
  $('challengeOpen').dataset.url=url;
  $('challenge').hidden=false;sync();
}
function hideChallenge(){challengeRetry=null;$('challenge').hidden=true;}

async function authorize(urls,action){
  if(busy)return;
  busy=true;stop=false;sync();items.forEach(paint);
  try{
    const granted=await requestAccess(urls);
    if(!granted){status('未获得站点访问权限，操作未开始。');return;}
    if(stop){status('已取消操作。');return;}
    busy=false;
    await action();
  }catch(error){status(error.message);}
  finally{busy=false;items.forEach(paint);sync();}
}
const accessFor=queue=>queue.flatMap(item=>isVideo(item)?[item.source]:[item.original,item.kind==='gallery-file'?item.source:'']).filter(Boolean);

function sync() {
  const ready=items.filter(eligible), chosen=ready.filter(x=>x.selected);
  $('count').textContent=items.length;
  $('summary').textContent=`${snapshot?.posts || 0} 个楼层 · ${items.length} 张图片 · ${ready.length} 张可下载 · ${items.filter(x=>x.phase==='done').length} 张已完成 · ${items.filter(x=>x.phase==='duplicate').length} 张重复`;
  $('dedup').disabled=busy || items.filter(x=>!isVideo(x)&&x.original&&allowedImage(x.original)&&x.phase!=='duplicate').length<2;
  $('resolve').disabled=busy || !items.some(needsResolve);
  $('download').disabled=busy || !chosen.length;
  $('download').textContent=`2. 下载已选图片${chosen.length ? `（${chosen.length}）` : ''}`;
  for(const id of ['rescan','select','clear','folder','concurrency']) $(id).disabled=busy;
  $('scanThread').hidden=!snapshot?.thread;
  $('scanThread').disabled=busy || !snapshot?.thread;
  $('scanThread').textContent=threadState&&!threadState.complete ? `继续扫描${listingName()}（${threadState.nextPage-1}/${threadState.total} 页）` : `扫描${listingName()}全部页`;
  $('threadRetry').hidden=busy || !threadState || threadState.complete;
  if(threadState)$('threadRetry').href=pageUrl(threadState,threadState.nextPage);
  $('albums').querySelectorAll('button').forEach((button,index)=>{button.disabled=busy || albums[index].loaded;});
  $('stop').hidden=!busy;
  $('challengeRetry').disabled=busy;
  $('empty').hidden=items.length>0;
}

function paintSelection(item) {
  const card=item.card;
  card.classList.toggle('duplicate',item.phase==='duplicate');
  card.classList.toggle('chosen',item.selected&&eligible(item));
  card.classList.toggle('selectable',!busy&&eligible(item));
  const input=card.querySelector('input');
  input.checked=Boolean(item.selected&&eligible(item));
  input.disabled=busy || !eligible(item);
}

function refreshSelection() {
  items.forEach(paintSelection);
  sync();
}

function choose(item,event,checkbox) {
  if(busy || !eligible(item))return;
  const additive=event.ctrlKey || event.metaKey;
  const anchorIndex=items.indexOf(selectionAnchor), targetIndex=items.indexOf(item);
  if(event.shiftKey && anchorIndex>=0) {
    if(!additive)items.forEach(x=>{x.selected=false;});
    const start=Math.min(anchorIndex,targetIndex), end=Math.max(anchorIndex,targetIndex);
    for(let index=start;index<=end;index++)if(eligible(items[index]))items[index].selected=true;
  } else {
    if(!event.shiftKey && (additive || checkbox))item.selected=!item.selected;
    else {
      if(!additive)items.forEach(x=>{x.selected=false;});
      item.selected=true;
    }
    selectionAnchor=item;
  }
  refreshSelection();
}

function update(item) {
  paint(item);
  sync();
}

function paint(item) {
  const card=item.card;
  paintSelection(item);
  const state=card.querySelector('.state');
  state.textContent=item.note;
  state.className=`state ${item.phase==='error'?'error':item.phase==='done'?'done':''}`;
  const original=card.querySelector('.original');
  original.hidden=!item.original;
  if(item.original)original.href=item.original;
}

function render(start=0) {
  if(!start){$('grid').replaceChildren();blockedPreviews.clear();}
  for(const item of items.slice(start)) {
    const card=document.createElement('article');card.className='card';
    // Fixed markup only. All website strings are assigned with textContent.
    card.innerHTML='<div class="picture"><img loading="lazy" referrerpolicy="no-referrer"><input type="checkbox"></div><div class="details"><div class="row"><span class="post"></span><span class="type"></span></div><p class="state"></p><div class="links"><a class="origin" target="_blank" rel="noreferrer">查看来源 ↗</a><a class="original" target="_blank" rel="noreferrer" hidden>查看原图 ↗</a></div></div>';
    card.querySelector('img').src=item.preview;
    card.querySelector('img').addEventListener('error',()=>{item.previewBroken=true;previewFallback(item);});
    card.querySelector('img').addEventListener('load',()=>{item.previewBroken=false;});
    card.querySelector('img').alt=`第 ${item.post} 楼，图片 ${item.id}`;
    card.querySelector('img').draggable=false;
    card.querySelector('.post').textContent=item.name || `${item.page?`第 ${item.page} 页 · `:''}#${item.post} · ${item.id}`;
    card.querySelector('.post').title=item.album ? `${item.album} · ${item.post}` : '';
    card.querySelector('.type').textContent=item.kind==='video-page'?'视频':item.kind==='gallery-file'?'相册文件':item.kind==='host'?'图床原图':item.kind==='direct'?'正文直链':'其他图床';
    card.querySelector('.origin').href=item.source;
    const check=card.querySelector('input');check.setAttribute('aria-label',`选择第 ${item.post} 楼图片 ${item.id}`);
    card.querySelector('.picture').addEventListener('click',event=>choose(item,event,event.target===check));
    item.card=card;$('grid').append(card);paint(item);
  }
  sync();
}

function prepare(item) {
  if(item.kind==='direct'&&!allowedImage(item.original)){item.kind='unsupported';item.original='';}
  return {...item,selected:Boolean(item.original),phase:'pending',note:isVideo(item)?'视频页 · 等待解析下载地址':['host','gallery-file'].includes(item.kind)?`等待解析原图${item.size?' · '+item.size:''}`:item.kind==='direct'?'正文直接图片 · 下载前验证文件':'暂不支持该图床，已跳过'};
}

function renderAlbums() {
  $('albums').replaceChildren();$('albumSection').hidden=!albums.length;
  for(const album of albums){
    const row=document.createElement('div');row.className='album-row';
    const link=document.createElement('a');link.href=album.source;link.target='_blank';link.rel='noreferrer';link.textContent=`第 ${album.post} 楼 · 相册 ${new URL(album.source).pathname.split('/').pop()}`;
    const button=document.createElement('button');button.className='secondary';button.textContent=album.loaded?'已加入列表':'展开相册图片';
    button.addEventListener('click',()=>authorize([album.source],()=>expandAlbum(album)));row.append(link,button);$('albums').append(row);
  }
  sync();
}

async function expandAlbum(album){
  busy=true;sync();items.forEach(update);status('正在读取所选相册，只收集相册里的图片…');
  try{
    const response=await chrome.runtime.sendMessage({type:'album',url:album.source});
    fail(response);
    if(!response?.album?.ready)throw Error('相册尚未加载，请打开相册检查后重试');
    const data=response.album;
    const seen=new Set(items.map(x=>x.source));let added=0;
    for(const item of data.items){
      if(seen.has(item.source))continue;
      seen.add(item.source);
      items.push(prepare({...item,id:items.length+1,post:album.post,albumFolder:safeFolder(data.title+'_'+new URL(album.source).pathname.split('/').pop())}));added++;
    }
    album.loaded=true;status(`已加入 ${added} 张图片。相册 ${data.title} 共识别 ${data.items.length} 张图片；视频不加入。`);
  }catch(e){status(e.message);if(e.challenge)showChallenge(e.challenge,()=>authorize([album.source],()=>expandAlbum(album)));}
  finally{busy=false;renderAlbums();render();}
}

async function scan() {
  selectionAnchor=null;
  threadState=null;
  busy=true;sync();status('正在读取当前页的帖子正文…');
  try {
    if(!Number.isInteger(sourceId)||sourceId<=0)throw Error('请先打开论坛帖子或相册，再点击扩展图标');
    const tab=await chrome.tabs.get(sourceId);
    const source=new URL(tab.url || '');
    if(source.protocol!=='https:'||source.username||source.password)throw Error('请在 HTTPS 论坛帖子或相册页面点击扩展图标');
    const isAlbum=/^\/a\/[\w-]+\/?$/.test(source.pathname), isFolder=/^\/f\/[\w-]+\/?$/.test(source.pathname);
    const [result]=await chrome.scripting.executeScript({target:{tabId:sourceId},func:isAlbum ? scanGallery : isFolder ? scanFolder : scanPage});
    snapshot=result.result;
    $('title').textContent=snapshot.title;
    $('source').href=snapshot.url;
    const thread=new URL(snapshot.url).pathname.split('/').filter(Boolean);
    $('folder').value=safeFolder(isAlbum || isFolder ? `${snapshot.title}_${thread[1]}` : `${thread[1] || '帖子'}_${thread[2] || 'page-1'}`);
    items=snapshot.items.map(prepare);albums=snapshot.albums || [];
    status(items.length || albums.length ? `发现 ${items.length} 张图片${albums.length ? `，以及 ${albums.length} 个相册（可在下方展开）` : ''}。解析原图后可勾选下载。` : '未找到图片；请确认页面已经加载、登录状态正常。');
  } catch(e) { items=[];albums=[];status(e.message); }
  finally {busy=false;renderAlbums();render();loadVideoPreviews();}
}

async function scanThread() {
  if(busy || !snapshot?.thread)return;
  selectionAnchor=null;busy=true;stop=false;
  if(!threadState || threadState.complete){
    threadState={layout:snapshot.thread.layout,baseUrl:snapshot.thread.baseUrl,nextPage:1,total:snapshot.thread.total,complete:false};
    items=[];albums=[];snapshot={...snapshot,posts:0};
    $('source').href=threadState.baseUrl;
    // A folder name already covers every page.
    if(threadState.layout!=='folder')$('folder').value=safeFolder(new URL(threadState.baseUrl).pathname.split('/')[2]+'_全部页');
  }
  renderAlbums();render();
  const seen=new Set(items.map(x=>x.source)), seenAlbums=new Set(albums.map(x=>x.source));
  let error='';
  try{
    await collectThread(threadState,{
      concurrency:taskConcurrency(),
      shouldStop:()=>stop,
      onProgress:(page,total,pages)=>{
        $('progress').hidden=false;$('progress').max=total;$('progress').value=page-1;
        status(`正在扫描第 ${pages.join('、') || page} 页 / 共 ${total} 页 · ${taskConcurrency()} 路并发 · 已收集 ${items.length} 张图片`);
      },
      readPage:async url=>{
        const result=await chrome.runtime.sendMessage({type:'threadPage',url});
        fail(result);
        return result?.page;
      },
      onPage:data=>{
        const start=items.length;
        for(const item of data.items){
          if(seen.has(item.source))continue;
          seen.add(item.source);items.push(prepare({...item,id:items.length+1}));
        }
        for(const album of data.albums||[]){
          if(seenAlbums.has(album.source))continue;
          seenAlbums.add(album.source);albums.push({...album,page:data.thread.page});
        }
        snapshot.posts+=data.posts;
        renderAlbums();render(start);loadVideoPreviews();
        $('progress').max=Math.max(threadState.total,data.thread.total);$('progress').value=data.thread.page;
      }
    });
  }catch(e){error=e.message;if(e.challenge)showChallenge(e.challenge,()=>authorize([threadState.baseUrl],scanThread));}
  finally{
    busy=false;items.forEach(paint);sync();
    const name=listingName();
    status(`${threadState.complete?name+'扫描完成':error?name+'扫描暂停':'已停止'+name+'扫描'}：已收集 ${threadState.nextPage-1}/${threadState.total} 页，${items.length} 张图片${albums.length?`，${albums.length} 个相册`:''}。${error?error+'。可打开待扫描页检查后继续。':threadState.complete?`可解析原图、筛除重复并选择下载${albums.length?'；相册可按需展开':''}。`:'已保留结果，可继续扫描剩余页。'}`);
  }
}

async function batch(queue,action,label) {
  busy=true;stop=false;hideChallenge();sync();items.forEach(paint);
  let challenge='';
  status(`${label} 0/${queue.length}`);
  let cursor=0,finished=0,errors=0;
  $('progress').hidden=false;$('progress').max=queue.length||1;$('progress').value=0;
  async function worker() {
    while(!stop && cursor<queue.length) {
      const item=queue[cursor++];
      try{await action(item);}catch(e){
        item.phase='error';item.note=e.message;errors++;
        // Stop scheduling: the rest would hit the same check until the person passes it.
        if(e.challenge&&!challenge){challenge=e.challenge;stop=true;}
      }
      finally{finished++;$('progress').value=finished;update(item);status(`${label} ${finished}/${queue.length}${errors?` · ${errors} 张失败，可重试`:''}`);}
    }
  }
  const limit=label==='去重' ? 1 : label==='下载' && queue.some(x=>x.kind==='gallery-file'||isVideo(x)) ? Math.min(2,taskConcurrency()) : taskConcurrency();
  try{await Promise.all(Array.from({length:Math.min(limit,queue.length)},()=>worker()));}
  finally{
    busy=false;items.forEach(paint);sync();
    if(challenge){
      status(`已暂停${label}：处理 ${finished}/${queue.length} 张，遇到真人验证。验证后继续即可，已完成的不会重做。`);
      const button={'解析':'resolve','下载':'download','去重':'dedup'}[label];
      showChallenge(challenge,()=>$(button).click());
    } else status(`${stop?'已停止排队':label+'结束'}：处理 ${finished}/${queue.length} 张，${errors} 张失败。${label==='下载'?'已完成的图片不会重复下载。':'可检查预览后下载已选图片。'}`);
  }
}

async function deduplicate() {
  const seen=new Map();
  // Prefer a successfully saved copy even when it occurs later in the list.
  const queue=items.filter(x=>!isVideo(x)&&x.original&&allowedImage(x.original)&&x.phase!=='duplicate').sort((a,b)=>Number(b.phase==='done')-Number(a.phase==='done'));
  await batch(queue,async item=>{
    const done=item.phase==='done';
    if(!done){item.note='正在读取原图并检查重复…';update(item);}
    const hash=await fingerprints.get(fingerprintKey(item),async()=>(await loadImage(item)).blob);
    const keeper=seen.get(hash);
    if(keeper && !done){
      if(item.selected&&eligible(keeper)){keeper.selected=true;update(keeper);}
      item.selected=false;item.phase='duplicate';item.note=`重复图片 · 与第 ${keeper.id} 张文件完全相同，已排除`;
    } else {
      if(!keeper)seen.set(hash,item);
      if(!done){item.phase='ready';item.note='已检查文件内容 · 未发现重复';}
    }
  },'去重');
}

async function resolve(item) {
  if(isVideo(item))return resolveVideoItem(item);
  item.note='正在解析原图…';update(item);
  const result=await chrome.runtime.sendMessage({type:'resolve',url:item.source});
  fail(result);
  if(!result?.url||!allowedImage(result.url))throw Error('没有取得可确认的原图，已跳过');
  item.original=result.url;item.selected=true;item.phase='ready';item.note='已确认图床原图 · 可下载';
  usePreview(item,item.original);
}

// Video previews come from each video page's share image. Read without a tab, four at a time,
// and only for origins the person has already allowed; otherwise a button asks for access.
async function loadVideoPreviews() {
  const queue=items.filter(x=>isVideo(x)&&!x.preview&&!x.thumbTried);
  const origins=[...new Set(queue.map(x=>originPattern(x.source)))];
  const allowed=new Set();
  for(const origin of origins)if(await chrome.permissions.contains({origins:[origin]}))allowed.add(origin);
  const ready=queue.filter(x=>allowed.has(originPattern(x.source)));
  $('videoPreviews').hidden=ready.length===queue.length&&!blockedPreviews.size;
  let cursor=0;
  await Promise.all(Array.from({length:Math.min(4,ready.length)},async()=>{
    while(cursor<ready.length){
      const item=ready[cursor++];item.thumbTried=true;
      try{
        const response=await fetch(item.source,{credentials:'include',signal:AbortSignal.timeout(20000)});
        const thumb=response.ok ? readVideoThumb(await response.text(),item.source) : '';
        if(thumb&&!item.preview){item.preview=thumb;item.card.querySelector('img').src=thumb;}
      }catch{}
    }
  }));
}

// A missing or broken preview is replaced by the resolved original (preview only; the
// broken-image fallback above still applies if the original cannot be shown directly either).
async function usePreview(item,url){
  if(!url||(!item.previewBroken&&item.preview))return;
  item.preview=url;item.fallbackFor=undefined;item.previewBroken=false;
  await referers.ensure(url,item.source).catch(error=>console.warn('[referer]',error));
  item.card.querySelector('img').src=url;
}

// A preview the page could not load directly (sites behind a check keep their cookies first-party)
// is read once with the extension's access and shown from memory. Preview only, never saved.
const blockedPreviews=new Set();
let previewSlots=4;
// Why a preview is missing, shown on its card (website text only through textContent).
function previewNote(item,text){
  let note=item.card.querySelector('.preview-note');
  if(!note){note=document.createElement('p');note.className='preview-note';item.card.querySelector('.details').insertBefore(note,item.card.querySelector('.links'));}
  note.textContent=text;note.hidden=!text;
}

async function previewFallback(item) {
  if(!item.preview||item.fallbackFor===item.preview||item.preview.startsWith('blob:'))return;
  let origin;try{origin=originPattern(item.preview);}catch{previewNote(item,'预览地址无效');return;}
  if(!await chrome.permissions.contains({origins:[origin]})){
    blockedPreviews.add(item);$('videoPreviews').hidden=false;
    previewNote(item,`预览需要 ${new URL(item.preview).hostname} 的访问权限，点上方“加载预览”`);
    status(`有 ${blockedPreviews.size} 张预览需要站点访问权限，点“加载预览”授权后显示。`);
    return;
  }
  item.fallbackFor=item.preview;blockedPreviews.delete(item);
  while(previewSlots<=0)await new Promise(resolve=>setTimeout(resolve,100));
  previewSlots--;
  try{
    await referers.ensure(item.preview,item.kind==='direct'||!item.original||item.preview!==item.original ? (item.pageUrl||snapshot?.url||item.source) : item.source).catch(error=>console.warn('[referer]',error));
    const response=await fetch(item.preview,{credentials:'include',signal:AbortSignal.timeout(20000)});
    const blob=response.ok ? await response.blob() : null;
    if(blob&&/^image\//i.test(blob.type)){item.preview=URL.createObjectURL(blob);item.fallbackFor=item.preview;item.card.querySelector('img').src=item.preview;previewNote(item,'');}
    else previewNote(item,response.ok ? `预览返回的不是图片（${blob?.type||'未知类型'}）` : `预览加载失败（HTTP ${response.status}）`);
  }catch(error){previewNote(item,`预览加载失败：${error.message}`);}
  finally{previewSlots++;}
}

async function resolveVideoItem(item) {
  item.note='正在打开视频页…（需要验证时会切到前台，请在那里完成）';update(item);
  const result=await chrome.runtime.sendMessage({type:'video',url:item.source});
  fail(result);
  if(!result?.url||!allowedVideo(result.url))throw Error('没有取得视频下载地址，已跳过');
  item.original=result.url;item.name=result.name||item.name;item.selected=true;item.phase='ready';item.note=`已取得视频下载地址 · ${item.name||'可下载'}`;
  if(result.thumb&&!item.preview){item.preview=result.thumb;item.card.querySelector('img').src=result.thumb;}
}

// Videos go straight to Chrome's downloader with a freshly signed link; they are not read into memory.
async function saveVideo(item) {
  item.note='正在刷新视频下载地址…';update(item);
  const fresh=await chrome.runtime.sendMessage({type:'video',url:item.source});
  fail(fresh);
  if(!fresh?.url||!allowedVideo(fresh.url))throw Error('无法刷新视频下载地址，已跳过');
  item.original=fresh.url;
  const name=fresh.name||item.name||'video.mp4', ext=(name.match(/\.([a-z0-9]+)$/i)?.[1]||'mp4').toLowerCase();
  const filename=`帖子图片/${safeFolder($('folder').value)}/${String(item.id).padStart(3,'0')}_${safeFolder(name.replace(/\.[^.]+$/,''))}.${ext}`;
  item.note='正在下载视频…';update(item);
  const id=await chrome.downloads.download({url:fresh.url,filename,saveAs:false,conflictAction:'uniquify'});
  await waitForDownload(id,chrome,30*60*1000);
  item.phase='done';item.selected=false;item.note=`已保存视频 · ${name}`;
}

// Share the actual saving promise: duplicates must observe its success or failure.
const originalSaves=new Map();
async function save(item) {
  const key=item.kind==='gallery-file'||isVideo(item) ? item.source : item.original;
  const existing=originalSaves.get(key);
  if(existing){
    item.note='等待相同原图保存完成…';update(item);
    await existing;
    item.phase='done';item.selected=false;item.note='相同原图已保存，跳过重复';return;
  }
  const promise=isVideo(item) ? saveVideo(item) : saveFile(item);
  originalSaves.set(key,promise);
  try{await promise;}catch(e){originalSaves.delete(key);throw e;}
}

async function saveFile(item) {
  item.note='获取并验证图片文件…';update(item);
  let objectUrl;
  try {
    const {blob,info}=await loadImage(item);
    await fingerprints.get(fingerprintKey(item),async()=>blob);
    const base=item.kind==='gallery-file' && item.name ? safeFolder(item.name.replace(/\.[^.]+$/,'')) : `post-${safeFolder(item.post)}`;
    const name=`帖子图片/${safeFolder($('folder').value)}/${item.albumFolder?item.albumFolder+'/':''}${String(item.id).padStart(3,'0')}_${base}.${info.ext}`;
    objectUrl=URL.createObjectURL(blob);
    item.note=`正在保存 · ${info.width} × ${info.height}`;update(item);
    const id=await chrome.downloads.download({url:objectUrl,filename:name,saveAs:false,conflictAction:'uniquify'});
    await waitForDownload(id,chrome,item.kind==='gallery-file'?300000:120000);
    item.phase='done';item.selected=false;item.note=`已保存 · ${info.width} × ${info.height}`;
  } finally {if(objectUrl)URL.revokeObjectURL(objectUrl);}
}

async function loadImage(item) {
    if(item.kind==='gallery-file'){
      item.note='正在刷新 相册原图地址…';update(item);
      const fresh=await chrome.runtime.sendMessage({type:'resolve',url:item.source});
      fail(fresh);
      if(!fresh?.url || !allowedImage(fresh.url))throw Error('无法刷新原图地址，已跳过');
      item.original=fresh.url;
    }
    await requireAccess(item.original);
    await referers.ensure(item.original,refererFor(item)).catch(error=>console.warn('[referer]',error));
    const response=await fetch(item.original,{credentials:'include',redirect:'error',signal:AbortSignal.timeout(item.kind==='gallery-file'?180000:45000)});
    if(isChallengeResponse(response))throw new ChallengeError(item.original);
    if(!response.ok)throw Error(`图片请求失败（HTTP ${response.status}），可打开来源检查后重试`);
    if(!allowedImage(response.url))throw Error('图片跳转到未支持的地址，已跳过');
    const blob=await response.blob();
    const info=await validateBlob(blob);
    return {blob,info};
}

$('rescan').addEventListener('click',scan);
$('scanThread').addEventListener('click',()=>authorize([snapshot?.thread?.baseUrl],scanThread));
$('resolve').addEventListener('click',()=>{const queue=items.filter(needsResolve);return authorize(queue.map(x=>x.source),()=>batch(queue,resolve,'解析'));});
$('download').addEventListener('click',()=>{const queue=items.filter(x=>x.selected&&eligible(x));return authorize(accessFor(queue),()=>batch(queue,save,'下载'));});
$('dedup').addEventListener('click',()=>authorize(accessFor(items.filter(x=>x.original)),deduplicate));
$('videoPreviews').addEventListener('click',async()=>{
  const blocked=[...blockedPreviews];
  const urls=[...items.filter(x=>isVideo(x)&&!x.preview).map(x=>x.source),...blocked.map(x=>x.preview)];
  if(!await requestAccess(urls)){status('未获得站点访问权限，无法读取预览。');return;}
  $('videoPreviews').hidden=true;
  loadVideoPreviews();blocked.forEach(previewFallback);
});
$('challengeOpen').addEventListener('click',()=>chrome.tabs.create({url:$('challengeOpen').dataset.url,active:true}));
$('challengeRetry').addEventListener('click',()=>{const retry=challengeRetry;hideChallenge();if(retry)retry();});
$('stop').addEventListener('click',()=>{stop=true;status('停止安排新任务；当前正在处理的页面或图片结束后停止。');});
$('select').addEventListener('click',()=>{selectionAnchor=null;items.forEach(x=>{x.selected=eligible(x);});refreshSelection();});
$('clear').addEventListener('click',()=>{selectionAnchor=null;items.forEach(x=>{x.selected=false;});refreshSelection();});
window.addEventListener('beforeunload',event=>{if(busy){event.preventDefault();event.returnValue='';}});
scan();
