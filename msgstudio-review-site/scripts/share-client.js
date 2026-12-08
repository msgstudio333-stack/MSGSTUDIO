const form=document.querySelector('#connect-form');
let requesting=false;
async function call(path,body){
  const response=await fetch('/__dev/share/'+path,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.error);return data;
}
function show(state){
  form.hidden=state.connected;
  document.querySelector('#connected-actions').hidden=!state.connected;
  document.querySelector('#phase').textContent=state.phase;
  document.querySelector('#error').textContent=state.error??'';
  document.querySelector('#last').textContent=state.lastSyncedAt?'마지막 확인: '+new Date(state.lastSyncedAt).toLocaleString('ko-KR'):'';
  document.querySelector('#target').textContent='연결 대상: '+state.origin;
  document.querySelector('#shared').href=state.origin+'/about/';
  document.querySelector('#retry').disabled=state.busy;
}
form.addEventListener('submit',async event=>{
  event.preventDefault();requesting=true;document.querySelector('#connect').disabled=true;
  try{show(await call('connect',Object.fromEntries(new FormData(form))));form.elements.password.value='';}
  catch(error){document.querySelector('#error').textContent=error.message;}
  finally{requesting=false;document.querySelector('#connect').disabled=false;}
});
for(const action of ['retry','disconnect'])document.querySelector('#'+action).addEventListener('click',async()=>{
  try{show(await call(action,{}));}catch(error){document.querySelector('#error').textContent=error.message;}
});
async function refresh(){try{if(!requesting)show(await call('status'));}catch{}setTimeout(refresh,1500);}
refresh();
