import fs from 'node:fs/promises';
import path from 'node:path';
export async function atomicJson(file,value){await fs.writeFile(file+'.tmp',JSON.stringify(value));await fs.rename(file+'.tmp',file);}
export function imageType(bytes){if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'image/png';if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';throw new Error('Invalid image');}
export function mergeCatalog(old,incoming){
  if(!Array.isArray(incoming)||!incoming.length||incoming.some(a=>!a||typeof a.name!=='string'||!(/^[0-9a-f]{16}$/i.test(a.head+a.tail))))throw new Error('Invalid catalog update');
  const map=new Map(old.map(a=>[a.head+a.tail,a]));
  for(const a of incoming)map.set(a.head+a.tail,{...map.get(a.head+a.tail),...a});
  return [...map.values()];
}
export async function cacheImages(catalog,data){
  const dir=path.join(data,'images');await fs.mkdir(dir,{recursive:true});let next=0,cached=0;const failed=[];
  await Promise.all(Array.from({length:6},async()=>{while(next<catalog.length){const a=catalog[next++],id=a.head+a.tail;if(!/^[0-9a-f]{16}$/i.test(id))continue;
    const file=path.join(dir,id+'.png');try{await fs.access(file);cached++;continue;}catch{}
    try{const url=new URL(a.image);if(url.protocol!=='https:'||url.hostname!=='raw.githubusercontent.com')throw new Error('Unsupported image source');
      const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error(`HTTP ${r.status}`);
      const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>5000000)throw new Error('Image too large');imageType(bytes);
      await fs.writeFile(file+'.tmp',bytes);await fs.rename(file+'.tmp',file);cached++;
    }catch(e){failed.push({id,error:e.message});}
  }}));return {cached,failed};
}
