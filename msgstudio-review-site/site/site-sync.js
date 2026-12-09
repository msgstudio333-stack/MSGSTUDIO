(() => {
  if(location.protocol!=='https:')return;
  let revision=document.currentScript?.dataset.siteRevision,menuVersion=document.currentScript?.dataset.menuVersion,busy=false,timer;
  async function poll(){
    clearTimeout(timer);
    if(document.hidden||busy)return;
    busy=true;
    try{
      const response=await fetch('/api/site-version',{cache:'no-store',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw Error('화면 버전 확인 실패');
      const next=await response.json();
      if(menuVersion!==undefined&&next.menuVersion!==undefined&&menuVersion!==String(next.menuVersion)){location.reload();return;}
      if(next.menuVersion!==undefined)menuVersion=String(next.menuVersion);
      if(revision&&next.revision!==revision){
        if(next.previousRevision===revision&&next.changedPaths.length&&next.changedPaths.every(path=>path.endsWith('.css'))){
          const changes=[];
          for(const link of document.querySelectorAll('link[rel="stylesheet"]')){
            const url=new URL(link.href);
            if(url.origin!==location.origin||!next.changedPaths.includes(url.pathname))continue;
            changes.push(new Promise((resolve,reject)=>{
              const replacement=link.cloneNode();url.searchParams.set('_revision',next.revision);replacement.href=url.href;
              replacement.onload=()=>{link.remove();resolve();};
              replacement.onerror=()=>{replacement.remove();reject(Error('스타일 갱신 실패'));};
              link.after(replacement);
            }));
          }
          await Promise.all(changes);
        }else{location.reload();return;}
      }
      revision=next.revision;
    }catch{}finally{busy=false;if(!document.hidden)timer=setTimeout(poll,3000);}
  }
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden)poll();});
  timer=setTimeout(poll,3000);
})();
