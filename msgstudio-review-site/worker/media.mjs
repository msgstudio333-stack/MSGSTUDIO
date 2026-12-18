import { randomUUID } from 'node:crypto';
import { MEDIA_LIMITS } from '../studio/shared/media-utils.js';
export const MEDIA_MIME={png:'image/png',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};
const mediaError=(status,message)=>Object.assign(new Error(message),{status});
export function detectMedia(bytes){
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpg';
  if(['GIF87a','GIF89a'].includes(bytes.subarray(0,6).toString()))return 'gif';
  if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'webp';
  if(bytes.length>=16&&bytes.subarray(4,8).toString()==='ftyp')return 'mp4';
  if(bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]))&&bytes.includes(Buffer.from('webm')))return 'webm';
  return null;
}
export async function uploadMedia(request,bucket,store){
  const mime=(request.headers.get('content-type')??'').split(';')[0].trim().toLowerCase(),extension=Object.keys(MEDIA_MIME).find(key=>MEDIA_MIME[key]===mime);
  if(!extension)throw mediaError(415,'PNG, JPG, WebP, GIF, MP4, WebM 파일을 선택해 주세요.');
  const kind=mime.startsWith('video/')?'video':'image',size=Number(request.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<1)throw mediaError(411,'파일 크기를 확인할 수 없습니다. 다시 업로드해 주세요.');
  if(size>MEDIA_LIMITS[kind])throw mediaError(413,kind==='video'?'영상은 50MB 이하로 업로드해 주세요.':'이미지는 3MB 이하로 업로드해 주세요.');
  let name;try{name=decodeURIComponent(request.headers.get('x-file-name')??'');}catch{throw mediaError(422,'파일 이름을 확인해 주세요.');}
  name=name.replace(/[\x00-\x1f]/g,'');if(!name||name.length>200)throw mediaError(422,'파일 이름은 200자 이내로 입력해 주세요.');
  const id=`${randomUUID()}.${extension}`;
  try{
    // The original, known-length request stream is passed directly to R2.
    // Inspect a small stored prefix before adding a record or exposing its URL.
    const saved=await bucket.put(id,request.body,{httpMetadata:{contentType:mime}});
    if(saved?.size!==undefined&&saved.size!==size)throw mediaError(422,'파일 전송이 완료되지 않았습니다. 다시 업로드해 주세요.');
    const prefix=await bucket.get(id,{range:{offset:0,length:Math.min(size,4096)}});
    if(!prefix||detectMedia(Buffer.from(await prefix.arrayBuffer()))!==extension)throw mediaError(422,'파일 내용과 형식이 일치하지 않습니다. 원본 파일을 확인해 주세요.');
    await store.run('INSERT INTO media VALUES(?,?,?,?,?)',id,name,mime,size,Date.now());
    return {id,name,url:`/media/${id}`,mime,size,created:Date.now()};
  }catch(e){await bucket.delete(id).catch(()=>{});throw e;}
}
export function parseMediaRange(header,size){
  if(!header)return null;const m=header.match(/^bytes=(\d*)-(\d*)$/);if(!m||(!m[1]&&!m[2]))return false;
  let start,end;if(!m[1]){const suffix=Number(m[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return false;start=Math.max(0,size-suffix);end=size-1;}
  else{start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;}
  return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<size&&start>=0&&end>=start?{offset:start,length:end-start+1}:false;
}
export async function serveMedia(request,bucket,row,headers){
  let range=parseMediaRange(request.headers.get('range'),row.size);
  if(request.headers.has('if-range'))range=null;
  headers.set('Accept-Ranges','bytes');headers.set('Content-Type',row.mime);
  if(range===false){headers.set('Content-Range',`bytes */${row.size}`);return new Response(null,{status:416,headers});}
  const size=range?range.length:row.size;headers.set('Content-Length',String(size));
  if(range)headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${row.size}`);
  const object=await bucket.get(row.id,range?{range}:undefined);if(!object)throw mediaError(404,'파일을 찾을 수 없습니다.');
  return new Response(request.method==='HEAD'?null:object.body,{status:range?206:200,headers});
}
