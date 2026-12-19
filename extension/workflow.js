import {readHost,readFileImage,readDetailImage,readVideoPage,scanFolder,scanGallery,scanPage,allowedImage,allowedVideo} from './core.js';
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));

// Anti-bot interstitials ("checking your browser" pages) keep the requested URL
// but replace the document; their tab titles are the stable signal.
export const CHALLENGE_TITLE=/^(?:just a moment|attention required|checking your browser|one moment,? please|please wait|请稍候|請稍候|ddos-guard)/i;
// How long an interstitial may stay before we stop waiting for it to clear by itself.
export const CHALLENGE_GRACE=6000;

// The person must pass the check in a visible tab; the extension never answers it.
export class ChallengeError extends Error {
  constructor(url){
    super('需要真人验证：请在打开的页面里完成验证，再点“验证完成，继续”');
    this.challenge=url;
  }
}

// An HTTP response that is an anti-bot interstitial rather than the requested file.
export function isChallengeResponse(response){
  if(response.ok || !response.headers)return false;
  if(response.headers.get('cf-mitigated')==='challenge')return true;
  const type=response.headers.get('content-type')||'';
  return [403,429,503].includes(response.status) && type.includes('text/html');
}

export async function resolveHost(url, api = chrome) {
  const layout=/^https:\/\/[^/?#]+\/(img|f|d)\/[\w-]+\/?(?:[?#].*)?$/.exec(url)?.[1];
  const reader={img:readHost,f:readFileImage,d:readDetailImage}[layout];
  if (!reader) throw Error('暂不支持这个图床');
  const original=await inspectTemporary(url,reader,api,false);
  if (!allowedImage(original)) throw Error('原图域名或格式尚未支持，已跳过');
  return original;
}

export async function resolveAlbum(url, api = chrome) {
  if (!/^https:\/\/[^/?#]+\/a\/[\w-]+\/?(?:[?#].*)?$/.test(url)) throw Error('暂不支持这个相册');
  return inspectTemporary(url,scanGallery,api,true);
}

// Paged listings: forum thread pages and file folder pages.
export async function resolveThreadPage(url, api = chrome) {
  if(/^https:\/\/[^/?#]+\/f\/[\w-]+(?:\?page=[1-9]\d*)?$/.test(url))return inspectTemporary(url,scanFolder,api,true,true);
  if(!/^https:\/\/[^/?#]+\/threads\/[^/?#]+\/(?:page-[1-9]\d*\/?)?$/.test(url))throw Error('无效的帖子页地址');
  return inspectTemporary(url,scanPage,api,true,true);
}

async function inspectTemporary(url, reader, api, album, threadPage=false) {
  let tab, challengeSince=0;
  try {
    tab = await api.tabs.create({url,active:false});
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      const state = await api.tabs.get(tab.id);
      if (state.url && state.url !== 'about:blank') {
        const current = state.url && new URL(state.url);
        const expectedPath = new URL(url).pathname.replace(/\/$/,'');
        const expectedHost=new URL(url).hostname.replace(/^www\./,'');
        if (!current || current.protocol !== 'https:' || current.origin !== new URL(url).origin || current.pathname.replace(/\/$/,'') !== expectedPath) throw Error('图床跳转到其他页面，已停止解析，请打开来源检查');
        if (CHALLENGE_TITLE.test((state.title || '').trim())) {
          // Some interstitials clear on their own after a few seconds; give them that chance.
          challengeSince ||= Date.now();
          if (Date.now() - challengeSince > CHALLENGE_GRACE) throw new ChallengeError(url);
          await delay(700);
          continue;
        }
        challengeSince = 0;
        try {
          const result = await api.scripting.executeScript({target:{tabId:tab.id},func:reader,args:[null,url],injectImmediately:true});
          const original = result[0]?.result;
          if (album ? original?.ready : typeof original==='string' && original) return original;
          if(threadPage && state.status==='complete')throw Error('未能读取页面内容，可能需要登录、验证或页面已删除；请打开待扫描页检查后继续');
        } catch(error) {
          if (state.status === 'complete') throw error;
          // A just-created or navigating document may not be injectable yet.
        }
      }
      await delay(700);
    }
    throw Error('未找到原图：可能需要登录、验证，或图片已删除。打开来源检查后重试');
  } finally {
    if (tab?.id !== undefined) await api.tabs.remove(tab.id).catch(()=>{});
  }
}

// Video download pages. When a page asks for a human check, its tab is brought to the front
// so the person can pass it there; the extension only waits. One check is shown at a time:
// other pages wait for it, then reopen, since a passed check usually covers the host for a while.
let humanCheck=null;
export const VIDEO_CHECK_GRACE=2500;
export async function resolveVideo(url, api = chrome, checkTimeout = 180000) {
  if (!/^https:\/\/[^/?#]+\/d\/[\w-]+\/?$/.test(url)) throw Error('暂不支持这个视频页');
  for (let attempt = 0; attempt < 3; attempt++) {
    if (humanCheck) await humanCheck;
    const result = await openVideo(url, api, checkTimeout);
    if (result !== 'wait') {
      if (!allowedVideo(result.url)) throw Error('视频地址格式不受支持，已跳过');
      return result;
    }
  }
  throw new ChallengeError(url);
}

async function openVideo(url, api, checkTimeout) {
  let tab, release, shown=false;
  try {
    tab = await api.tabs.create({url,active:false});
    let deadline = Date.now() + 25000, checkSince = 0;
    while (Date.now() < deadline) {
      const state = await api.tabs.get(tab.id);
      if (state.url && state.url !== 'about:blank') {
        const current = new URL(state.url), expected = new URL(url);
        if (current.protocol !== 'https:' || current.origin !== expected.origin || current.pathname.replace(/\/$/,'') !== expected.pathname.replace(/\/$/,'')) throw Error('视频页跳转到其他页面，已停止解析，请打开来源检查');
        let page = null;
        const interstitial = CHALLENGE_TITLE.test((state.title || '').trim());
        if (!interstitial) {
          try {
            page = (await api.scripting.executeScript({target:{tabId:tab.id},func:readVideoPage,args:[null,url],injectImmediately:true}))[0]?.result;
          } catch (error) { if (state.status === 'complete' && !shown) throw error; }
        }
        if (page?.state === 'ready') return {url:page.url,name:page.name,thumb:page.thumb};
        if (!page && !interstitial && state.status === 'complete' && !shown) throw Error('不是可识别的视频下载页，已跳过');
        if ((interstitial || page?.state === 'check') && state.status === 'complete' && !shown) {
          checkSince ||= Date.now();
          if (Date.now() - checkSince > VIDEO_CHECK_GRACE) {
            if (humanCheck) return 'wait';
            humanCheck = new Promise(resolve => { release = resolve; });
            await api.tabs.update(tab.id, {active:true});
            if (state.windowId !== undefined) await api.windows?.update(state.windowId, {focused:true}).catch(()=>{});
            shown = true;
            deadline = Date.now() + checkTimeout;
          }
        }
      }
      await delay(700);
    }
    if (shown) throw new ChallengeError(url);
    throw Error('视频页没有给出下载地址，请打开来源检查');
  } finally {
    if (release) { humanCheck = null; release(); }
    if (tab?.id !== undefined) await api.tabs.remove(tab.id).catch(()=>{});
  }
}

export async function waitForDownload(id, api = chrome, timeout = 120000) {
  const deadline = Date.now()+timeout;
  while (Date.now()<deadline) {
    const [entry] = await api.downloads.search({id});
    if (!entry) throw Error('下载记录丢失');
    if (entry.state === 'complete') return true;
    if (entry.state === 'interrupted') throw Error(`下载中断：${entry.error || '未知原因'}`);
    await delay(500);
  }
  await api.downloads.cancel(id).catch(()=>{});
  throw Error('下载超时，已取消，可重试');
}
