import { createHash, randomUUID } from 'node:crypto';
import { cloudStore } from './store.mjs';

const SITE_CONTENT_KEY='site-content';
const SITE_CONTENT_LIMIT=512*1024;
const siteDigest=value=>createHash('sha256').update(value).digest('hex');
const siteError=(status,message)=>Object.assign(new Error(message),{status});

export function createSiteContent(assets){
  const allowed=Object.keys(assets).filter(path=>!path.startsWith('/admin/')&&/\.(html|css)$/.test(path)).sort();
  const baseRevision=siteDigest(JSON.stringify(Object.entries(assets).sort(([a],[b])=>a.localeCompare(b))));
  const cache=new WeakMap();
  async function pointer(store){
    const row=await store.one('SELECT data,version FROM settings WHERE key=?',SITE_CONTENT_KEY);
    return row?{...JSON.parse(row.data),version:row.version}:{version:0};
  }
  function active(meta){return meta.baseRevision===baseRevision&&/^site-content\/[a-f0-9-]+\.json$/.test(meta.key??'');}
  async function bundle(env,meta){
    const cached=cache.get(env.DB);
    if(cached?.key===meta.key)return cached.files;
    const object=await env.BUCKET.get(meta.key);
    if(!object)throw siteError(503,'공유 화면 파일을 불러오지 못했습니다.');
    const files=JSON.parse(Buffer.from(await object.arrayBuffer()).toString());
    cache.set(env.DB,{key:meta.key,files});return files;
  }
  async function asset(env,path){
    if(!allowed.includes(path)||!env.DB||!env.BUCKET)return [...assets[path],'base:'+baseRevision];
    let meta;
    try{meta=await pointer(cloudStore(env.DB));}
    catch(error){if(/no such table/.test(error.message))return [...assets[path],'base:'+baseRevision];throw error;}
    if(!active(meta))return [...assets[path],'base:'+baseRevision];
    return [...((await bundle(env,meta))[path]??assets[path]),version(meta).revision];
  }
  function version(meta){return active(meta)?{revision:meta.revision,previousRevision:meta.previousRevision,changedPaths:meta.changedPaths,publishedAt:meta.publishedAt}:{revision:'base:'+baseRevision,previousRevision:null,changedPaths:[],publishedAt:null};}
  async function status(store,admin=false){
    const meta=await pointer(store);
    return {...version(meta),...(admin?{baseRevision,version:meta.version,allowedPaths:allowed,maxBytes:SITE_CONTENT_LIMIT}:{})};
  }
  async function publish(store,env,input){
    if(input?.baseRevision!==baseRevision)throw siteError(409,'공유 사이트 코드가 갱신되었습니다. 다시 동기화해 주세요.');
    if(!Number.isInteger(input.version)||input.version<0||!Array.isArray(input.files)||input.files.length!==allowed.length)throw siteError(422,'화면 파일 구성을 확인해 주세요.');
    let size=0;const files={};
    for(const file of input.files){
      if(!file||!allowed.includes(file.path)||files[file.path]||typeof file.content!=='string')throw siteError(422,'공개 HTML·CSS 파일만 동기화할 수 있습니다.');
      size+=Buffer.byteLength(file.content);
      if(size>SITE_CONTENT_LIMIT||Buffer.byteLength(file.content)>256*1024)throw siteError(413,'화면 파일 용량이 동기화 한도를 초과했습니다.');
      if(file.path.endsWith('.html')&&(!/<html\b/i.test(file.content)||!/<body\b/i.test(file.content)||!/<\/body>/i.test(file.content)||file.content.includes('/__dev/')))throw siteError(422,'개발용 코드가 없는 완성된 HTML을 전송해 주세요.');
      files[file.path]=[assets[file.path][0],Buffer.from(file.content).toString('base64')];
    }
    const contentDigest=siteDigest(JSON.stringify(allowed.map(path=>[path,files[path]])));
    let meta=await pointer(store);
    if(active(meta)&&meta.contentDigest===contentDigest)return {...await status(store,true),unchanged:true};
    if(input.version!==meta.version)throw siteError(409,'다른 동기화가 먼저 반영되었습니다. 상태를 갱신해 주세요.');
    if(!meta.version){await store.run('INSERT INTO settings(key,data,version) VALUES(?,?,0) ON CONFLICT(key) DO NOTHING',SITE_CONTENT_KEY,'{}');meta=await pointer(store);}
    const old=active(meta)?await bundle(env,meta):assets;
    const changedPaths=allowed.filter(path=>old[path]?.[1]!==files[path][1]);
    if(!changedPaths.length)return {...await status(store,true),unchanged:true};
    const key=`site-content/${randomUUID()}.json`,revision=randomUUID();
    await env.BUCKET.put(key,JSON.stringify(files),{httpMetadata:{contentType:'application/json'}});
    const next={key,revision,baseRevision,contentDigest,previousRevision:version(meta).revision,changedPaths,publishedAt:Date.now(),previousKey:meta.key??null};
    try{
      const result=await store.run('UPDATE settings SET data=?,version=version+1 WHERE key=? AND version=?',JSON.stringify(next),SITE_CONTENT_KEY,input.version);
      if(!result.meta.changes)throw siteError(409,'다른 동기화가 먼저 반영되었습니다. 상태를 갱신해 주세요.');
    }catch(error){await env.BUCKET.delete(key);throw error;}
    cache.delete(env.DB);
    if(/^site-content\/[a-f0-9-]+\.json$/.test(meta.previousKey??'')){
      try{await env.BUCKET.delete(meta.previousKey);}catch{} // Keep current and previous snapshots.
    }
    return status(store,true);
  }
  function hostedPaths(data){
    // GitHub Pages serves flat documents. Hosted pages also use nested routes.
    return Buffer.from(data,'base64').toString()
      .replace(/(src|href)="msgstudio-review-site\/studio\/shared\//g, '$1="/shared/')
      .replace(/(src|href)="(assets\/[^"]+|[\w.-]+\.(?:css|js))"/g,
        (tag,attr,file)=>file==='wheel-scroll.js'||!assets['/'+file]?tag:attr+'="/'+file+'"');
  }
  async function html(data,revision='base:'+baseRevision,menuVersion){
    const value=hostedPaths(data);
    if(!/<\/body>/i.test(value)||!assets['/site-sync.js'])return value;
    const wheel = assets['/wheel-scroll.js'] ? '<script defer src="/wheel-scroll.js"></script>' : '';
    // Nested hosted routes need the absolute script injected below.
    return value.replace('<script defer src="wheel-scroll.js"></script>', '').replace(/<\/body>/i,`${wheel}<script defer src="/site-sync.js" data-site-revision="${revision}"${menuVersion===undefined?'':' data-menu-version="'+menuVersion+'"'}></script></body>`);
  }
  return {asset,html,hostedPaths,status,publish};
}
