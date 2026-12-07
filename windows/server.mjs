import {fetchDriveZip} from './drive.mjs';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { inspectBin } from './lib.mjs';
import { homeworldStore } from './homeworld.mjs';
import { enrichCatalog } from '../shared/amiibo-rewards.mjs';
import { atomicJson,mergeCatalog,cacheImages,imageType } from './offline.mjs';

const root=path.dirname(fileURLToPath(import.meta.url)), data=process.env.STUDIO_DATA_DIR||path.join(root,'data');
await fs.mkdir(path.join(data,'bins'),{recursive:true});
const token=randomBytes(24).toString('hex');
const hosted=await homeworldStore(data);
let pendingDrive;
function refreshDrive(){if(!process.env.STUDIO_DRIVE_URL)return;return pendingDrive??=(fetchDriveZip(process.env.STUDIO_DRIVE_URL).then(zip=>hosted.open(zip)).finally(()=>{pendingDrive=null;}));}
const visibleLibrary=()=>hosted.library(library,hosted.catalog(catalog));
let catalog=[], library=[], job=null, scanned=null, port;
try{catalog=JSON.parse(await fs.readFile(path.join(data,'catalog.json'),'utf8'));}catch{}
catalog=enrichCatalog(catalog);
try{library=JSON.parse(await fs.readFile(path.join(data,'library.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
async function saveLibrary(){await fs.writeFile(path.join(data,'library.tmp'),JSON.stringify(library,null,2));await fs.rename(path.join(data,'library.tmp'),path.join(data,'library.json'));}
let sync={lastSuccess:null,lastError:null,images:null},refreshing=null;
try{sync=JSON.parse(await fs.readFile(path.join(data,'sync.json'),'utf8'));}catch{}
async function refresh(){
  if(refreshing)return refreshing;
  refreshing=(async()=>{try{
    const r=await fetch('https://amiiboapi.org/api/amiibo/?showusage',{signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error(`Metadata service returned ${r.status}`);
    const merged=enrichCatalog(mergeCatalog(catalog,(await r.json()).amiibo));
    await atomicJson(path.join(data,'catalog.json'),merged);catalog=merged;
    sync.images=null;sync.lastSuccess=new Date().toISOString();sync.lastError=null;
    await atomicJson(path.join(data,'sync.json'),sync);return {count:catalog.length,...sync};
  }catch(e){sync.lastError=e.message;await atomicJson(path.join(data,'sync.json'),sync);throw e;}
  finally{refreshing=null;}})();return refreshing;
}
function hardware(action,extra={}) {
  if(job?.state==='running')throw new Error('Reader is busy.');
  const reportJob=action!=='devices';
  if(reportJob)job={state:'running',action,progress:'Connecting to reader',percent:0};
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./hardware.mjs',import.meta.url),{workerData:{action,backupDir:path.join(data,'backups'),...extra}});
    let settled=false;
    const timeout=setTimeout(()=>{worker.terminate();finish(new Error('Hardware operation timed out. If writing had started, tag contents may be incomplete.'));},180000);
    function finish(error,result){if(settled)return;settled=true;clearTimeout(timeout);if(reportJob)job={...job,state:error?'error':'done',error:error?.message,result};if(error)reject(error);else resolve(result);}
    worker.on('message',m=>{if(m.done)finish(m.error?new Error(m.error):null,m.result);else Object.assign(job,m);});
    worker.on('error',e=>finish(e));worker.on('exit',code=>{if(!settled)finish(new Error(`Reader process exited (${code}).`));});
  });
}
async function body(req){const chunks=[];let n=0;for await(const chunk of req){n+=chunk.length;if(n>1500000)throw new Error('Request too large');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString()||'{}');}
const types={'.svg':'image/svg+xml','.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
  const send=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  try{
    if(req.headers.host!==`127.0.0.1:${port}`){send({error:'Invalid host'},403);return;}
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' https://raw.githubusercontent.com; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'");
    const url=new URL(req.url,`http://127.0.0.1:${port}`);
    if(req.method==='GET'&&url.pathname==='/api/health'){send({app:'powertag-studio',root,pid:process.pid});return;}
    if(req.method==='GET'&&url.pathname==='/api/homeworld'){send({revision:hosted.revision+(sync.lastSuccess||'')});return;}
    if(req.method==='GET'&&url.pathname==='/api/state'){send({token,catalog:hosted.catalog(catalog),library:visibleLibrary(),job,scanned,sync,revision:hosted.revision+(sync.lastSuccess||'')});return;}
    if(req.method==='GET'&&/^\/images\/(?:[0-9a-f]{16}|announced-oot-(?:link|zelda))\.png$/i.test(url.pathname)){
      try{const bytes=await fs.readFile(path.join(data,'images',path.basename(url.pathname)));res.setHeader('Content-Type',imageType(bytes));res.setHeader('Cache-Control','public, max-age=86400');res.end(bytes);}catch{send({error:'Image not cached yet'},404);}return;
    }
    if(req.method==='GET'&&url.pathname==='/api/job'){send({job});return;}
    if(req.method==='POST'){
      if(req.headers['x-app-token']!==token||req.headers.origin!==`http://127.0.0.1:${port}`){send({error:'Invalid local session'},403);return;}
      if(url.pathname==='/api/open-library'){
        const chunks=[];let n=0;
        for await(const part of req){if((n+=part.length)>8388608)throw Error('Library exceeds 8 MiB');chunks.push(part);}
        await hosted.open(Buffer.concat(chunks));send({opened:true});return;
      }
      const input=await body(req);
      if(url.pathname==='/api/refresh'){await Promise.all([hosted.refresh(),refreshDrive()]);await refresh();send({revision:hosted.revision+(sync.lastSuccess||'')});return;}
      if(url.pathname==='/api/import'){
        const results=[];
        if(!Array.isArray(input.files)||input.files.length>500)throw new Error('Import up to 500 files at once.');
        for(const file of input.files){try{
          if(typeof file.name!=='string'||!file.name.toLowerCase().endsWith('.bin')||typeof file.base64!=='string')throw new Error('Choose a BIN file');
          const bytes=Buffer.from(file.base64,'base64'),info=inspectBin(bytes);
          if(hosted.bytes(info.id)||library.some(x=>x.id===info.id)){results.push({name:file.name,status:'duplicate'});continue;}
          const entry={...info,name:path.basename(file.name).slice(0,180),importedAt:new Date().toISOString()};
          await fs.writeFile(path.join(data,'bins',`${info.id}.bin`),bytes,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
          library.push(entry);results.push({name:entry.name,status:'imported'});
        }catch(e){results.push({name:file.name,error:e.message});}}
        await saveLibrary();send({results,library:visibleLibrary()});return;
      }
      if(url.pathname==='/api/remove'){if(hosted.bytes(input.id))throw Error('This BIN is part of a library ZIP. Replace the ZIP to change it.');library=library.filter(x=>x.id!==input.id);await saveLibrary();send({library:visibleLibrary()});return;}
      if(url.pathname==='/api/devices'){send(await hardware('devices'));return;}
      if(url.pathname==='/api/scan'){scanned=null;scanned=await hardware('scan');send(scanned);return;}
      if(url.pathname==='/api/backup'){send(await hardware('backup'));return;}
      if(url.pathname==='/api/write'){
        const item=visibleLibrary().find(x=>x.id===input.id);if(!item?.writable)throw new Error('Select an imported full raw BIN. 532-byte files are browse-only.');
        if(!scanned?.powerTag||input.uid!==scanned.uid||input.confirm!==true)throw new Error('Scan a PowerTag and confirm the replacement first.');
        const bytes=hosted.bytes(item.id)??await fs.readFile(path.join(data,'bins',`${item.id}.bin`));
        hardware('write',{bytes,uid:scanned.uid,allowIdentityReuse:input.allowIdentityReuse===true}).catch(()=>{});scanned=null;send({started:true});return;
      }
      send({error:'Unknown action'},404);return;
    }
    if(req.method!=='GET'){send({error:'Method not allowed'},405);return;}
    const files={'/garden-scout.svg':'../shared/garden-scout.svg','/':'public/index.html','/app.js':'public/app.js','/style.css':'public/style.css','/icons.js':'node_modules/lucide/dist/umd/lucide.js'};
    if(!files[url.pathname]){send({error:'Not found'},404);return;}
    const file=path.join(root,files[url.pathname]);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));
  }catch(e){send({error:e.message},400);}
});
for(let candidate=4340;candidate<4360;candidate++){
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(candidate,'127.0.0.1',resolve);});port=candidate;break;}catch(e){if(e.code!=='EADDRINUSE')throw e;}
}
if(!port)throw new Error('No available local port');
console.log(`PowerTag Studio: http://127.0.0.1:${port}`);
await fs.writeFile(path.join(data,'server.json'),JSON.stringify({port,pid:process.pid}));
async function autoRefresh(){if(!sync.lastSuccess||Date.now()-Date.parse(sync.lastSuccess)>=86400000||sync.images?.failed?.length)await refresh().catch(e=>console.error('Catalog:',e.message));}
if(process.env.POWERTAG_OFFLINE!=='1'){
  const checkHosted=()=>hosted.refresh().catch(e=>console.error('Homeworld sync:',e.message));
  checkHosted();
  if(process.env.STUDIO_DRIVE_URL){const check=()=>refreshDrive().catch(e=>console.error('Drive:',e.message));check();setInterval(check,300000).unref();}
  setInterval(checkHosted,300000).unref();
  autoRefresh();
  setInterval(autoRefresh,3600000).unref();
}
