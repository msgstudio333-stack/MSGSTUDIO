const updates=new EventSource('/__dev/events');
let started;
function reload(){
  if(document.querySelector('.save-state.dirty')){
    console.info('파일이 변경되었습니다. 관리자 편집 내용을 저장한 뒤 새로고침해 주세요.');
    return;
  }
  location.reload();
}
updates.addEventListener('ready',event=>{
  const next=JSON.parse(event.data).started;
  if(started&&started!==next)reload();
  started=next;
});
updates.addEventListener('change',event=>{
  const {paths}=JSON.parse(event.data);
  if(!paths.every(path=>path.endsWith('.css'))){reload();return;}
  for(const link of document.querySelectorAll('link[rel="stylesheet"]')){
    const url=new URL(link.href);
    if(url.origin!==location.origin||!paths.includes(url.pathname))continue;
    const replacement=link.cloneNode();
    url.searchParams.set('_dev',Date.now());
    replacement.href=url.href;
    replacement.onload=()=>link.remove();
    replacement.onerror=()=>replacement.remove();
    link.after(replacement);
  }
});
