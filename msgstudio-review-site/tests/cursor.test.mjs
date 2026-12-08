import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
const source=await readFile(new URL('../.generated/public/cursor.js',import.meta.url),'utf8');

function fixture({fine=true,reduced=false,css=true,supported=true}={}){
  function bus(){const listeners=new Map();return {addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},emit(type,event={}){for(const fn of listeners.get(type)??[])fn(event);}};}
  function node(tag='div',kind='normal'){
    const classes=new Set();const result={...bus(),tagName:tag.toUpperCase(),kind,hidden:false,style:{},children:[],parentElement:null,
      setAttribute(name,value){this[name]=value;},closest(selector){if(selector.includes('input'))return this.kind==='native'?this:null;return this.kind==='link'?this:null;},
      appendChild(child){if(child.parentElement)child.parentElement.children=child.parentElement.children.filter(item=>item!==child);this.children.push(child);child.parentElement=this;},getAnimations(){return this.animations??[];},
      classList:{add(...names){names.forEach(name=>classes.add(name));},remove(...names){names.forEach(name=>classes.delete(name));},toggle(name,on){if(on)classes.add(name);else classes.delete(name);},contains(name){return classes.has(name);}}};
    Object.defineProperty(result,'className',{get:()=>[...classes].join(' '),set:value=>{classes.clear();value.split(' ').forEach(name=>classes.add(name));}});return result;
  }
  const body=node('body'),root=node('html'),normal=node(),link=node('a','link'),native=node('input','native');
  const fineMedia={...bus(),matches:fine},reducedMedia={...bus(),matches:reduced};
  const doc={...bus(),body,documentElement:root,hidden:false,modals:[],point:normal,createElement:node,querySelectorAll(){return this.modals;},elementFromPoint(){return this.point;}};
  const win={...bus(),PointerEvent:supported?function(){}:null,CSS:{supports:()=>supported}};
  const frames=new Map();let frameId=0,styleReads=0,observer;
  runInNewContext(source,{document:doc,window:win,matchMedia:q=>q.includes('hover')?fineMedia:reducedMedia,getComputedStyle:()=>{styleReads++;return {getPropertyValue:()=>css?'1':''};},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id),MutationObserver:class{constructor(fn){observer=fn;}observe(){}},queueMicrotask,Promise});
  const cursor=body.children.find(item=>item.className==='msg-cursor');
  return {doc,win,root,body,cursor,normal,link,native,fineMedia,reducedMedia,frames,node,get styleReads(){return styleReads;},move(target=normal,x=100,y=100,type='mouse'){doc.emit('pointermove',{target,clientX:x,clientY:y,pointerType:type});},flush(){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());},mutation(target){observer([{target}]);}};
}

test('coalesces pointer events into one frame, keeps the latest position and idles',()=>{
  const f=fixture();assert.equal(f.frames.size,0);assert.ok(f.cursor.hidden);
  for(let i=0;i<100;i++)f.move(f.link,i,i+10);
  assert.equal(f.frames.size,1);f.flush();
  assert.equal(f.cursor.style.transform,'translate3d(91px,101px,0)');
  assert.ok(f.cursor.classList.contains('is-link'));assert.ok(f.root.classList.contains('msg-cursor-active'));
  assert.equal(f.frames.size,0,'no perpetual animation loop');assert.equal(f.styleReads,1,'no computed-style reads in the pointer loop');
  assert.equal(f.body.children.length,1,'only one cursor node');
});
test('native controls, keyboard and pointer exit restore the native cursor',()=>{
  const f=fixture();f.move();f.flush();assert.equal(f.cursor.hidden,false);
  f.move(f.native);f.flush();assert.ok(f.cursor.hidden);assert.equal(f.root.classList.contains('msg-cursor-active'),false);
  f.move(f.link);f.flush();f.doc.emit('keydown');assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
  f.doc.emit('pointerover',{pointerType:'mouse',target:f.link,clientX:100,clientY:100});f.flush();assert.ok(f.cursor.hidden,'layout changes after keyboard navigation must not reactivate the custom cursor');
  f.move();f.doc.emit('pointerout',{relatedTarget:null});assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
});
test('touch, coarse pointers, reduced motion, missing CSS and unsupported blending keep native cursor',()=>{
  for(const options of [{fine:false},{reduced:true},{css:false},{supported:false}]){
    const f=fixture(options);f.move();f.flush();assert.equal(f.root.classList.contains('msg-cursor-active'),false);assert.equal(f.frames.size,0);
  }
  const f=fixture();f.move();f.flush();f.move(f.normal,5,5,'touch');assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
  f.move();f.flush();f.reducedMedia.matches=true;f.reducedMedia.emit('change');assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
});
test('window blur and hidden tab cancel pending frames until real pointer input returns',()=>{
  const f=fixture();f.move();assert.equal(f.frames.size,1);f.win.emit('blur');assert.equal(f.frames.size,0);assert.ok(f.cursor.hidden);
  f.move();f.flush();f.doc.hidden=true;f.doc.emit('visibilitychange');assert.ok(f.cursor.hidden);f.move();assert.equal(f.frames.size,0);
  f.doc.hidden=false;f.doc.emit('visibilitychange');assert.equal(f.frames.size,0);f.move();f.flush();assert.equal(f.cursor.hidden,false);
});
test('moves the same cursor into and out of the active modal and hit-tests the new layer',()=>{
  const f=fixture();f.move(f.link);f.flush();const modal=f.node('dialog');f.doc.modals=[modal];f.doc.point=f.normal;f.mutation(modal);f.flush();
  assert.equal(f.cursor.parentElement,modal);assert.equal(f.cursor.classList.contains('is-link'),false);
  assert.equal(f.body.children.length,0);assert.equal(modal.children.length,1);
  f.doc.modals=[];f.doc.emit('close');f.flush();assert.equal(f.cursor.parentElement,f.body);assert.equal(modal.children.length,0);
});
test('native cursor remains available while a modal slides, without polling frames',async()=>{
  const f=fixture();f.move();f.flush();const modal=f.node('dialog');let finish;
  const animation={playState:'running',finished:new Promise(resolve=>{finish=resolve;})};modal.animations=[animation];f.doc.modals=[modal];f.mutation(modal);
  assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
  f.move();f.flush();assert.ok(f.cursor.hidden);assert.equal(f.frames.size,0);
  animation.playState='finished';finish();await new Promise(resolve=>setImmediate(resolve));f.flush();
  assert.equal(f.cursor.hidden,false);assert.equal(f.cursor.parentElement,modal);assert.equal(f.frames.size,0);
});
