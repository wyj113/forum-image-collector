// Self-contained functions: Chrome serializes these into the source tab.
export function scanPage(doc = document, expectedUrl = '') {
  doc ||= document;
  // Kept inside the reader because Chrome serializes this function into the tab.
  const pageInfo = raw => {
    try {
      const u=new URL(raw,doc.baseURI), match=u.pathname.match(/^\/threads\/([^/]+)\/(?:page-([1-9]\d*)\/?)?$/);
      if(u.protocol!=='https:'||u.username||u.password||!match)return null;
      return {baseUrl:`${u.origin}/threads/${match[1]}/`,page:Number(match[2]||1)};
    }catch{return null;}
  };
  const current=pageInfo(doc.location.href), expected=expectedUrl && pageInfo(expectedUrl);
  if(expectedUrl && (!current||!expected||current.baseUrl!==expected.baseUrl||current.page!==expected.page||doc.readyState==='loading'))return {ready:false,items:[],albums:[]};
  let thread=null;
  if(current){
    thread={...current,total:current.page,nextUrl:'',error:''};
    for(const link of doc.querySelectorAll('.pageNav-main a[href]')){
      const page=pageInfo(link.href);
      if(page?.baseUrl===current.baseUrl && Number.isSafeInteger(page.page))thread.total=Math.max(thread.total,page.page);
    }
    const nextLinks=[...doc.querySelectorAll('a.pageNav-jump--next[href],a.pageNavSimple-el--next[href]')];
    for(const link of nextLinks){
      const next=pageInfo(link.href);
      if(next?.baseUrl!==current.baseUrl || next.page!==current.page+1){thread.error='下一页链接异常，已停止自动翻页';break;}
      thread.nextUrl=`${current.baseUrl}page-${next.page}`;
      thread.total=Math.max(thread.total,next.page);
    }
    if(current.page<thread.total&&!thread.nextUrl)thread.error='未找到下一页链接，无法确认分页完整';
  }
  const absolute = raw => {
    try { const u = new URL(raw, doc.baseURI); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
  };
  const posts = [...doc.querySelectorAll('article.message--post, .post[id], article[data-post-id]')];
  const excluded = 'blockquote,.bbCodeBlock--quote,.message-signature,.signature,.message-user,.avatar,.smilie,.emoji,.reactionsBar,.reaction,.bbMediaWrapper,.bbCodeBlock--video,video,iframe,.advertisement,.adsbygoogle,[data-ad]';
  const items = [], seen = new Set(), albums = [], seenAlbums = new Set();
  // Site logos and icons served from asset folders (e.g. /assets/img/logo-small.png).
  const siteLogo = url => /\/(?:assets|static|_next\/static|public)\/(?:[^?#]*\/)?(?:logo|favicon|icon|apple-touch-icon)[\w.-]*\.(?:png|svg|ico|gif|webp|jpe?g)(?:[?#]|$)/i.test(url || '');
  const cardOf = node => node.closest('.bbCodeBlock--unfurl, .unfurl, [data-unfurl]');
  // A preview card showing the linked site's logo links to a site page, not to a file.
  const logoCard = card => Boolean(card) && [...card.querySelectorAll('img')].some(img => siteLogo(absolute(img.getAttribute('src') || img.getAttribute('data-src') || '')));
  // Video file hosts: a watch page /v/<id>, an embedded player /embed/<id> and the
  // download page /d/<id> of the same file, on another origin.
  const videoPage = raw => {
    const href=absolute(raw), match=href.match(/^https:\/\/([^/?#]+)\/(?:v|d|embed)\/([\w-]+)\/?(?:[?#].*)?$/);
    if(!match || new URL(href).username || new URL(href).password || new URL(href).host===doc.location.host)return '';
    // Streaming platforms use the same /embed/<id> shape but have no file download page.
    if(/(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(new URL(href).hostname))return '';
    return `https://${match[1]}/d/${match[2]}`;
  };
  let ignored = 0;
  for (const post of posts) {
    const postNumber = [...post.querySelectorAll('.message-attribution a')].map(a=>a.textContent.trim()).find(t=>/^#\d+$/.test(t))?.slice(1) || post.getAttribute('data-post-id') || post.id.replace('js-post-','');
    for (const a of post.querySelectorAll('.message-body .bbWrapper a[href], .postbody .content a[href], .cooked a[href]')) {
      if (a.closest(excluded)) continue;
      const href = absolute(a.getAttribute('href'));
      if (!/^https:\/\/[^/?#]+\/a\/[\w-]+\/?(?:[?#].*)?$/.test(href)) continue;
      const u = new URL(href); u.hash='';u.search='';u.pathname=u.pathname.replace(/\/$/,'');
      if (!seenAlbums.has(u.href)) { seenAlbums.add(u.href);albums.push({source:u.href,post:postNumber}); }
    }
    // Embedded players sit in media wrappers, which stay excluded for pictures; only quotes,
    // signatures and ads are skipped here. Lazy embeds keep their address in a data attribute.
    for (const frame of post.querySelectorAll('.message-body .bbWrapper iframe, .postbody .content iframe, .cooked iframe')) {
      if (frame.closest('blockquote,.bbCodeBlock--quote,.message-signature,.signature,.message-user,.advertisement,.adsbygoogle,[data-ad]')) continue;
      const source = ['src','data-src','data-s9e-mediaembed-src'].map(x=>videoPage(frame.getAttribute(x)||'')).find(Boolean);
      if (!source || seen.has(source)) continue;
      seen.add(source);
      items.push({id:items.length + 1, post:postNumber, preview:'', source, kind:'video-page', original:'', page:current?.page, pageUrl:doc.location.href});
    }
    for (const a of post.querySelectorAll('.message-body .bbWrapper a[href], .postbody .content a[href], .cooked a[href]')) {
      if (a.closest(excluded) || logoCard(cardOf(a))) continue;
      const source = videoPage(a.getAttribute('href'));
      if (!source || seen.has(source)) continue;
      seen.add(source);
      const thumb = a.querySelector('img');
      const preview = thumb && ['data-src','data-original','data-url','src'].map(x=>thumb.getAttribute(x)).filter(Boolean).map(absolute).find(Boolean) || '';
      items.push({id:items.length + 1, post:postNumber, preview, source, kind:'video-page', original:'', page:current?.page, pageUrl:doc.location.href});
    }
    for (const img of post.querySelectorAll('.message-body .bbWrapper img, .postbody .content img, .cooked img')) {
      if (img.closest(excluded)) { ignored++; continue; }
      // Link preview cards show the linked site's logo or share image. Keep them only when the
      // card links to a supported image page; otherwise they are decoration, not post pictures.
      const unfurl = cardOf(img);
      if (unfurl) {
        const target = absolute(unfurl.getAttribute('data-url') || unfurl.querySelector('a[href]')?.getAttribute('href') || '');
        if (!/^https:\/\/[^/?#]+\/(?:img|f)\/[\w-]+\/?(?:[?#].*)?$/.test(target)) { ignored++; continue; }
      }
      const preview = ['data-src','data-original','data-url','src'].map(a=>img.getAttribute(a)).filter(Boolean).map(absolute).find(Boolean);
      if (!preview || /\/(?:avatars|smilies|emoji|reactions|styles)\//i.test(preview)) { ignored++; continue; }
      if (siteLogo(preview)) { ignored++; continue; }
      const anchor = img.closest('a[href]');
      const href = anchor && absolute(anchor.getAttribute('href'));
      if (href && videoPage(href)) continue; // listed above as a video page
      if (href && (/\/(?:v|video|videos|embed)\//i.test(href) || /\.(?:mp4|webm|mov)(?:[?#]|$)/i.test(href))) { ignored++; continue; }
      const source = href || preview;
      if (/^https:\/\/[^/?#]+\/a\//.test(source)) continue;
      let kind = /^https:\/\/[^/?#]+\/img\/[\w-]+\/?(?:[?#].*)?$/.test(source) ? 'host' : 'direct';
      if (/^https:\/\/[^/?#]+\/f\/[\w-]+\/?(?:[?#].*)?$/.test(source)) kind = 'gallery-file';
      if (anchor && !href) kind = 'unsupported';
      if (href && !['host','gallery-file'].includes(kind) && !/\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]|$)/i.test(href) && !/\/attachments\//i.test(href)) kind = 'unsupported';
      const key = source.split('#')[0];
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({id:items.length + 1, post:postNumber, preview, source:key, kind, original:kind === 'direct' ? key : '',page:current?.page,pageUrl:doc.location.href});
    }
  }
  return {title:doc.title, url:doc.location.href, posts:posts.length, ignored, items, albums,thread,ready:Boolean(posts.length)};
}

export function scanGallery(doc = document, expectedUrl = '') {
  doc ||= document;
  if(expectedUrl && (new URL(expectedUrl).origin !== doc.location.origin || new URL(expectedUrl).pathname.replace(/\/$/,'') !== doc.location.pathname.replace(/\/$/,''))) return {ready:false,items:[]};
  const items=[],seen=new Set();
  const title=doc.querySelector('h1')?.textContent.trim() || doc.title;
  const grid=doc.querySelector('#galleryGrid');
  for (const tile of grid?.querySelectorAll('.theItem') || []) {
    const name=tile.querySelector('.theName')?.textContent.trim();
    if (!tile.querySelector('.type-Image') || !/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(name || '')) continue;
    const link=tile.querySelector('a[href]');
    const image=tile.querySelector('img.grid-images_box-img');
    if (!link || !image) continue;
    const source=new URL(link.getAttribute('href'),doc.baseURI);
    if (source.origin !== doc.location.origin || source.protocol !== 'https:' || source.username || source.password || !/^\/f\/[\w-]+\/?$/.test(source.pathname)) continue;
    source.search='';source.hash='';source.pathname=source.pathname.replace(/\/$/,'');
    if (seen.has(source.href)) continue;
    const preview=new URL(image.getAttribute('data-src') || image.getAttribute('src'),doc.baseURI);
    if (preview.protocol !== 'https:') continue;
    seen.add(source.href);
    items.push({id:items.length+1,post:'相册',kind:'gallery-file',source:source.href,original:'',preview:preview.href,name,album:title,albumUrl:doc.location.href,size:tile.querySelector('.theSize')?.textContent.trim() || ''});
  }
  return {title,url:doc.location.href,posts:0,items,albums:[],ready:Boolean(grid)};
}

export function scanFolder(doc = document, expectedUrl = '') {
  doc ||= document;
  // Kept inside the reader because Chrome serializes this function into the tab.
  const pageInfo = raw => {
    try {
      const u=new URL(raw,doc.baseURI), match=u.pathname.match(/^\/f\/([\w-]+)\/?$/), page=u.searchParams.get('page');
      if(u.protocol!=='https:'||u.username||u.password||!match||(page!==null&&!/^[1-9]\d*$/.test(page)))return null;
      return {baseUrl:`${u.origin}/f/${match[1]}`,page:Number(page||1)};
    }catch{return null;}
  };
  const current=pageInfo(doc.location.href), expected=expectedUrl && pageInfo(expectedUrl);
  if(!current||expectedUrl && (!expected||current.baseUrl!==expected.baseUrl||current.page!==expected.page||doc.readyState==='loading'))return {ready:false,items:[],albums:[]};
  const thread={layout:'folder',baseUrl:current.baseUrl,page:current.page,total:current.page,nextUrl:'',error:''};
  const totals=new Set();
  for(const info of doc.querySelectorAll('.pagination .page-info')){
    const shown=info.textContent.match(/(\d+)\s*\/\s*(\d+)/);
    if(!shown||Number(shown[1])!==current.page)thread.error='页码与地址不一致，已停止自动翻页';
    else totals.add(Number(shown[2]));
  }
  if(totals.size>1)thread.error='页码异常，已停止自动翻页';
  else if(totals.size)thread.total=[...totals][0];
  if(thread.total<current.page)thread.error||='页码超出范围';
  for(const link of doc.querySelectorAll('.pagination a.page-link[href]')){
    const page=pageInfo(link.getAttribute('href'));
    if(page?.baseUrl!==current.baseUrl){thread.error='分页链接异常，已停止自动翻页';break;}
    if(page.page===current.page+1)thread.nextUrl=`${current.baseUrl}?page=${page.page}`;
  }
  if(current.page<thread.total&&!thread.nextUrl)thread.error||='未找到下一页链接，无法确认分页完整';
  const absolute = raw => {
    try { const u = new URL(raw, doc.baseURI); return raw && u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; }
  };
  const items=[],seen=new Set(),grid=doc.querySelector('#filesGrid');
  for (const tile of grid?.querySelectorAll('.file-item') || []) {
    const name=(tile.getAttribute('data-name') || tile.querySelector('.file-name')?.textContent || '').trim();
    if (tile.getAttribute('data-type') !== 'images' || !/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(name)) continue;
    // The tile and its download control must name the same file page.
    const slugs=new Set([
      tile.getAttribute('onclick')?.match(/^\s*window\.location\.href\s*=\s*'\/d\/([\w-]+)'\s*;?\s*$/)?.[1],
      tile.querySelector('.download-btn')?.getAttribute('onclick')?.match(/\bdownloadFile\('([\w-]+)'\)\s*;?\s*$/)?.[1]
    ].filter(Boolean));
    const preview=absolute(tile.querySelector('.file-preview img')?.getAttribute('src'));
    if (slugs.size !== 1 || !preview) continue;
    const source=`${doc.location.origin}/d/${[...slugs][0]}`;
    if (seen.has(source)) continue;
    seen.add(source);
    items.push({id:items.length+1,post:'文件夹',kind:'gallery-file',source,original:'',preview,name,size:tile.querySelector('.file-meta')?.textContent.trim() || '',page:current.page,pageUrl:doc.location.href});
  }
  const title=doc.querySelector('h1.folder-title')?.textContent.trim() || doc.title;
  return {title,url:doc.location.href,posts:0,items,albums:[],thread,ready:Boolean(grid)};
}

export function readFileImage(doc = document, expectedUrl = '') {
  doc ||= document;
  if(expectedUrl && (new URL(expectedUrl).origin !== doc.location.origin || new URL(expectedUrl).pathname.replace(/\/$/,'') !== doc.location.pathname.replace(/\/$/,''))) return '';
  const name=doc.querySelector('h1')?.textContent.trim();
  if (!/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(name || '')) return '';
  const raw=doc.querySelector('img#img-main')?.getAttribute('src');
  const download=[...doc.querySelectorAll('a[href]')].find(a=>/^Download$/i.test(a.textContent.trim()) && /^https:\/\/[^/?#]+\/file\/[\w-]+\/?$/.test(a.href));
  if (!raw || !download) return '';
  const u=new URL(raw,doc.baseURI);
  if (u.protocol!=='https:' || u.username || u.password || !/^\/storage\/media\/[^/]+\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(u.pathname)) return '';
  return u.href;
}

export function readDetailImage(doc = document, expectedUrl = '') {
  doc ||= document;
  if(expectedUrl && (new URL(expectedUrl).origin !== doc.location.origin || new URL(expectedUrl).pathname.replace(/\/$/,'') !== doc.location.pathname.replace(/\/$/,''))) return '';
  const name=doc.querySelector('h1#fileTitle')?.textContent.trim();
  if (!/\.(?:jpe?g|png|webp|gif|avif|bmp)$/i.test(name || '')) return '';
  // Page scripts fill the preview with the signed stored file; its name must match the UUID in the file details.
  const raw=doc.querySelector('img#imagePreview')?.getAttribute('src');
  const id=[...doc.querySelectorAll('#detailsContent span')].find(span=>span.textContent.trim()==='UUID')?.nextElementSibling?.textContent.trim();
  const download=doc.querySelector('a#downloadButton');
  if (!raw || !download || !/^(?:↓\s*)?Download$/i.test(download.textContent.replace(/\s+/g,' ').trim()) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '')) return '';
  const u=new URL(raw,doc.baseURI);
  const stored=u.pathname.match(/^\/v2\/([0-9a-f-]{36})\.(?:jpe?g|png|webp|gif|avif|bmp)$/i)?.[1];
  if (u.protocol!=='https:' || u.username || u.password || stored?.toLowerCase() !== id.toLowerCase()) return '';
  return u.href;
}

// Video download page: #fileName names a video and #downloadBtn carries the signed file URL
// once the page is ready. A human-check widget on the page means the person must pass it first.
export function readVideoPage(doc = document, expectedUrl = '') {
  doc ||= document;
  if(expectedUrl && (new URL(expectedUrl).origin !== doc.location.origin || new URL(expectedUrl).pathname.replace(/\/$/,'') !== doc.location.pathname.replace(/\/$/,''))) return null;
  const name=doc.querySelector('#fileName')?.textContent.trim() || '';
  const button=doc.querySelector('a#downloadBtn');
  if (!button || !/\.(?:mp4|webm|mov|m4v|mkv)$/i.test(name)) return null;
  const https = raw => { try { const u=new URL(raw,doc.baseURI); return u.protocol==='https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
  const thumb=https(doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '');
  const raw=button.getAttribute('href') || '';
  const url=raw && !raw.startsWith('#') && !button.classList.contains('pointer-events-none') ? https(raw) : '';
  if (url) return {state:'ready',url,name,thumb};
  const check=Boolean(doc.querySelector('altcha-widget, .cf-turnstile, .h-captcha, .g-recaptcha, [data-captcha]'));
  return {state:check ? 'check' : 'loading',name,thumb};
}

export function readHost(doc = document, expectedUrl = '') {
  doc ||= document;
  if(expectedUrl && (new URL(expectedUrl).origin !== doc.location.origin || new URL(expectedUrl).pathname.replace(/\/$/,'') !== doc.location.pathname.replace(/\/$/,''))) return '';
  const image = doc.querySelector('img[alt="Full resolution"]');
  if (!image) return '';
  const raw = image.getAttribute('src');
  if (!raw) return '';
  const full = new URL(raw, doc.baseURI).href;
  const match = [...doc.querySelectorAll('a[download][href]')].find(a => /Download Image/i.test(a.textContent) && new URL(a.getAttribute('href'),doc.baseURI).href === full);
  return match ? full : '';
}

// URL shape validation only; runtime access is separately checked per origin.
export function allowedImage(value) {
  try {
    const u=new URL(value);
    return u.protocol==='https:' && !u.username && !u.password &&
      !/\/(?:avatars|smilies|emoji|reactions|styles|thumbs|thumbnails)\//i.test(u.pathname) &&
      (/\.(?:jpe?g|png|webp|gif|avif|bmp)(?:$)/i.test(u.pathname) || /^\/attachments\//.test(u.pathname));
  }catch{return false;}
}

// Preview for a video page: its share image (og:image), read from the page HTML without a tab.
// Used only as a preview, never as the file to save.
export function readVideoThumb(html, baseUrl) {
  for (const tag of String(html).match(/<meta\b[^>]*>/gi) || []) {
    if (!/\bproperty\s*=\s*["']og:image["']/i.test(tag)) continue;
    const raw = tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i);
    const value = (raw?.[1] ?? raw?.[2] ?? '').replace(/&amp;/g,'&');
    try { const u=new URL(value, baseUrl); if (u.protocol==='https:' && !u.username && !u.password) return u.href; } catch {}
  }
  return '';
}

// Signed video file URL: HTTPS without credentials; the host decides the path.
export function allowedVideo(value) {
  try { const u=new URL(value); return u.protocol==='https:' && !u.username && !u.password; } catch { return false; }
}

export function safeFolder(value) {
  return String(value).replace(/[\x00-\x1f<>:"/\\|?*]/g,'_').replace(/\.{2,}/g,'_').replace(/^[. ]+|[. ]+$/g,'').slice(0,90) || '帖子图片';
}

export async function validateBlob(blob, decoder = createImageBitmap) {
  const ext = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif','image/bmp':'bmp'}[blob.type.split(';')[0].toLowerCase()];
  if (!ext || !blob.size) throw Error('服务器返回的不是支持的图片（可能是登录或验证页面）');
  let bitmap;
  try { bitmap = await decoder(blob); } catch { throw Error('图片解码失败，已跳过'); }
  const {width,height} = bitmap;
  bitmap.close?.();
  if (width < 80 || height < 80) throw Error('图片尺寸过小，已跳过');
  return {width,height,ext};
}
