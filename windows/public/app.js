const $=id=>document.getElementById(id);
let state={catalog:[],library:[]}, selected=null, mode='all',limit=60,busy=false,writeId=null;
const platforms={games3DS:'Nintendo 3DS',gamesSwitch:'Nintendo Switch',gamesSwitch2:'Nintendo Switch 2',gamesWiiU:'Wii U'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons=()=>lucide.createIcons();
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,10000);}
async function api(route,input={}){if(route==='write')input.allowIdentityReuse=$('reuse-identities').checked;const response=await fetch(`/api/${route}`,{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':state.token},body:JSON.stringify(input)});const result=await response.json();if(!response.ok)throw new Error(result.error||'Request failed');return result;}
function own(a){return state.library.filter(f=>f.amiiboId===a.head+a.tail);}
function games(a){return Object.entries(platforms).flatMap(([key,label])=>(a[key]||[]).map(g=>({...g,platform:label,key})));}
function image(a,cls=''){if(a.head+a.tail==='f000000000000001')return '<img src="/garden-scout.svg" alt="Fictional seedling figure">';return a.image?`<img class="${cls}" src="/images/${esc(a.head+a.tail)}.png" alt="${esc(a.name)}" loading="lazy">`:'<i data-lucide="image-off"></i>';}
function entries(){const result=[...state.catalog];for(const f of state.library)if(!result.some(a=>a.head+a.tail===f.amiiboId))result.push({head:f.amiiboId.slice(0,8),tail:f.amiiboId.slice(8),name:f.name,amiiboSeries:'Unidentified BIN',type:'Unknown'});return result;}
function fillGames(){const current=$('game').value;const names=[...new Set(state.catalog.flatMap(games).filter(g=>!$('platform').value||g.key===$('platform').value).map(g=>g.gameName))].sort();$('game').innerHTML='<option value="">All games</option>'+names.map(g=>`<option>${esc(g)}</option>`).join('');if(names.includes(current))$('game').value=current;}
function render(){
  const search=$('search').value.toLowerCase(),game=$('game').value,platform=$('platform').value;
  const matching=entries().filter(a=>`${a.name} ${a.character} ${a.amiiboSeries} ${a.gameSeries}`.toLowerCase().includes(search)&&(!game&&!platform||games(a).some(g=>(!game||g.gameName===game)&&(!platform||g.key===platform)))).sort((a,b)=>a.name.localeCompare(b.name));
  const withBins=matching.filter(a=>own(a).length).length;
  const items=matching.filter(a=>mode==='all'||(mode==='mine'?own(a).length>0:own(a).length===0));
  for(const id of ['all','mine','missing']){$(id).classList.toggle('active',mode===id);$(id).setAttribute('aria-pressed',String(mode===id));}
  $('total').textContent=matching.length;$('owned').textContent=withBins;$('missing-count').textContent=matching.length-withBins;$('count').textContent=`${items.length} amiibo · ${state.library.length} imported files`;
  $('grid').innerHTML=items.slice(0,limit).map(a=>{const n=own(a).length;return `<button class="amiibo ${selected===a.head+a.tail?'selected':''}" data-id="${esc(a.head+a.tail)}"><span class="art">${image(a)}</span><strong>${esc(a.name)}</strong><small>${esc(a.amiiboSeries)}</small><span class="bin-status ${n?'available':'missing'}"><i data-lucide="${n?'file-check-2':'file-x-2'}"></i>${n?`${n} BIN${n===1?'':'s'}`:'No BIN'}</span></button>`;}).join('')||'<div class="empty"><i data-lucide="folder-open"></i><h2>No matching amiibo</h2></div>';
  $('more').hidden=items.length<=limit;renderDetail();icons();
}
function renderDetail(){
  const a=entries().find(a=>a.head+a.tail===selected);if(!a)return;
  const files=own(a),available=games(a).filter(g=>(!$('game').value||g.gameName===$('game').value)&&(!$('platform').value||g.key===$('platform').value));
  $('detail').innerHTML=`<div class="detail-art">${image(a)}</div><h2>${esc(a.name)}</h2><p>${esc(a.amiiboSeries)} · ${esc(a.type)}</p><h3>Imported files</h3>${files.length?`<select id="bin-choice" aria-label="Imported BIN">${files.map(f=>`<option value="${f.id}">${esc(f.name)} (${f.size} bytes)</option>`).join('')}</select><div id="file-meta" class="file-meta"></div><button id="write" class="write"><i data-lucide="radio"></i>Write PowerTag</button><button id="remove" class="secondary write"><i data-lucide="archive"></i>Remove from library</button>`:'<p class="note">No BIN imported for this amiibo.</p>'}<h3>Game rewards <span class="note">${available.length}</span></h3>${available.map(g=>`<article class="reward"><div class="platform">${esc(g.platform)}</div><strong>${esc(g.gameName)}</strong>${(g.amiiboUsage||[]).map(u=>`<p>${esc(u.Usage)}</p>${u.write?'<span class="note">This game can save data to the tag.</span>':''}`).join('')}</article>`).join('')||'<p class="note">No usage information listed for this selection.</p>'}<p class="note">Metadata: AmiiboAPI.org. Coverage may be incomplete.</p>`;
  $('detail').querySelectorAll('.reward').forEach((element,index)=>rewardSources(element,available[index]));
  if(files.length){$('bin-choice').onchange=updateFile;$('write').onclick=confirmWrite;$('remove').onclick=async()=>{try{const r=await api('remove',{id:$('bin-choice').value});state.library=r.library;render();toast('Removed from library. Original and stored BIN files retained.');}catch(e){toast(e.message);}};updateFile();}
}
function rewardSources(element,game){
  for(const source of game.rewardSources||[]){
    if(!/^https:\/\//i.test(source.url))continue;
    const link=document.createElement('a');link.href=source.url;link.textContent=source.title||'Reward source';link.target='_blank';link.rel='noopener noreferrer';link.className='reward-source';element.append(link);
  }
}
function updateFile(){const f=state.library.find(f=>f.id===$('bin-choice')?.value);if(!f)return;$('remove').hidden=!!f.homeworld;$('file-meta').textContent=f.writable?(f.homeworld?'Library ZIP':'Local import')+' · authentication required before writing':'532-byte dump · browse-only; full 540/572-byte BIN needed to write';$('write').disabled=busy||!f.writable||!state.scanned?.powerTag;}
function renderReader(){const t=state.scanned;$('tag').textContent=t?`${t.powerTag?'PowerTag recognized':'Other NFC tag (read-only)'} · ${t.uid}${t.powerTag?` · Mobile Lab: ${t.mobileCompatible?'table match':'migration needed'}`:''}`:'No tag scanned';$('scan').disabled=busy;$('backup').disabled=busy||!t;updateFile();}
async function scan(){busy=true;renderReader();$('hardware-message').textContent='Checking reader...';try{const d=await api('devices');$('connection').textContent=d.connected?'Connected':'Not connected';$('connection').classList.toggle('online',d.connected);state.scanned=null;if(d.connected){state.scanned=await api('scan');$('hardware-message').textContent='Tag scanned. No data changed.';}else $('hardware-message').textContent='Connect the PowerSaves USB reader.';}catch(e){state.scanned=null;$('hardware-message').textContent=e.message;}finally{busy=false;renderReader();}}
function confirmWrite(){writeId=$('bin-choice').value;const a=entries().find(a=>a.head+a.tail===selected);$('reuse-identities').checked=false;$('confirm-text').textContent=`Write ${a.name} to PowerTag ${state.scanned.uid}?`;$('confirm').showModal();}
$('cancel').onclick=()=>$('confirm').close();
$('confirm-write').onclick=async()=>{const uid=state.scanned?.uid;$('confirm').close();busy=true;renderReader();try{await api('write',{id:writeId,uid,confirm:true});state.scanned=null;$('progress').hidden=false;const poll=async()=>{try{const {job}=await (await fetch('/api/job')).json();$('hardware-message').textContent=job.error||job.progress;$('progress').value=job.percent||0;if(job.state==='running'){setTimeout(poll,350);return;}busy=false;$('progress').hidden=true;renderReader();if(job.state==='done'){$('hardware-message').textContent=`Written and verified (${job.result.verifiedBytes} readable bytes). Password pages not verified. Backup: ${job.result.backup}`;toast('Write verified. Scan again to read the current tag.');}else toast(job.error);}catch(e){busy=false;renderReader();toast(`Status unavailable: ${e.message}. Check the tag before writing again.`);}};poll();}catch(e){busy=false;renderReader();toast(e.message);}};
$('backup').onclick=async()=>{busy=true;renderReader();try{const r=await api('backup');$('hardware-message').textContent=`Backup saved: ${r.backup}`;toast('Tag backed up.');}catch(e){toast(e.message);}finally{busy=false;renderReader();}};
$('scan').onclick=scan;
$('import').onclick=()=>$('files').click();
$('files').onchange=async()=>{const picked=[...$('files').files];$('import').disabled=true;try{const files=[];for(const f of picked){if(![532,540,572].includes(f.size)){toast(`${f.name}: unsupported size (${f.size} bytes)`);continue;}const bytes=new Uint8Array(await f.arrayBuffer());files.push({name:f.name,base64:btoa(String.fromCharCode(...bytes))});}if(files.length){const r=await api('import',{files});state.library=r.library;toast(r.results.map(f=>`${f.name}: ${f.error||f.status}`).join('\n'));mode='mine';$('mine').classList.add('active');$('all').classList.remove('active');limit=60;render();}}catch(e){toast(e.message);}finally{$('files').value='';$('import').disabled=false;}};
$('refresh').onclick=async()=>{$('refresh').disabled=true;try{await api('refresh');await load();toast('Catalog updated.');}catch(e){toast(e.message);}finally{$('refresh').disabled=false;}};
for(const id of ['search','game'])$(id).addEventListener(id==='search'?'input':'change',()=>{limit=60;render();});
$('platform').onchange=()=>{fillGames();limit=60;render();};
for(const id of ['all','mine','missing'])$(id).onclick=()=>{mode=id;limit=60;render();};
$('more').onclick=()=>{limit+=60;render();};
$('grid').onclick=e=>{const card=e.target.closest('[data-id]');if(card){selected=card.dataset.id;render();}};
document.addEventListener('error',e=>{
  const img=e.target;if(img.tagName!=='IMG')return;
  const key=new URL(img.src).pathname.match(/^\/images\/([0-9a-f]{16})\.png$/i)?.[1];
  const remote=key && state.catalog.find(a=>a.head+a.tail===key)?.image;
  if(!img.dataset.fallback && typeof remote==='string' && remote.startsWith('https://raw.githubusercontent.com/')){
    img.dataset.fallback='1';img.src=remote;return;
  }
  const label=document.createElement('span');label.textContent='Image unavailable';label.className='note';img.replaceWith(label);
},true);
async function load(){state=await(await fetch('/api/state')).json();fillGames();render();renderReader();}
$('open-library').onclick=()=>$('archive').click();
$('archive').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{if(file.size>8388608)throw Error('Library exceeds 8 MiB');
    const r=await fetch('/api/open-library',{method:'POST',headers:{'X-App-Token':state.token},body:file});
    if(!r.ok)throw Error((await r.json()).error);await load();toast('Library opened.');
  }catch(error){toast(error.message);}
};
let checkingConnection=false;
async function refreshConnection(){
  if(busy||checkingConnection||document.hidden)return;
  checkingConnection=true;
  try{const d=await api('devices');$('connection').textContent=d.connected?'Connected':'Not connected';$('connection').classList.toggle('online',d.connected);if(!d.connected){state.scanned=null;renderReader();}}
  catch(e){if(!e.message.includes('busy')){$('connection').textContent='Check failed';$('connection').classList.remove('online');}}
  finally{checkingConnection=false;}
}
try{await load();await refreshConnection();}catch(e){toast(e.message);}icons();
setInterval(refreshConnection,5000);
async function checkCatalogChange(){
  if(document.hidden||busy||document.querySelector('dialog[open]'))return;
  try{
    const {revision}=await (await fetch('/api/homeworld')).json();
    if(revision!==state.revision&&!busy&&!document.querySelector('dialog[open]'))await load();
  }catch{/* Retry when the local server is reachable. */}
}
setInterval(checkCatalogChange,15000);
document.addEventListener('visibilitychange',checkCatalogChange);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshConnection();});
