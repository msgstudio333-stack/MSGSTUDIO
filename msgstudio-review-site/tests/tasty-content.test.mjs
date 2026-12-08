import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../site/tasty-content.js',import.meta.url),'utf8');
function page(hash='') {
  const classes=()=>({values:new Set(),add(name){this.values.add(name);},remove(name){this.values.delete(name);},toggle(name,on){if(on)this.add(name);else this.remove(name);}});
  const filters=['all','education','youtube','instatoon'].map(value=>({dataset:{contentFilter:value},events:{},attrs:{},addEventListener(name,fn){this.events[name]=fn;},setAttribute(name,value){this.attrs[name]=value;}}));
  const cards=['education','youtube','instatoon'].map(value=>({dataset:{contentKind:value},hidden:false}));
  const series=['blackfrog','hbdb','pathrater','thanksssketch'].map(id=>({id,open:false,scrollIntoView(){this.scrolled=true;}}));
  const grid={classList:classes()},status={},controls={hidden:true},year={},events={},location={hash};
  const document={documentElement:{classList:classes()},querySelectorAll(selector){return {'[data-year]':[year],'[data-content-filter]':filters,'[data-content-kind]':cards,'.content-series-item':series}[selector]??[];},querySelector(selector){return {'.content-format-grid':grid,'[data-content-status]':status,'.content-filters':controls}[selector];}};
  vm.runInNewContext(source,{document,location,window:{addEventListener(name,fn){events[name]=fn;}},matchMedia:()=>({matches:true}),requestAnimationFrame:fn=>fn(),Date});
  return {filters,cards,series,grid,status,controls,year,location,events};
}
test('content filters select each format, restore all and announce results',()=>{
  const p=page();assert.equal(p.controls.hidden,false);
  for(let index=1;index<p.filters.length;index++){
    p.filters[index].events.click();assert.deepEqual(p.cards.map(card=>card.hidden),p.cards.map((_,i)=>i!==index-1));
    assert.equal(p.filters.filter(button=>button.attrs['aria-pressed']==='true').length,1);
    assert.match(p.status.textContent,/1개 형식/);assert.ok(p.grid.classList.values.has('is-filtered'));
  }
  p.filters[0].events.click();assert.ok(p.cards.every(card=>!card.hidden));assert.match(p.status.textContent,/3개 형식/);
  assert.ok(!p.grid.classList.values.has('is-filtered'));
});
test('direct series links reveal the chosen item on first load and hash navigation',()=>{
  const p=page('#hbdb');assert.equal(p.series[1].open,true);assert.equal(p.series[1].scrolled,true);
  p.location.hash='#thanksssketch';p.events.hashchange();assert.deepEqual(p.series.map(item=>item.open),[false,false,false,true]);
  p.location.hash='#missing';p.events.hashchange();assert.equal(p.series[3].open,true);
});
