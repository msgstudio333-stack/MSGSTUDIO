import { readFile, lstat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const liveScript='<script type="module" src="/__dev/live.js"></script>';

// The caller supplies the existing public-file allowlist, never a directory to serve.
export async function liveAssets(files){
  const assets={},dirty=new Set(files.keys()),clients=new Set(),watchers=[],listeners=new Set();
  const changes=new Set(),stamps=new Map(),started=String(Date.now());
  let timer,refreshing,polling,pollBusy=false;
  const stamp=stat=>`${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  const client=await readFile(new URL('./live-client.js',import.meta.url));
  async function refresh(){
    if(refreshing)await refreshing;
    const paths=[...dirty];
    if(!paths.length)return;
    paths.forEach(path=>dirty.delete(path));
    refreshing=(async()=>{
      const loaded=await Promise.all(paths.map(async path=>{
        const file=files.get(path);
        const stat=await lstat(file);
        if(!stat.isFile())throw Error(`일반 공개 파일만 미리보기합니다: ${path}`);
        let data=await readFile(file);
        if(extname(file)==='.html')data=Buffer.from(data.toString().replace(/<\/body>/i,liveScript+'</body>'));
        return [path,[types[extname(file)]??'application/octet-stream',data.toString('base64')],stamp(stat)];
      }));
      for(const [path,value,signature] of loaded){
        if(assets[path]&&assets[path][1]!==value[1])changes.add(path);
        assets[path]=value;
        stamps.set(path,signature);
      }
    })();
    try{await refreshing;}catch(error){paths.forEach(path=>dirty.add(path));throw error;}
    finally{refreshing=undefined;}
  }
  function changed(paths){
    for(const path of paths)dirty.add(path);
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      try{
        await refresh();
        if(!changes.size)return;
        const paths=[...changes];
        const event=`event: change\ndata: ${JSON.stringify({paths})}\n\n`;
        changes.clear();
        for(const response of clients)response.write(event);
        for(const listener of listeners)listener(paths);
      }catch(error){console.error('파일을 저장한 뒤 다시 확인해 주세요:',error.message);}
    },100);
  }
  const directories=new Map();
  for(const [path,file] of files){
    const dir=dirname(file);
    if(!directories.has(dir))directories.set(dir,new Map());
    directories.get(dir).set(resolve(file),path);
  }
  function close(){
    clearTimeout(timer);
    clearInterval(polling);
    watchers.forEach(watcher=>watcher.close());
    for(const response of clients)response.end();
    clients.clear();
    listeners.clear();
  }
  try{
    await refresh();
    for(const [dir,paths] of directories){
      const watcher=watch(dir,(_event,name)=>{
        const path=name&&paths.get(resolve(dir,name.toString()));
        if(!name)changed(paths.values());
        else if(path)changed([path]);
      });
      watcher.on('error',error=>console.error('파일 변경 감시 오류:',error.message));
      watchers.push(watcher);
    }
    // Directory events can be coalesced or missed by editors/macOS; stat checks
    // provide a bounded fallback without rereading unchanged file contents.
    polling=setInterval(async()=>{
      if(pollBusy)return;
      pollBusy=true;
      try{
        const changedPaths=[];
        await Promise.all([...files].map(async([path,file])=>{
          try{if(stamp(await lstat(file))!==stamps.get(path))changedPaths.push(path);}catch{}
        }));
        if(changedPaths.length)changed(changedPaths);
      }finally{pollBusy=false;}
    },500);
    polling.unref();
  }catch(error){close();throw error;}
  assets['/robots.txt']=['text/plain; charset=utf-8',Buffer.from('User-agent: *\nDisallow: /\n').toString('base64')];
  function serve(request,response){
    const path=new URL(request.url,'http://127.0.0.1').pathname;
    if(!['/__dev/live.js','/__dev/events'].includes(path))return false;
    if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return true;}
    if(path==='/__dev/live.js'){
      response.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});
      response.end(request.method==='HEAD'?undefined:client);return true;
    }
    response.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});
    if(request.method==='HEAD'){response.end();return true;}
    clients.add(response);
    response.write(`event: ready\ndata: ${JSON.stringify({started})}\n\n`);
    const heartbeat=setInterval(()=>response.write(': keepalive\n\n'),15000);
    heartbeat.unref();
    response.on('close',()=>{clearInterval(heartbeat);clients.delete(response);});
    return true;
  }
  return {assets,refresh,serve,close,onChange(listener){listeners.add(listener);return ()=>listeners.delete(listener);}};
}
