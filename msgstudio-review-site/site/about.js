(() => {
  'use strict';
  document.querySelectorAll('[data-year]').forEach(node=>node.textContent=new Date().getFullYear());

  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const linearQuery=matchMedia('(max-width: 900px), (max-height: 600px)');
  const values=document.querySelector('[data-about-values]'),track=values.querySelector('.about-values-track'),cards=[...track.children];
  const status=values.querySelector('[data-value-status]'),previous=values.querySelector('[data-value-prev]'),next=values.querySelector('[data-value-next]');
  let distance=0,index=0,linear=true,valuesNear=false,frame=0;
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  function paint(){
    frame=0;
    const total=document.documentElement.scrollHeight-innerHeight;
    document.querySelector('.about-header').style.setProperty('--reading-progress',total>0?clamp(scrollY/total,0,1):0);
    if(linear||!valuesNear||document.hidden)return;
    const progress=distance?clamp(-values.getBoundingClientRect().top/distance,0,1):0;
    values.style.setProperty('--value-x',`${-progress*distance}px`);
    values.style.setProperty('--value-progress',progress);
    const position=progress*distance;
    const nearest=cards.reduce((best,card,i)=>Math.abs(card.offsetLeft-cards[0].offsetLeft-position)<Math.abs(cards[best].offsetLeft-cards[0].offsetLeft-position)?i:best,0);
    if(index!==nearest){index=nearest;status.textContent=`${String(index+1).padStart(2,'0')} / 04`;}
    previous.disabled=index===0;next.disabled=index===cards.length-1;
  }
  function request(){if(!frame)frame=requestAnimationFrame(paint);}
  function layout(){
    linear=reduced.matches||linearQuery.matches||!window.IntersectionObserver;
    values.classList.toggle('is-linear',linear);
    distance=linear?0:Math.max(0,track.scrollWidth-innerWidth);
    values.style.setProperty('--value-distance',`${distance}px`);
    if(linear){values.style.removeProperty('--value-x');values.style.removeProperty('--value-progress');}
    request();
  }
  function goTo(i,behavior=reduced.matches?'instant':'smooth'){
    i=clamp(i,0,cards.length-1);
    if(linear)return;
    const x=clamp(cards[i].offsetLeft-cards[0].offsetLeft,0,distance);
    window.scrollTo({top:scrollY+values.getBoundingClientRect().top+x,behavior});
  }
  previous.addEventListener('click',()=>goTo(index-1));next.addEventListener('click',()=>goTo(index+1));
  cards.forEach((card,i)=>card.addEventListener('focus',()=>goTo(i,'instant')));
  window.addEventListener('scroll',request,{passive:true});
  window.addEventListener('resize',layout,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&frame){cancelAnimationFrame(frame);frame=0;}else request();});
  reduced.addEventListener('change',layout);linearQuery.addEventListener('change',layout);
  if(window.ResizeObserver)new ResizeObserver(layout).observe(track);
  if(window.IntersectionObserver){
    new IntersectionObserver(entries=>{valuesNear=entries[0].isIntersecting;if(valuesNear)request();},{rootMargin:'100px'}).observe(values);
    const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}},{threshold:.08});
    document.querySelectorAll('[data-about-reveal]').forEach(node=>observer.observe(node));
    document.documentElement.classList.add('about-motion');
  }
  layout();
})();
