import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rename, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:net';
import { get } from 'node:http';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import { liveAssets } from '../scripts/live-assets.mjs';

class Stream extends EventEmitter {
  chunks=[];
  writeHead(status,headers){this.status=status;this.headers=headers;}
  write(chunk){this.chunks.push(chunk);this.emit('data',chunk);}
  end(chunk){if(chunk)this.write(chunk);this.emit('close');}
}
function change(stream){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{stream.off('data',receive);reject(Error('저장 알림이 도착하지 않았습니다.'));},3000);
    function receive(chunk){if(chunk.startsWith('event: change')){clearTimeout(timer);stream.off('data',receive);resolve(JSON.parse(chunk.split('data: ')[1]));}}
    stream.on('data',receive);
  });
}

test('live assets pick up CSS saves and atomic HTML replacements without rebuilding',async t=>{
  const dir=await mkdtemp(resolve(tmpdir(),'msgstudio-live-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(resolve(dir,'about.html'),'<body><h1>Before</h1></body>');
  await writeFile(resolve(dir,'about.css'),'h1{color:orange}');
  await writeFile(resolve(dir,'.env'),'private');
  const dev=await liveAssets(new Map([['/about.html',resolve(dir,'about.html')],['/about.css',resolve(dir,'about.css')]]));
  t.after(()=>dev.close());
  const text=path=>Buffer.from(dev.assets[path][1],'base64').toString();
  assert.match(text('/about.html'),/<script type="module" src="\/__dev\/live\.js"><\/script><\/body>/);
  assert.equal(dev.assets['/.env'],undefined);
  assert.equal(dev.serve({url:'/.env',method:'GET'},new Stream()),false);
  const events=new Stream();
  assert.equal(dev.serve({url:'/__dev/events',method:'GET'},events),true);
  assert.equal(events.headers['Content-Type'],'text/event-stream');
  assert.match(events.chunks[0],/^event: ready/);
  let changed=change(events);
  await writeFile(resolve(dir,'about.css'),'h1{color:pink}');
  assert.deepEqual((await changed).paths,['/about.css']);
  await dev.refresh();assert.equal(text('/about.css'),'h1{color:pink}');
  changed=change(events);
  await writeFile(resolve(dir,'.about-save'),'<body><h1>After</h1></body>');
  await rename(resolve(dir,'.about-save'),resolve(dir,'about.html'));
  assert.deepEqual((await changed).paths,['/about.html']);
  await dev.refresh();assert.match(text('/about.html'),/<h1>After<\/h1>/);
  assert.equal(await readFile(resolve(dir,'about.html'),'utf8'),'<body><h1>After</h1></body>','개발 스크립트는 원본 HTML에 삽입하지 않습니다.');
  const script=new Stream();dev.serve({url:'/__dev/live.js',method:'GET'},script);
  assert.match(script.chunks[0].toString(),/new EventSource/);
  const head=new Stream();dev.serve({url:'/__dev/live.js',method:'HEAD'},head);assert.equal(head.chunks.length,0);
});

test('live client swaps CSS, reloads HTML, and preserves unsaved admin work',async()=>{
  const handlers={},links=[],listeners=[];let reloads=0,dirty=false;
  const original={href:'http://127.0.0.1:4177/about.css',removed:false,
    cloneNode(){return {href:this.href,remove(){this.removed=true;}};},
    after(link){links.push(link);},remove(){this.removed=true;}};
  const location={origin:'http://127.0.0.1:4177',reload(){reloads++;}};
  vm.runInNewContext(await readFile(new URL('../scripts/live-client.js',import.meta.url),'utf8'),{
    EventSource:class {constructor(url){assert.equal(url,'/__dev/events');}addEventListener(name,fn){handlers[name]=fn;}},
    document:{querySelector(){return dirty?{}:null;},querySelectorAll(){return [original];}},
    URL,Date,location,console:{info(message){listeners.push(message);}}
  });
  const send=(name,data)=>handlers[name]({data:JSON.stringify(data)});
  send('ready',{started:'one'});
  send('change',{paths:['/about.css']});
  assert.equal(reloads,0);assert.equal(links.length,1);assert.equal(original.removed,false);
  assert.match(links[0].href,/about\.css\?_dev=\d+/);
  links[0].onload();assert.equal(original.removed,true);
  send('change',{paths:['/about.html']});assert.equal(reloads,1);
  dirty=true;send('change',{paths:['/admin/app.js']});assert.equal(reloads,1);assert.equal(listeners.length,1);
  dirty=false;send('ready',{started:'two'});assert.equal(reloads,2);
});

test('development server serves edited source directly and keeps loopback and API boundaries',async t=>{
  const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
  const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
  const child=spawn(process.execPath,['scripts/preview.mjs','--live'],{cwd:root,env:{...process.env,MSG_DEV_PORT:String(port)},stdio:['ignore','pipe','pipe']});
  let stderr='';child.stderr.on('data',data=>{stderr+=data;});
  t.after(async()=>{if(child.exitCode===null){const ended=once(child,'exit');child.kill('SIGTERM');await ended;}});
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('개발 서버 시작 시간 초과: '+stderr)),8000);
    child.once('exit',()=>{clearTimeout(timer);reject(Error('개발 서버 종료: '+stderr));});
    child.stdout.on('data',data=>{if(data.toString().includes('저장 시 자동 반영 개발 서버:')){clearTimeout(timer);resolve();}});
  });
  const origin=`http://127.0.0.1:${port}`;
  const html=await fetch(origin+'/about/');assert.equal(html.status,200);
  assert.match(await html.text(),/src="\/__dev\/live\.js"/);
  assert.equal(html.headers.get('Cache-Control'),'no-store');
  const css=await fetch(origin+'/about.css');assert.equal(css.status,200);
  assert.equal(await css.text(),await readFile(resolve(root,'../about.css'),'utf8'));
  for(const path of ['/.env','/scripts/live-assets.mjs','/worker/security.mjs','/.openai/hosting.json'])assert.equal((await fetch(origin+path)).status,404);
  assert.equal((await fetch(origin+'/api/admin/state')).status,401);
  assert.equal((await fetch(origin+'/__dev/live.js',{headers:{Origin:'https://outside.test'}})).status,403);
  const foreignHost=await new Promise((resolve,reject)=>get(origin+'/__dev/events',{headers:{Host:'outside.test'}},response=>{response.resume();resolve(response.statusCode);}).on('error',reject));
  assert.equal(foreignHost,403);
  assert.equal((await fetch(origin+'/__dev/events',{method:'POST'})).status,405);
});
