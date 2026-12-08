import { normalizeEmbedURL } from './media-utils.js';
const videos=new Set(),visible=new WeakSet(),manualPause=new WeakSet(),policyPause=new WeakSet(),frames=new Map();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function pause(video){if(!video.paused){policyPause.add(video);video.pause();}}
function sync(video){
  if(!video.isConnected||document.hidden||!visible.has(video)){pause(video);return;}
  if(!video.src&&video.dataset.src){video.src=video.dataset.src;video.load();}
  if(video.dataset.autoplay==='true'&&!reduced.matches&&!manualPause.has(video))video.play().catch(()=>{});
}
const observer=new IntersectionObserver(entries=>{for(const {target,isIntersecting} of entries){if(isIntersecting)visible.add(target);else visible.delete(target);sync(target);}},{rootMargin:'100px 0px',threshold:.01});
function scan(){
  for(const video of videos)if(!video.isConnected){pause(video);observer.unobserve(video);videos.delete(video);}
  for(const video of document.querySelectorAll('video[data-cms-video]'))if(!videos.has(video)){
    videos.add(video);video.addEventListener('pause',()=>{if(policyPause.has(video))policyPause.delete(video);else if(!video.ended)manualPause.add(video);});
    video.addEventListener('play',()=>manualPause.delete(video));observer.observe(video);
  }
  for(const [frame] of frames)if(!frame.isConnected)frames.delete(frame);
}
function unloadEmbeds(container){for(const [frame,button] of frames)if(container.contains(frame)){frame.replaceWith(button);frames.delete(frame);}}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-embed-load]');if(!button||button.closest('.canvas-block'))return;
  const embed=normalizeEmbedURL(button.dataset.embedSrc);if(!embed)return;
  const frame=document.createElement('iframe');frame.src=embed.src;frame.title=button.dataset.embedTitle||`${embed.provider} 콘텐츠`;
  frame.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';frame.allowFullscreen=true;frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation allow-popups allow-forms');
  button.replaceWith(frame);frames.set(frame,button);
});
document.addEventListener('close',event=>{unloadEmbeds(event.target);for(const video of videos)if(event.target.contains(video))pause(video);},true);
document.addEventListener('visibilitychange',()=>{for(const video of videos)sync(video);});
window.addEventListener('pagehide',()=>{for(const video of videos)pause(video);unloadEmbeds(document.body);});
reduced.addEventListener('change',()=>{for(const video of videos){if(reduced.matches)pause(video);else sync(video);}});
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});scan();
