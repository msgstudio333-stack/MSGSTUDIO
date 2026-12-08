export const MEDIA_LIMITS={image:8*1024*1024,video:50*1024*1024};
export const videoURL=value=>/^\/media\/[a-f0-9-]+\.(mp4|webm)$/.test(value??'')?value:'';
export function normalizeEmbedURL(value,depth=0){
  if(typeof value!=='string'||value.length>2000||depth>1)return null;
  let url;try{url=new URL(value.trim());}catch{return null;}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
  const host=url.hostname.toLowerCase(),parts=url.pathname.split('/').filter(Boolean);
  if(['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(host)){
    const id=host==='youtu.be'?parts[0]:['embed','shorts','live'].includes(parts[0])?parts[1]:parts[0]==='watch'?url.searchParams.get('v'):null;
    if(!/^[A-Za-z0-9_-]{11}$/.test(id??''))return null;
    const src=new URL(`https://www.youtube-nocookie.com/embed/${id}`);src.searchParams.set('playsinline','1');src.searchParams.set('rel','0');
    const time=url.searchParams.get('start')??url.searchParams.get('t');
    if(time&&/^\d+$/.test(time))src.searchParams.set('start',String(Math.min(Number(time),604800)));
    return {provider:'YouTube',src:src.href,url:`https://www.youtube.com/watch?v=${id}`};
  }
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
    const match=url.pathname.match(/^\/(?:video\/)?([0-9]{1,15})(?:\/([a-zA-Z0-9]{6,64}))?\/?$/);if(!match)return null;
    const src=new URL(`https://player.vimeo.com/video/${match[1]}`),privateHash=match[2]??url.searchParams.get('h');
    if(privateHash){if(!/^[A-Za-z0-9]{6,64}$/.test(privateHash))return null;src.searchParams.set('h',privateHash);}src.searchParams.set('dnt','1');
    return {provider:'Vimeo',src:src.href,url:`https://vimeo.com/${match[1]}${privateHash?`/${privateHash}`:''}`};
  }
  if(['figma.com','www.figma.com','embed.figma.com'].includes(host)){
    if(parts[0]==='embed')return normalizeEmbedURL(url.searchParams.get('url'),depth+1);
    const kind=parts[0]==='file'?'design':parts[0],key=parts[1];
    if(!['design','proto','board'].includes(kind)||!/^[A-Za-z0-9_-]{6,120}$/.test(key??''))return null;
    const src=new URL(`https://embed.figma.com/${kind}/${key}`);src.searchParams.set('embed-host','msgstudio');
    for(const name of ['node-id','page-id','starting-point-node-id','scaling','content-scaling']){const v=url.searchParams.get(name);if(v&&/^[A-Za-z0-9_:. -]{1,160}$/.test(v))src.searchParams.set(name,v);}
    return {provider:'Figma',src:src.href,url:`https://www.figma.com/${kind}/${key}`};
  }
  return null;
}
export const mediaAspect=value=>({'16:9':'16 / 9','4:3':'4 / 3','9:16':'9 / 16','1:1':'1 / 1'}[value]??'auto');
