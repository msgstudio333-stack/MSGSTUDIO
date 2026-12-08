import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../site/inquiry.js',import.meta.url),'utf8');

function fixture(){
  const listeners=new WeakMap();let focused,requests=[],fail=true;
  function node(properties={}){
    const events=new Map();const result={hidden:false,disabled:false,value:'',children:[],attributes:new Map(),style:{},
      addEventListener(type,fn){if(!events.has(type))events.set(type,[]);events.get(type).push(fn);},
      async emit(type,event={}){await Promise.all((events.get(type)??[]).map(fn=>fn(event)));},
      setAttribute(k,v){this.attributes.set(k,v);},removeAttribute(k){this.attributes.delete(k);},
      focus(){focused=this;},scrollIntoView(){},append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];},
      setCustomValidity(message){this.validationMessage=message;},checkValidity(){return !this.invalid&&!this.validationMessage;},reportValidity(){this.focus();return false;},...properties};
    listeners.set(result,events);return result;
  }
  const fields={services:node({type:'checkbox',name:'services',checked:false,value:'BX'}),project:node({name:'project',required:true,value:'프로젝트 테스트'}),brand:node({name:'brand',value:''}),brief:node({name:'brief',required:true,value:'우리 브랜드의 시각 정체성을 새롭게 구성하려고 합니다.'}),timing:node({name:'timing',type:'radio',value:'일정 협의'}),budget:node({name:'budget',type:'radio',value:'협의 필요'}),name:node({name:'name',required:true,value:'테스트 담당자'}),company:node({name:'company',value:''}),email:node({name:'email',required:true,value:'test@example.com'}),phone:node({name:'phone',value:''}),consent:node({name:'consent',type:'checkbox',required:true,checked:true,value:'on'}),website:node({name:'website',value:''})};
  const sets=[['services'],['project','brand','brief'],['timing','budget'],['name','company','email','phone'],['consent']];
  const steps=sets.map((keys,i)=>{const legend=node();return node({hidden:i!==0,legend,querySelector:selector=>selector==='legend'?legend:fields[keys[0]],querySelectorAll:()=>keys.map(key=>fields[key])});});
  const links=steps.map(()=>node()),previous=node(),next=node(),submit=node(),error=node(),success=node(),review=node(),count=node(),briefCount=node(),reference=node(),workspace=node(),bar=node({firstElementChild:node()}),window=node();
  const form=node({querySelector(selector){return {'[data-inquiry-prev]':previous,'[data-inquiry-next]':next,'[data-inquiry-submit]':submit,'#inquiry-error':error}[selector];},querySelectorAll(selector){return selector==='[data-inquiry-step]'?steps:[previous,next,submit];}});
  const document={querySelector(selector){return {'#inquiry-form':form,'.inquiry-progress':bar,'[data-inquiry-success]':success,'[data-inquiry-review]':review,'[data-step-count]':count,'.inquiry-workspace':workspace,'[data-brief-count]':briefCount,'[data-inquiry-reference]':reference}[selector];},querySelectorAll:()=>links,createElement:()=>node()};
  class FormData {
    get(key){if(key==='consent')return fields.consent.checked?'on':null;return fields[key]?.value??null;}
    getAll(){return fields.services.checked?['BX']:[];}
  }
  vm.runInNewContext(source,{document,window,FormData,crypto:{randomUUID},AbortSignal,fetch:async(path,options)=>{
    requests.push({path,options});if(fail)throw new TypeError('network error');
    return {ok:true,json:async()=>({reference:'MSG-TEST-RECEIPT'})};
  }});
  return {fields,steps,links,previous,next,submit,error,success,review,reference,form,window,requests,get focused(){return focused;},set fail(value){fail=value;},async send(){await form.emit('submit',{preventDefault(){}});}};
}

test('required service and field validation keep the visitor on the right step and Back preserves input',async()=>{
  const f=fixture();
  await f.next.emit('click');assert.equal(f.steps[0].hidden,false);assert.equal(f.error.hidden,false);
  f.fields.services.checked=true;await f.next.emit('click');assert.equal(f.steps[1].hidden,false);
  f.fields.project.invalid=true;await f.next.emit('click');assert.equal(f.steps[1].hidden,false);assert.equal(f.focused,f.fields.project);
  f.fields.project.invalid=false;await f.next.emit('click');assert.equal(f.steps[2].hidden,false);
  await f.previous.emit('click');assert.equal(f.steps[1].hidden,false);assert.equal(f.fields.project.value,'프로젝트 테스트');
  await f.form.emit('input',{target:f.fields.project});const event={preventDefault(){this.prevented=true;}};
  await f.window.emit('beforeunload',event);assert.equal(event.prevented,true);
});

test('failed submission keeps the complete form and reuses its submission ID before showing a real receipt',async()=>{
  const f=fixture();f.fields.services.checked=true;
  for(let i=0;i<4;i++)await f.next.emit('click');
  assert.equal(f.steps[4].hidden,false);assert.equal(f.review.children.length,10);
  assert.equal(f.requests.length,0,'nothing is sent before the final action');
  await f.send();assert.equal(f.requests.length,1);assert.equal(f.form.hidden,false);assert.equal(f.error.hidden,false);assert.equal(f.submit.disabled,false);
  f.fail=false;await f.send();assert.equal(f.requests.length,2);
  const first=JSON.parse(f.requests[0].options.body),retry=JSON.parse(f.requests[1].options.body);
  assert.equal(first.submissionId,retry.submissionId);assert.equal(retry.project,'프로젝트 테스트');
  assert.equal(f.requests[0].path,'/api/inquiries');assert.equal(f.requests[0].options.headers['X-MSGSTUDIO'],'studio');
  assert.equal(f.form.hidden,true);assert.equal(f.success.hidden,false);assert.equal(f.reference.textContent,'MSG-TEST-RECEIPT');
  const event={preventDefault(){this.prevented=true;}};await f.window.emit('beforeunload',event);assert.equal(event.prevented,undefined);
  await f.send();assert.equal(f.requests.length,2,'completed forms cannot be submitted twice');
});
