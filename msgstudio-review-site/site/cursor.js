(() => {
  'use strict';
  if(!window.PointerEvent||!window.CSS?.supports('mix-blend-mode','difference'))return;
  const root=document.documentElement;
  const fine=matchMedia('(hover: hover) and (pointer: fine)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cursor=document.createElement('div');
  cursor.className='msg-cursor';cursor.setAttribute('aria-hidden','true');cursor.hidden=true;
  document.body.appendChild(cursor);
  const nativeSelector='input,textarea,select,option,[contenteditable]:not([contenteditable="false"]),[role="textbox"],iframe,video[controls],audio[controls],[disabled],[aria-disabled="true"],[data-native-cursor]';
  const linkSelector='a[href],button,summary,[role="button"],label[for]';
  let x=0,y=0,target=null,known=false,pending=0,hitTest=false,layerReady=true,layerVersion=0,keyboard=false;
  let enabled=false;
  function policy(){enabled=fine.matches&&!reduced.matches&&getComputedStyle(root).getPropertyValue('--msg-cursor-ready').trim()==='1';}
  policy();
  const allowed=()=>enabled&&!document.hidden;
  function hide(forget=false){
    if(pending)cancelAnimationFrame(pending);pending=0;
    cursor.hidden=true;root.classList.remove('msg-cursor-active');
    if(forget){known=false;target=null;}
  }
  function frame(){
    pending=0;
    if(!known||!layerReady||!allowed()){hide();return;}
    if(hitTest){target=document.elementFromPoint(x,y);hitTest=false;}
    if(!target?.closest||target.closest(nativeSelector)){hide();return;}
    cursor.style.transform=`translate3d(${x-8}px,${y-8}px,0)`;
    cursor.classList.toggle('is-link',!!target.closest(linkSelector));
    cursor.hidden=false;root.classList.add('msg-cursor-active');
  }
  function request(){if(known&&!pending)pending=requestAnimationFrame(frame);}
  function track(event){
    if(event.pointerType!=='mouse'||!allowed()){hide(true);return;}
    x=event.clientX;y=event.clientY;target=event.target;known=true;hitTest=false;
    request();
  }
  function modalLayer(){
    try{return [...document.querySelectorAll('dialog:modal')].at(-1)??document.body;}
    catch{return [...document.querySelectorAll('dialog[open]')].at(-1)??document.body;}
  }
  function syncLayer(){
    const layer=modalLayer(),version=++layerVersion;
    if(cursor.parentElement!==layer){hide();layer.appendChild(cursor);}
    const animations=layer===document.body?[]:layer.getAnimations().filter(animation=>animation.playState==='running'||animation.playState==='pending');
    // A transformed dialog changes the fixed-position containing block during
    // its slide. Use the native cursor until the panel has reached its position.
    layerReady=animations.length===0;
    if(!layerReady){
      hide();Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{if(version===layerVersion)syncLayer();});
    }else{hitTest=true;request();}
  }
  const passive={passive:true};
  document.addEventListener('pointermove',event=>{keyboard=false;track(event);},passive);
  document.addEventListener('pointerover',event=>{if(!keyboard)track(event);},passive);
  document.addEventListener('pointerout',event=>{if(!event.relatedTarget)hide(true);},passive);
  document.addEventListener('pointerdown',event=>{if(event.pointerType!=='mouse')hide(true);},passive);
  document.addEventListener('keydown',()=>{keyboard=true;hide(true);queueMicrotask(syncLayer);});
  document.addEventListener('click',()=>queueMicrotask(syncLayer),{capture:true,passive:true});
  document.addEventListener('scroll',()=>{hitTest=true;request();},{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide(true);});
  window.addEventListener('blur',()=>hide(true));
  window.addEventListener('resize',()=>hide(true),passive);
  window.addEventListener('pagehide',()=>hide(true));
  fine.addEventListener('change',()=>{policy();hide(true);syncLayer();});
  reduced.addEventListener('change',()=>{policy();hide(true);syncLayer();});
  document.addEventListener('close',syncLayer,true);
  const observer=new MutationObserver(records=>{if(records.some(record=>record.target.tagName==='DIALOG'))syncLayer();});
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  syncLayer();
})();
