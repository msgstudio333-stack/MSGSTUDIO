import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../site/tasty-goods.js',import.meta.url),'utf8');
function page({dialogSupported=true}={}){
  let document;
  function node(){return {events:{},attrs:{},children:[],dataset:{},classList:{values:new Set(),add(n){this.values.add(n);},remove(n){this.values.delete(n);}},addEventListener(n,fn){this.events[n]=fn;},setAttribute(n,v){this.attrs[n]=v;},focus(){document.activeElement=this;},replaceChildren(...children){this.children=children;},cloneNode(){return {clonedFrom:this};}};}
  const filters=['all','paper','lifestyle','graphic'].map(value=>Object.assign(node(),{dataset:{goodsFilter:value}}));
  const cards=['paper','lifestyle','graphic'].map(value=>Object.assign(node(),{dataset:{goodsKind:value},hidden:false}));
  const products=['Tasty Notes','Everyday Tote','Sense Sticker Set'].map(label=>{
    const summary=node(),img=node(),heading={textContent:label},story=node();
    return {summary,img,heading,story,querySelector(selector){return {summary,img,h3:heading,'.goods-product-story':story}[selector];}};
  });
  const preview=node(),close=node(),title=node(),image=node(),story=node(),status=node(),controls={hidden:true};
  preview.querySelector=selector=>({'.goods-preview-close':close,'#goods-preview-title':title,'[data-goods-preview-image]':image,'[data-goods-preview-story]':story}[selector]);
  if(dialogSupported)preview.showModal=()=>{preview.open=true;};
  preview.close=()=>{preview.open=false;preview.events.close();};
  document={body:node(),documentElement:node(),createElement:()=>node(),querySelectorAll(selector){return {'[data-year]':[],'[data-goods-kind]':cards,'[data-goods-filter]':filters,'[data-goods-product]':products}[selector]??[];},querySelector(selector){return {'[data-goods-status]':status,'.goods-filters':controls,'#goods-preview':preview}[selector];}};
  vm.runInNewContext(source,{document,window:{},matchMedia:()=>({matches:true}),Date});
  return {document,filters,cards,products,preview,close,title,image,story,status,controls};
}
test('Goods filters select each concept and restore the complete collection',()=>{
  const p=page();assert.equal(p.controls.hidden,false);
  for(let i=1;i<4;i++){p.filters[i].events.click();assert.deepEqual(p.cards.map(card=>card.hidden),p.cards.map((_,n)=>n!==i-1));assert.match(p.status.textContent,/1개/);assert.equal(p.filters.filter(item=>item.attrs['aria-pressed']==='true').length,1);}
  p.filters[0].events.click();assert.ok(p.cards.every(card=>!card.hidden));assert.match(p.status.textContent,/3개/);
});
test('Goods preview switches content safely and restores focus without changing source details',()=>{
  const p=page();
  for(const product of p.products){
    let prevented=false;product.summary.events.click({preventDefault(){prevented=true;}});
    assert.ok(prevented);assert.ok(p.preview.open);assert.equal(p.title.textContent,product.heading.textContent);
    assert.equal(p.image.children[0].clonedFrom,product.img);assert.equal(p.story.children[1].clonedFrom,product.story);
    assert.equal(p.document.activeElement,p.close);assert.ok(p.document.body.classList.values.has('goods-preview-open'));
    p.close.events.click();assert.equal(p.preview.open,false);assert.equal(p.document.activeElement,product.summary);assert.equal(p.story.children.length,0);assert.ok(!p.document.body.classList.values.has('goods-preview-open'));
  }
});
test('unsupported dialogs keep native disclosures available',()=>{
  const p=page({dialogSupported:false});assert.ok(p.products.every(product=>!product.summary.events.click));assert.equal(p.controls.hidden,false);
});
