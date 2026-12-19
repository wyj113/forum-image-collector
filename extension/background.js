import {resolveHost,resolveAlbum,resolveThreadPage,resolveVideo} from './workflow.js';
import {requireAccess} from './permissions.js';

chrome.action.onClicked.addListener(tab=>{
  chrome.tabs.create({url:chrome.runtime.getURL(`panel.html?tab=${tab.id}`)});
});

// Resolve in the worker so temporary tabs are cleaned up even if the panel closes.
let running = 0;
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('panel.html'))) return;
  if (!['resolve','album','threadPage','video'].includes(message.type)) return;
  if (running >= 4) { respond({error:'已有 4 个后台读取任务，请稍后重试'}); return; }
  running++;
  const task=requireAccess(message.url).then(()=>message.type==='threadPage' ? resolveThreadPage(message.url) : message.type==='album' ? resolveAlbum(message.url) : message.type==='video' ? resolveVideo(message.url) : resolveHost(message.url));
  task.then(value=>{running--;respond(message.type==='threadPage' ? {page:value} : message.type==='album' ? {album:value} : message.type==='video' ? {url:value.url,name:value.name,thumb:value.thumb} : {url:value});},error=>{running--;respond(error.challenge ? {error:error.message,challenge:error.challenge} : {error:error.message});});
  return true;
});
