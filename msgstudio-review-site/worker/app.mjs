import { randomBytes, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { cloudStore } from './store.mjs';
import { cloudSecurity, ADMIN_EMAIL, hash } from './security.mjs';
import { validateDocument, validateNewsPublication, validateMenus, ValidationError } from './model.mjs';
import { uploadMedia, serveMedia } from './media.mjs';
import { MEDIA_LIMITS } from '../studio/shared/media-utils.js';
import { createSiteContent } from './site-content.mjs';
import { inquiryStore } from './inquiries.mjs';
import { newsFeed, newsArticle } from './news.mjs';
import { publicNavigation, renderNavigation } from './navigation.mjs';
const error=(status,message)=>Object.assign(new Error(message),{status});
const cookie=(request,name)=>(request.headers.get('cookie')??'').match(new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]{64})(?:;|$)`))?.[1];
const cookieFlags='HttpOnly; Secure; SameSite=Strict;';
const mimeByExtension={png:'image/png',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp'};
// Only repository assets can run in the editor. Never forward client cookies,
// query strings, bodies, redirects or upstream response headers to either side.
const editorBase='https://msgstudio333-stack.github.io/MSGSTUDIO/';
const editorFiles=new Set(['admin/app.js','admin/auth-view.js','admin/portfolio-editor.js',
  'admin/news-editor.js','admin/news-editor.css','admin/inquiries.js','admin/studio.css',
  'shared/content.css','shared/media.js','shared/media-utils.js','shared/news.js','shared/render.js','news.css']);
async function editorAsset(path,headers,method,assets,embedded){
  const file=path.slice('/admin/ui/'.length);
  if(file&&!editorFiles.has(file))throw error(404,'지원하지 않는 화면 파일입니다.');
  const target=editorBase+(file==='news.css'?file:'msgstudio-review-site/studio/'+(file||'admin/index.html'));
  const type=!file?'text/html':file.endsWith('.css')?'text/css':'text/javascript';
  // Keep the authenticated document at /admin/ui/ so syncAuth does not
  // redirect again. Embedded HTML only references the bundled static files.
  function bundled(){
    const [mime,data]=assets['/'+(file||'admin/index.html')]??[];
    if(!data)throw error(503,'관리자 화면 파일이 없습니다.');
    headers.set('Content-Type',mime);
    headers.set('X-MSGSTUDIO-UI','embedded');
    return new Response(method==='HEAD'?null:Buffer.from(data,'base64'),{headers});
  }
  if(embedded)return bundled();
  let stage='request',status=0;
  try{
    const response=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    status=response.status;
    stage='status';
    if(status!==200)throw Error();
    stage='mime';
    const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if(mime!==type&&!(type==='text/javascript'&&mime==='application/javascript'))throw Error();
    stage='body';
    let body=await response.text();
    if(!body.trim())throw Error();
    if(!file){
      stage='markup';
      if(!body.includes('src="/admin/app.js"'))throw Error();
      body=body.replaceAll('href="/admin/','href="/admin/ui/admin/').replaceAll('src="/admin/','src="/admin/ui/admin/')
        .replaceAll('href="/shared/','href="/admin/ui/shared/').replaceAll('src="/shared/','src="/admin/ui/shared/')
        .replaceAll('href="/news.css"','href="/admin/ui/news.css"');
    }
    headers.set('Content-Type',type+'; charset=utf-8');
    headers.set('X-MSGSTUDIO-UI','github-pages');
    return new Response(method==='HEAD'?null:body,{headers});
  }catch(reason){
    if(reason?.name==='TimeoutError'||reason?.name==='AbortError')stage='timeout';
    console.warn('editor_asset_fallback',{file:file||'admin/index.html',stage,status});
    return bundled();
  }
}
export function createHandler(assets={}){
  const initialized=new WeakMap();
  const siteContent=createSiteContent(assets);
  return {async fetch(request,env){
    const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'SAMEORIGIN','X-Robots-Tag':'noindex, nofollow, noarchive','Strict-Transport-Security':'max-age=31536000','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://embed.figma.com https://www.figma.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"});
    const send=(status,value)=>{headers.delete('Content-Length');headers.delete('Content-Range');headers.set('Content-Type','application/json; charset=utf-8');return new Response(request.method==='HEAD'?null:JSON.stringify(value),{status,headers});};
    try{
      const url=new URL(request.url),path=url.pathname;
      if(!env.MSG_PUBLIC_ORIGIN||url.origin!==env.MSG_PUBLIC_ORIGIN)throw error(403,'허용되지 않은 호스트입니다.');
      if(!['GET','HEAD'].includes(request.method)){
        if(request.headers.get('origin')!==url.origin||request.headers.get('x-msgstudio')!=='studio')throw error(403,'같은 사이트에서 요청해 주세요.');
        if(!(path==='/api/admin/upload-file'&&request.method==='POST')&&!(request.headers.get('content-type')??'').startsWith('application/json'))throw error(415,'JSON 요청이 필요합니다.');
      }
      // Public read-only resources only. No cookie sharing or admin preflight.
      if(request.method==='GET' && request.headers.get('Origin')==='https://msgstudio333-stack.github.io' &&
          /^\/api\/(?:site|news(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)$/.test(path)){
        headers.set('Access-Control-Allow-Origin','https://msgstudio333-stack.github.io');
        headers.append('Vary','Origin');
      }
      let parsedBody;
      async function json(){
        if(parsedBody!==undefined)return parsedBody;
        const maxBody=path==='/api/inquiries'?24*1024:12*1024*1024;
        if(Number(request.headers.get('content-length')??0)>maxBody)throw error(413,'요청 내용이 너무 큽니다.');
        const reader=request.body?.getReader(),chunks=[];let size=0;
        if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxBody){await reader.cancel();throw error(413,'요청 내용이 너무 큽니다.');}chunks.push(value);}
        try{parsedBody=JSON.parse(Buffer.concat(chunks).toString());}catch{throw error(400,'올바르지 않은 요청입니다.');}
        if(!parsedBody||typeof parsedBody!=='object'||Array.isArray(parsedBody))throw error(400,'올바르지 않은 요청입니다.');return parsedBody;
      }
      async function readyStore(){
        if(!env.DB||!env.BUCKET)throw error(503,'저장소 연결을 준비하고 있습니다.');
        const value=cloudStore(env.DB);
        if(!initialized.has(env.DB))initialized.set(env.DB,value.initialize().catch(e=>{initialized.delete(env.DB);throw e;}));
        await initialized.get(env.DB);return value;
      }
      async function publicHTML(data,revision){
        if(env.DB&&env.BUCKET){
          try{
            const navigation=await publicNavigation(await readyStore());
            const value=renderNavigation(Buffer.from(data,'base64').toString(),navigation.menus,path);
            return siteContent.html(Buffer.from(value).toString('base64'),revision,navigation.menuVersion);
          }catch{ /* Keep the static navigation available during a storage outage. */ }
        }
        return siteContent.html(data,revision);
      }
      // Only the build allowlist is exposed. Neither the Worker nor DB files
      // can be fetched through the public asset router.
      let assetPath=path==='/'||path==='/index.html'?'/index.html':path==='/about'||path==='/about/'?'/about.html':path==='/content'||path==='/content/'?'/tasty-content.html':path==='/goods'||path==='/goods/'?'/tasty-goods.html':path==='/news'||path==='/news/'?'/news.html':path==='/contact'||path==='/contact/'?'/contact.html':path==='/contact/inquiry'||path==='/contact/inquiry/'?'/inquiry.html':path==='/admin'||path==='/admin/'?'/admin/index.html':/^\/(p|work)\/[a-z0-9-]+$/.test(path)?'/page.html':path;
      if(['GET','HEAD'].includes(request.method)&&assets[assetPath]){
        const [type,data,revision]=await siteContent.asset(env,assetPath);headers.set('Content-Type',type);
        const body=type.startsWith('text/html')&&!assetPath.startsWith('/admin/')?await publicHTML(data,revision):Buffer.from(data,'base64');
        return new Response(request.method==='HEAD'?null:body,{status:200,headers});
      }
      if(!path.startsWith('/admin/ui/')&&!path.startsWith('/api/')&&!path.startsWith('/media/')&&!path.startsWith('/preview/')&&!/^\/news\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(path))throw error(404,'페이지를 찾을 수 없습니다.');
      if(!env.DB||!env.BUCKET)throw error(503,'저장소 연결을 준비하고 있습니다.');
      const store=await readyStore(),security=cloudSecurity(store,env);
      // Explicit opt-out only; missing or unexpected settings keep MFA required.
      const mfaRequired=env.MSG_REQUIRE_MFA!=='false';
      const {one,all,run,query,db}=store;
      const inquiries=inquiryStore(store,env);
      async function authenticated(){const token=cookie(request,'msg_session');return !!(token&&security.allowed()&&(!mfaRequired||await security.mfa())&&await one('SELECT hash FROM sessions WHERE hash=? AND expires>?',security.sessionHash(token),Date.now()));}
      const requireAuth=async()=>{if(!await authenticated())throw error(401,'관리자 로그인이 필요합니다.');};
      if(path.startsWith('/admin/ui/')){
        if(!['GET','HEAD'].includes(request.method))throw error(405,'읽기 전용 경로입니다.');
        if(path==='/admin/ui/'&&!await authenticated()){
          headers.set('Location','/admin/');
          return new Response(null,{status:302,headers});
        }
        if(path!=='/admin/ui/')await requireAuth();
        return await editorAsset(path,headers,request.method,assets,url.searchParams.get('source')==='embedded');
      }
      async function state(){return {admin:security.admin(),documents:await store.documents(true),menus:await store.menus(),media:(await all('SELECT * FROM media ORDER BY created DESC')).map(row=>({...row,url:`/media/${row.id}`})),inquiryCounts:await inquiries.counts()};}
      async function publicState(){return publicNavigation(store);}
      async function session(){const token=randomBytes(32).toString('hex');await db.batch([query('DELETE FROM sessions WHERE expires<?',Date.now()),query('INSERT INTO sessions(hash,expires) VALUES(?,?)',security.sessionHash(token),Date.now()+28800000)]);headers.append('Set-Cookie',`msg_session=${token}; ${cookieFlags} Path=/; Max-Age=28800`);headers.append('Set-Cookie',`msg_challenge=; ${cookieFlags} Path=/api/auth; Max-Age=0`);}
      if(path==='/api/auth/status'&&request.method==='GET'){const signedIn=await authenticated(),pending=mfaRequired?await security.challenge(cookie(request,'msg_challenge')):null;return send(200,{configured:security.allowed(),registrationOpen:false,authenticated:signedIn,stage:signedIn?'complete':pending?.purpose??'login',admin:signedIn?security.admin():null});}
      if(path==='/api/auth/setup')throw error(403,'웹에서 관리자 계정을 만들 수 없습니다.');
      if(path==='/api/auth/login'&&request.method==='POST'){
        const address=request.headers.get('cf-connecting-ip')??'unknown',key=`password:${address}`;
        if(await security.limited(key)||await security.limited('password:admin'))throw error(429,'로그인 시도가 많습니다. 10분 후 다시 시도해 주세요.');
        const data=await json();
        if(typeof data.password!=='string'||data.password.length>128||typeof data.email!=='string'||data.email.length>254)throw error(400,'입력을 확인해 주세요.');
        // Reserve an attempt before the expensive KDF, including concurrent requests.
        if(!await security.reserve(key)||!await security.reserve('password:admin'))throw error(429,'로그인 시도가 많습니다. 10분 후 다시 시도해 주세요.');
        if(!security.password(data.password)||data.email.trim().toLowerCase()!==ADMIN_EMAIL){await security.event('password_failed',address);throw error(401,'이메일 또는 비밀번호가 올바르지 않습니다.');}
        await security.clear(key);await security.clear('password:admin');
        const previous=cookie(request,'msg_session');
        if(previous)await run('DELETE FROM sessions WHERE hash=?',security.sessionHash(previous));
        if(!mfaRequired){
          const pendingToken=cookie(request,'msg_challenge');
          if(pendingToken)await run('DELETE FROM auth_challenges WHERE hash=?',hash(pendingToken));
          await session();await security.event('login_succeeded',address);
          return send(200,{authenticated:true,stage:'complete'});
        }
        const pending=await security.issueChallenge();
        headers.append('Set-Cookie',`msg_challenge=${pending.token}; ${cookieFlags} Path=/api/auth; Max-Age=300`);headers.append('Set-Cookie',`msg_session=; ${cookieFlags} Path=/; Max-Age=0`);
        await security.event('password_verified',address);return send(200,{authenticated:false,stage:pending.purpose});
      }
      if(path.startsWith('/api/auth/mfa/')&&request.method==='POST'){
        if(!mfaRequired)throw error(403,'현재 2단계 인증은 비활성화되어 있습니다.');
        let pending=await security.challenge(cookie(request,'msg_challenge'));
        if(!pending)throw error(401,'로그인을 다시 진행해 주세요. 인증 시간은 5분입니다.');
        if(await security.limited('mfa:admin'))throw error(429,'인증 시도가 많습니다. 10분 후 다시 시도해 주세요.');
        if(path==='/api/auth/mfa/enroll'){const secret=await security.enrollment(pending);if(!secret)throw error(409,'이미 2단계 인증이 설정되어 있습니다. 다시 로그인해 주세요.');return send(200,{secret,account:ADMIN_EMAIL,issuer:'MSGSTUDIO',digits:6,period:30,algorithm:'SHA1'});}
        if(!['/api/auth/mfa/confirm','/api/auth/mfa/verify'].includes(path))throw error(404,'인증 경로를 찾을 수 없습니다.');
        const data=await json(),code=typeof data.code==='string'&&data.code.length<=64?data.code.trim().toLowerCase():'';
        if(!await security.reserve('mfa:admin'))throw error(429,'인증 시도가 많습니다. 10분 후 다시 시도해 주세요.');
        pending=await security.challenge(cookie(request,'msg_challenge'));if(!pending)throw error(401,'로그인을 다시 진행해 주세요. 인증 시간은 5분입니다.');
        const result=path.endsWith('/confirm')?await security.confirm(pending,code):await security.verify(pending,code);
        if(!result){await security.event('mfa_failed');throw error(401,'인증번호를 확인해 주세요. 이미 사용한 번호는 다시 사용할 수 없습니다.');}
        await run('DELETE FROM auth_challenges WHERE hash=?',pending.hash);await security.clear('mfa:admin');await session();await security.event(path.endsWith('/confirm')?'mfa_enabled':'login_succeeded');
        return send(200,{authenticated:true,...(Array.isArray(result)?{recoveryCodes:result}:{})});
      }
      if(path==='/api/auth/logout'&&request.method==='POST'){
        const token=cookie(request,'msg_session'),pending=cookie(request,'msg_challenge');
        if(token&&security.allowed())await run('DELETE FROM sessions WHERE hash=?',security.sessionHash(token));if(pending)await run('DELETE FROM auth_challenges WHERE hash=?',hash(pending));
        headers.append('Set-Cookie',`msg_session=; ${cookieFlags} Path=/; Max-Age=0`);headers.append('Set-Cookie',`msg_challenge=; ${cookieFlags} Path=/api/auth; Max-Age=0`);return send(200,{ok:true});
      }
      const articlePath=path.match(/^\/news\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
      if(articlePath&&['GET','HEAD'].includes(request.method)){
        const found=(await store.publicDocuments()).some(doc=>doc.kind==='news'&&doc.slug===articlePath[1]);
        const [type,data,revision]=await siteContent.asset(env,'/news.html');headers.set('Content-Type',type);return new Response(request.method==='HEAD'?null:await publicHTML(data,revision),{status:found?200:404,headers});
      }
      if(path==='/api/news'&&['GET','HEAD'].includes(request.method))return send(200,newsFeed(await store.publicDocuments(),url.searchParams));
      const newsMatch=path.match(/^\/api\/news\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(newsMatch&&['GET','HEAD'].includes(request.method)){const article=newsArticle(await store.publicDocuments(),newsMatch[1]);if(!article)throw error(404,'공개된 뉴스를 찾을 수 없습니다.');return send(200,article);}
      if(path==='/api/site'&&request.method==='GET')return send(200,await publicState());
      if(path==='/api/site-version'&&request.method==='GET')return send(200,{...await siteContent.status(store),menuVersion:(await store.menus()).version});
      if(path==='/api/inquiries'&&request.method==='POST'){
        const result=await inquiries.submit(await json(),request,env,security);
        return send(result.status,result.receipt);
      }
      if(path.startsWith('/api/admin/')){
        await requireAuth();
        if(path==='/api/admin/inquiries'&&request.method==='GET')return send(200,await inquiries.list(url.searchParams.get('before')));
        const inquiryMailMatch=path.match(/^\/api\/admin\/inquiries\/([a-f0-9-]{36})\/(email|email-preview)$/);
        if(inquiryMailMatch?.[2]==='email-preview'&&request.method==='GET')return send(200,await inquiries.emailPreview(inquiryMailMatch[1]));
        if(inquiryMailMatch?.[2]==='email'&&request.method==='POST')return send(200,await inquiries.sendEmail(inquiryMailMatch[1]));
        const inquiryMatch=path.match(/^\/api\/admin\/inquiries\/([a-f0-9-]{36})$/);
        if(inquiryMatch&&request.method==='PUT')return send(200,await inquiries.update(inquiryMatch[1],(await json()).status));
        if(path==='/api/admin/site-content'&&request.method==='GET')return send(200,await siteContent.status(store,true));
        if(path==='/api/admin/site-content'&&request.method==='PUT')return send(200,await siteContent.publish(store,env,await json()));
        if(path==='/api/admin/state'&&request.method==='GET')return send(200,await state());
        if(path==='/api/admin/documents'&&request.method==='POST'){
          const input=await json();if(!['page','project','news'].includes(input.kind))throw error(422,'문서 종류를 확인해 주세요.');
          const data=validateDocument(input,input.kind),id=randomUUID(),position=(await one('SELECT COALESCE(MAX(position),0)+1 AS position FROM documents')).position;
          await run('INSERT INTO documents(id,kind,data,updated,position) VALUES(?,?,?,?,?)',id,input.kind,JSON.stringify(data),Date.now(),position);return send(201,{document:(await store.documents()).find(doc=>doc.id===id)});
        }
        const match=path.match(/^\/api\/admin\/documents\/([a-zA-Z0-9-]+)(?:\/(publish|unpublish|archive|restore))?$/);
        if(match){
          const row=await one('SELECT * FROM documents WHERE id=?',match[1]);if(!row)throw error(404,'문서를 찾을 수 없습니다.');
          const input=await json(),action=match[2];if(input.version!==row.version)throw error(409,'다른 창에서 변경된 내용이 있습니다. 목록으로 돌아가 다시 열어 주세요.');
          let sql,values=[];
          if(!action&&request.method==='PUT'){sql='UPDATE documents SET data=?,updated=?,version=version+1 WHERE id=? AND version=?';values=[JSON.stringify(validateDocument(input,row.kind)),Date.now()];}
          else if(request.method==='POST'&&action){
            if(action==='publish'){if(row.archived)throw error(409,'휴지통에서 복원한 뒤 공개해 주세요.');const value=JSON.parse(row.data);if(row.kind==='news')validateNewsPublication(value);if((await store.publicDocuments()).some(doc=>doc.id!==row.id&&doc.kind===row.kind&&doc.slug===value.slug))throw error(409,'같은 주소의 공개 페이지가 있습니다. 주소를 변경해 주세요.');sql='UPDATE documents SET published=data,published_at=?,version=version+1 WHERE id=? AND version=?';values=[Date.now()];}
            else if(action==='unpublish')sql='UPDATE documents SET published=NULL,published_at=NULL,version=version+1 WHERE id=? AND version=?';
            else if(action==='archive')sql='UPDATE documents SET archived=1,published=NULL,published_at=NULL,version=version+1 WHERE id=? AND version=?';
            else sql='UPDATE documents SET archived=0,version=version+1 WHERE id=? AND version=?';
          }else throw error(405,'지원하지 않는 요청입니다.');
          let result;try{result=await run(sql,...values,row.id,row.version);}catch(e){if(/UNIQUE constraint failed/.test(e.message))throw error(409,'같은 주소의 공개 페이지가 있습니다. 주소를 변경해 주세요.');throw e;}
          if(!result.meta.changes)throw error(409,'다른 창에서 변경된 내용이 있습니다. 다시 열어 주세요.');
          return send(200,{document:(await store.documents(true)).find(doc=>doc.id===row.id)});
        }
        if(path==='/api/admin/order'&&request.method==='PUT'){const {ids}=await json(),docs=await store.documents();if(!Array.isArray(ids)||ids.length!==docs.length||new Set(ids).size!==ids.length||!ids.every(id=>docs.some(doc=>doc.id===id)))throw error(422,'문서 순서를 확인해 주세요.');await db.batch(ids.map((id,index)=>query('UPDATE documents SET position=? WHERE id=?',index,id)));return send(200,{ok:true});}
        if(path==='/api/admin/menus'&&request.method==='PUT'){const input=await json(),items=validateMenus(input.items,await store.documents());const result=await run("UPDATE settings SET data=?,version=version+1 WHERE key='menus' AND version=?",JSON.stringify(items),input.version);if(!result.meta.changes)throw error(409,'메뉴가 다른 창에서 변경되었습니다. 새로고침해 주세요.');return send(200,{menus:await store.menus()});}
        if(path==='/api/admin/upload-file'&&request.method==='POST')return send(201,{media:await uploadMedia(request,env.BUCKET,store)});
        if(path==='/api/admin/upload'&&request.method==='POST'){
          const input=await json();if(typeof input.name!=='string'||input.name.length>200||typeof input.data!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))throw error(422,'파일 정보를 확인해 주세요.');
          const bytes=Buffer.from(input.data,'base64');if(!bytes.length||bytes.length>MEDIA_LIMITS.image)throw error(413,'이미지는 3MB 이하로 업로드해 주세요.');
          const extension=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpg':['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString())?'gif':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'webp':null;
          if(!extension)throw error(422,'PNG, JPEG, WebP, GIF 이미지만 업로드할 수 있습니다.');
          const id=`${randomUUID()}.${extension}`,name=input.name.replace(/[\x00-\x1f]/g,''),mime=mimeByExtension[extension];
          await env.BUCKET.put(id,bytes,{httpMetadata:{contentType:mime}});
          try{await run('INSERT INTO media VALUES(?,?,?,?,?)',id,name,mime,bytes.length,Date.now());}catch(e){await env.BUCKET.delete(id);throw e;}
          return send(201,{media:{id,name,url:`/media/${id}`,mime,size:bytes.length}});
        }
        throw error(404,'관리자 API를 찾을 수 없습니다.');
      }
      if(!['GET','HEAD'].includes(request.method))throw error(405,'지원하지 않는 요청입니다.');
      if(/^\/preview\/(page|project|news)\/[a-zA-Z0-9-]+$/.test(path)){
        await requireAuth();const [type,data]=assets[path.startsWith('/preview/news/')?'/news.html':'/page.html'];headers.set('Content-Type',type);return new Response(request.method==='HEAD'?null:siteContent.hostedPaths(data),{status:200,headers});
      }
      if(path.startsWith('/media/')){
        const id=path.slice(7);if(!/^[a-f0-9-]+\.(png|jpg|webp|gif|mp4|webm)$/.test(id))throw error(404,'파일을 찾을 수 없습니다.');
        const visible=(await store.publicDocuments()).some(doc=>JSON.stringify(doc).includes(`/media/${id}`));
        if(!visible&&!await authenticated())throw error(404,'이미지를 찾을 수 없습니다.');
        const row=await one('SELECT * FROM media WHERE id=?',id);if(!row)throw error(404,'파일을 찾을 수 없습니다.');
        return serveMedia(request,env.BUCKET,row,headers);
      }
      throw error(404,'페이지를 찾을 수 없습니다.');
    }catch(e){const status=e.status??(e instanceof ValidationError?422:500);if(status===500)console.error('studio_request_failed',{name:e.name,message:e.message});return send(status,{error:status===500?'저장 중 문제가 생겼습니다. 다시 시도해 주세요.':e.message});}
  }};
}
export default createHandler(typeof EMBEDDED_ASSETS==='undefined'?{}:EMBEDDED_ASSETS);
