(() => {
  'use strict';
  const index=document.querySelector('[data-work-index]');if(!index)return;
  const preview=index.querySelector('[data-work-preview]'),caption=index.querySelector('.work-index-caption');
  const fine=matchMedia('(hover: hover) and (pointer: fine)'),desktop=matchMedia('(min-width: 1024px)');
  const cache=new Map();let pointerRow=null,focusRow=null,activeRow=null,version=0;
  function render(){
    const next=desktop.matches?(pointerRow||focusRow):null;if(next===activeRow)return;
    activeRow?.classList.remove('is-active');activeRow=next;const ticket=++version;preview.replaceChildren();
    preview.parentElement.classList.toggle('has-preview',!!next);if(!next)return;
    next.classList.add('is-active');caption.textContent=next.dataset.previewCaption||'COVER PREVIEW\n실제 작업 이미지 등록 예정';
    const src=next.querySelector('img').getAttribute('src');let image=cache.get(src);
    if(!image){image=new Image();image.alt='';image.decoding='async';image.src=src;cache.set(src,image);if(cache.size>6)cache.delete(cache.keys().next().value);}
    const show=()=>{if(ticket===version&&activeRow===next){image.className='is-active';preview.replaceChildren(image);}};
    if(image.complete&&image.naturalWidth)show();else image.decode().then(show).catch(()=>{});
  }
  index.addEventListener('pointerover',event=>{if(event.pointerType!=='mouse'||!fine.matches)return;const row=event.target.closest('.work-index-row');if(row&&row!==pointerRow){pointerRow=row;render();}});
  index.addEventListener('pointerout',event=>{if(pointerRow&&!pointerRow.contains(event.relatedTarget)){pointerRow=null;render();}});
  index.addEventListener('focusin',event=>{const row=event.target.closest('.work-index-row');if(row){pointerRow=null;focusRow=row;render();}});
  index.addEventListener('focusout',event=>{if(!event.target.closest('.work-index-row')?.contains(event.relatedTarget)){focusRow=null;render();}});
  function reset(){pointerRow=null;if(!index.contains(document.activeElement))focusRow=null;render();}
  document.addEventListener('msg:projects-updated',()=>{pointerRow=null;focusRow=null;activeRow?.classList.remove('is-active');activeRow=null;version++;preview.replaceChildren();preview.parentElement.classList.remove('has-preview');cache.clear();});
  window.addEventListener('hashchange',reset);window.addEventListener('blur',reset);window.addEventListener('resize',reset,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});fine.addEventListener('change',reset);desktop.addEventListener('change',reset);
})();
