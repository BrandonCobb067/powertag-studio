import {catalogFigures} from '../shared/catalog-format.mjs';
import https from 'node:https';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {inspectBin} from './lib.mjs';
import {atomicJson} from './offline.mjs';

const checksum = bytes => createHash('sha256').update(bytes).digest('hex');
const platforms = ['gamesSwitch','gamesSwitch2','games3DS','gamesWiiU'];
export function applyHomeworld(base, changes) {
  const byId = new Map(base.map(row => [row.head + row.tail, row]));
  for (const row of changes) {
    const key=row.head + row.tail;
    const old=byId.get(key) || {};
    const next={...old,...row};
    for (const platform of ['games3DS','gamesSwitch','gamesSwitch2','gamesWiiU']) {
      if (!row[platform]) continue;
      const names=new Set(row[platform].map(game=>game.gameName));
      next[platform]=[...(old[platform] || []).filter(game=>!names.has(game.gameName)),...row[platform]];
    }
    byId.set(key,next);
  }
  return [...byId.values()];
}

function download(route, ca, limit) {
  return new Promise((resolve,reject) => {
    const req=https.get(new URL(route, process.env.STUDIO_CONTENT_BASE.replace(/\/?$/, '/')),{ca,signal:AbortSignal.timeout(20000)},res=>{
      if(res.statusCode!==200){res.resume();reject(Error('Homeworld returned HTTP '+res.statusCode));return;}
      const chunks=[];let size=0;
      res.on('error',reject);
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>limit)req.destroy(Error('Homeworld response too large'));
        else chunks.push(chunk);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
    });
    req.on('error',reject);
  });
}
function validate(doc) {
  if(doc.schema!==1 || !Array.isArray(doc.figures) || !/^[a-f0-9]{64}$/.test(doc.librarySha256))throw Error('Invalid Homeworld catalog');
  for(const row of doc.figures){
    if(!/^[a-f0-9]{8}$/.test(row.head)||!/^[a-f0-9]{8}$/.test(row.tail)||typeof row.name!=='string'||typeof row.amiiboSeries!=='string')throw Error('Invalid Homeworld figure');
    for(const key of platforms)for(const g of row[key]??[]){
      if(typeof g.gameName!=='string'||!Array.isArray(g.amiiboUsage)||g.amiiboUsage.some(u=>typeof u.Usage!=='string'))throw Error('Invalid Homeworld game');
    }
  }
}
function unpack(zip, hash) {
  if(checksum(zip)!==hash)throw Error('Homeworld library checksum mismatch');
  let count=0,size=0;
  const raw=unzipSync(zip,{filter:entry=>{
    if(++count>5000 || (size+=entry.originalSize)>16*1024*1024)throw Error('Library archive exceeds limits');
    return entry.name==='catalog.json'||entry.name==='manifest.json'||/^bins\/[a-f0-9]{64}\.bin$/.test(entry.name);
  }});
  const manifest=JSON.parse(Buffer.from(raw['manifest.json']).toString());
  if(manifest.format!=='powertag-library'||manifest.version!==1||!Array.isArray(manifest.files)||manifest.files.length>4000)throw Error('Unsupported Homeworld manifest');
  const bins=new Map();
  for(const file of manifest.files){
    const bytes=Buffer.from(raw['bins/'+file.id+'.bin']);
    const info=inspectBin(bytes);
    if(info.id!==file.id||info.amiiboId!==file.amiiboId||info.size!==file.size||bins.has(file.id))throw Error('Invalid Homeworld BIN');
    bins.set(file.id,{bytes,entry:{...info,name:String(file.name),homeworld:true}});
  }
  return {bins,figures:raw['catalog.json']?catalogFigures(JSON.parse(Buffer.from(raw['catalog.json']).toString('utf8'))):[]};
}
export async function homeworldStore(data) {
  const cache=path.join(data,'homeworld-cache.json');
  let figures=[],bins=new Map(),revision='',libraryHash='',archive,pending;
  function activate(doc,bytes,verified){
    figures=applyHomeworld(doc.figures,verified.figures);bins=verified.bins;archive=bytes;libraryHash=doc.librarySha256;revision=checksum(JSON.stringify(doc));
  }
  try{
    const {doc,zip}=JSON.parse(await fs.readFile(cache,'utf8'));
    validate(doc);const bytes=Buffer.from(zip,'base64');activate(doc,bytes,unpack(bytes,doc.librarySha256));
  }catch(e){if(e.code!=='ENOENT')console.error('Homeworld cache:',e.message);}
  async function refresh(){
    if (!process.env.STUDIO_CONTENT_BASE) return;
    const ca=process.env.STUDIO_CONTENT_CA ? await fs.readFile(process.env.STUDIO_CONTENT_CA) : undefined;
    const doc=JSON.parse(await download('catalog.json',ca,8*1024*1024));validate(doc);
    if(checksum(JSON.stringify(doc))===revision)return;
    const changed=libraryHash!==doc.librarySha256;
    const bytes=changed?await download('library.zip',ca,8*1024*1024):archive;
    const verified=unpack(bytes,doc.librarySha256);
    await atomicJson(cache,{doc,zip:bytes.toString('base64')});activate(doc,bytes,verified);
  }
  const localPath=path.join(data,'opened-library.zip');
  let local={bins:new Map(),figures:[]},localRev='';
  try {const bytes=await fs.readFile(localPath);localRev=checksum(bytes);local=unpack(bytes,localRev);} catch(e){if(e.code!=='ENOENT')console.error('Saved ZIP:',e.message);}
  return {
    async open(bytes){const hash=checksum(bytes);if(hash===localRev)return;const next=unpack(bytes,hash);await fs.writeFile(localPath+'.tmp',bytes);await fs.rename(localPath+'.tmp',localPath);local=next;localRev=hash;},
    refresh:()=>pending??=(refresh().finally(()=>{pending=null;})),
    catalog:base=>applyHomeworld(applyHomeworld(base,figures),local.figures),
    library:(imports,catalog)=>{
      const blocked=new Set(catalog.filter(a=>/kirby air riders/i.test(a.amiiboSeries)).map(a=>a.head+a.tail));
      const entries=new Map(imports.map(f=>[f.id,f]));
      for(const {entry} of [...bins.values(),...local.bins.values()])if(!blocked.has(entry.amiiboId))entries.set(entry.id,entry);
      return [...entries.values()];
    },
    bytes:id=>local.bins.get(id)?.bytes??bins.get(id)?.bytes,
    get revision(){return revision+localRev;}
  };
}
