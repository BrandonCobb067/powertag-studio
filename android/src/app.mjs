import './style.css';
import { watchCatalog, watchHomeworld, applyHomeworld } from './catalog-updates.mjs';
import { enrichCatalog } from '../../shared/amiibo-rewards.mjs';
import { createIcons, ScanLine, Settings2, Scan, CloudDownload, Search, FileCheck2, FileX2, X, FolderOpen, LogOut, KeyRound, FileKey, Eraser, Nfc } from 'lucide';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { loadArchive, clearLibrary, driveUrl, excluded, digest } from './library.mjs';
import { TagWriter, loadKeys, clearKeys } from './writer.mjs';
import { bundledRetailKeys, hasBundledRetailKey } from './bundled-retail.mjs';
import { initialDriveLink } from './drive-settings.mjs';
import { hasBundledPowerTagTable, loadBundledPowerTagTable } from './bundled-powertag.mjs';
import { parsePowerTagTable } from './powertag-table.mjs';
const Bridge = registerPlugin('StudioNfc');
const $ = id => document.getElementById(id);
const escape = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels = {games3DS:'Nintendo 3DS',gamesSwitch:'Nintendo Switch',gamesSwitch2:'Nintendo Switch 2',gamesWiiU:'Wii U'};
let catalog=[],files=[],keys=bundledRetailKeys(),table=null,selected=null,tab='all',limit=60,busy=false,available=false,backup=null,sessionEpoch=0;
const bundledRetailLabel=Capacitor.getPlatform()==='ios'?'included in this app':'included in this APK';
let retailSource=hasBundledRetailKey?bundledRetailLabel:'not loaded';
let defaultPowerTagTable=null,tableSource='not loaded';
let loadingLibrary=false;
const id = a => a.head+a.tail;
const owns = a => files.filter(f=>f.amiiboId===id(a));
const games = a => Object.keys(labels).flatMap(p=>(a[p]||[]).map(g=>({...g,platform:p})));
const iconify = () => createIcons({icons:{ScanLine,Settings2,Scan,CloudDownload,Search,FileCheck2,FileX2,X,FolderOpen,LogOut,KeyRound,FileKey,Eraser,Nfc}});
const notice = message => { $('notice').hidden=false; $('notice').querySelector('span').textContent=message; };
const safe = fn => async (...args) => { try { await fn(...args); } catch(e) { notice(e.message || 'Operation failed.'); } };
function setStatus() {
  $('library-status').textContent=loadingLibrary?'Downloading and checking library...':files.length?`${files.length.toLocaleString()} BIN files loaded for this session`:'No BINs loaded';
  $('key-status').textContent=`Retail keys: ${keys?retailSource:'not loaded'} | PowerTag keys: ${table?tableSource:'not loaded'}`;
  $('key-note').textContent=hasBundledPowerTagTable?'Personal build: retail keys and the PowerTag table are included. Keep this app package private. Session data stays in memory until cleared or the app closes.':hasBundledRetailKey?'Personal build: retail keys are included. Keep this app package private. Session data stays in memory until cleared or the app closes.':'Keys are not included. Imported keys and BINs stay in memory until cleared or the app closes.';
  $('reload').disabled=busy || !$('drive-link').value.trim();
  $('connect').disabled=busy;
  $('open-zip').disabled=busy;
  $('scan').disabled=busy || !available;
}
function clearSession() {
  loadedLibraryHash='';archiveRows=[];showCatalog(baseRows);
  sessionEpoch++; clearLibrary(files); files=[]; clearKeys(keys);keys=bundledRetailKeys();table=defaultPowerTagTable;
  retailSource=hasBundledRetailKey?bundledRetailLabel:'not loaded';
  tableSource=defaultPowerTagTable?bundledRetailLabel:'not loaded';
  if(backup) backup.fill(0);backup=null;
  setStatus(); render();
}
function matches(a) {
  const q=$('search').value.toLowerCase().trim(), p=$('platform').value,g=$('game').value;
  return (!q||[a.name,a.character,a.amiiboSeries,a.gameSeries].join(' ').toLowerCase().includes(q))&&(!p||games(a).some(x=>x.platform===p))&&(!g||games(a).some(x=>x.gameName===g&&(!p||x.platform===p)));
}
function render() {
  const found=catalog.filter(matches),have=found.filter(a=>owns(a).length);
  $('total').textContent=found.length;$('owned').textContent=have.length;$('missing-count').textContent=found.length-have.length;
  $('count').textContent=`${catalog.length.toLocaleString()} amiibo · ${files.length.toLocaleString()} BINs in session`;
  const list=found.filter(a=>tab==='all'||(tab==='has'?owns(a).length:!owns(a).length));
  $('grid').innerHTML=list.slice(0,limit).map(a=>{const n=owns(a).length;return `<button class="amiibo ${selected===id(a)?'selected':''}" data-id="${id(a)}" aria-label="${escape(a.name)}, ${n?'BIN available':'no BIN'}"><div class="art"><img loading="lazy" src="/images/${id(a)}.png" alt="${escape(a.name)}"></div><strong>${escape(a.name)}</strong><small>${escape(a.amiiboSeries)}</small><span class="bin-status ${n?'available':'missing'}"><i data-lucide="${n?'file-check-2':'file-x-2'}"></i>${excluded(a)?'Excluded':n?'Has BIN':'No BIN'}</span></button>`;}).join('')||'<div class="empty">No matching amiibo</div>';
  $('more').hidden=list.length<=limit; detail();iconify();
}
function detail() {
  const a=catalog.find(a=>id(a)===selected); if(!a)return;
  const own=owns(a),p=$('platform').value,g=$('game').value,previousBin=$('bin-choice')?.value;
  $('detail').innerHTML=`<div class="detail-art"><img src="/images/${id(a)}.png" alt="${escape(a.name)}"></div><h2>${escape(a.name)}</h2><p>${escape(a.amiiboSeries)} · ${escape(a.type)}</p><select id="bin-choice" aria-label="BIN file">${own.length?own.map(f=>`<option value="${f.id}">${escape(f.name)}</option>`).join(''):'<option>No BIN available</option>'}</select><button id="write" class="write" ${!own.length||!keys||!available||busy||excluded(a)?'disabled':''}><i data-lucide="nfc"></i>Write tag</button><p class="note">${excluded(a)?'Kirby Air Riders is excluded.':!available?'NFC writing is unavailable on this device.':!own.length?'Load a library containing this amiibo.':!keys?'Retail keys are required.':'NFC writing is experimental.'}</p><h3>Game rewards</h3>${games(a).filter(x=>(!p||p===x.platform)&&(!g||g===x.gameName)).map(x=>`<div class="reward"><div class="platform">${labels[x.platform]}</div><strong>${escape(x.gameName)}</strong>${(x.amiiboUsage||[]).map(u=>`<p>${escape(u.Usage)}</p>`).join('')}</div>`).join('')||'<p>No game reward data available.</p>'}`;
  const rewardGames=games(a).filter(x=>(!p||p===x.platform)&&(!g||g===x.gameName));
  $('detail').querySelectorAll('.reward').forEach((element,index)=>rewardSources(element,rewardGames[index]));
  if(own.some(f=>f.id===previousBin))$('bin-choice').value=previousBin;
  $('write').onclick=()=>{ $('confirm-text').textContent=`${a.name} will be written from the selected BIN.`;$('ack').checked=false;$('start-write').disabled=true;warning();$('confirm').showModal(); };
}
function rewardSources(element,game){
  for(const source of game.rewardSources||[]){
    if(!/^https:\/\//i.test(source.url))continue;
    const link=document.createElement('a');link.href=source.url;link.textContent=source.title||'Reward source';link.target='_blank';link.rel='noopener noreferrer';link.className='reward-source';element.append(link);
  }
}
function warning(){ const power=$('target').value==='PowerTag';$('reuse-row').hidden=!power;$('reuse-identities').checked=false;$('warning').textContent=!power?'This permanently locks a blank NTAG215 to this amiibo. It cannot be changed to another character.':'Experimental shared identity cycle: 128 serial numbers, shared with Windows Lab. Official PowerSaves and stable Windows writes can break phone compatibility. Real-device and game behavior are not yet verified.';$('ack').checked=false;$('start-write').disabled=true; }
async function capability(){
  if(!Capacitor.isNativePlatform()){available=false;$('nfc-status').textContent='Browser preview · NFC unavailable';}
  else {const s=await Bridge.availability();available=s.supported&&s.enabled;$('nfc-status').textContent=!s.supported?'NFC not supported':!s.enabled?'NFC is turned off':'NFC ready';}
  setStatus();detail();iconify();
}
let loadedLibraryHash='';
async function acceptZip(bytes,epoch=sessionEpoch,automatic=false,hosted=false){
  let loaded, rows;
  let hash='';
  try{if(hosted)hash=await digest(bytes);loaded=await loadArchive(bytes,catalog, value=>{rows=value;});}finally{bytes.fill(0);}
  if(epoch!==sessionEpoch){clearLibrary(loaded);return false;}
  loadedLibraryHash=hash;clearLibrary(files);files=loaded;archiveRows=rows;showCatalog(baseRows);setStatus();
  if(!automatic)notice(`Loaded ${files.length} BIN files. Contents stay in memory only.`);
  return true;
}
async function connect({automatic=false}={}){
  if(busy)return; const link=$('drive-link').value.trim(),url=driveUrl(link),epoch=sessionEpoch;
  if(!Capacitor.isNativePlatform())throw Error('Drive loading is available in the installed app. Use Open ZIP for the browser preview.');
  busy=true;loadingLibrary=true;setStatus();detail();iconify();
  try{const {data}=await Bridge.download({url});if(await acceptZip(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),epoch,automatic))localStorage.setItem('driveLink',link);}
  catch(e){if(epoch===sessionEpoch)throw Error(automatic?`Library could not load automatically. ${e.message} Use Reload to retry.`:e.message);}
  finally{busy=false;loadingLibrary=false;setStatus();detail();iconify();}
}
async function nfc(write){
  if(busy)return;
  const source=write?files.find(f=>f.id===$('bin-choice')?.value):null;
  if(write&&(!source||!keys))throw Error('Load the library and keys first.');
  if(write&&$('target').value==='PowerTag'&&!table)throw Error('Import your PowerTag key table first.');
  const expected=$('target').value;
  if($('confirm').open)$('confirm').close();
  busy=true;setStatus();$('progress').value=0;$('activity-title').textContent='Hold tag near your phone';$('activity-message').textContent='Keep the tag still until verification finishes.';$('stop').textContent='Cancel';$('activity').showModal();
  const writer=new TagWriter(async command=>{const r=await Bridge.transceive({data:command});return r.data;},n=>{$('progress').value=n;$('activity-title').textContent=n<80?'Writing tag...':'Verifying tag...';$('stop').textContent='Stop (may leave incomplete tag)';});
  try{
    await Bridge.begin();
    if(write){await writer.program(source.data,keys,table,expected,{allowPermanent:$('ack').checked,allowIdentityReuse:$('reuse-identities').checked,onBackup:data=>{backup?.fill(0);backup=data;}});notice('Write completed and read-back verified. Test the tag on your console.');}
    else{const t=await writer.identify();notice(`${t.type} · ${t.uid}\n${t.writable?'Writable candidate':'Locked or protected; cannot replace character'}`);}
  }catch(e){notice(`${e.message}${writer.mutated?'\nA write was attempted. The tag may be incomplete. Do not assume success or retry automatically.':''}`);}
  finally{await Bridge.end().catch(()=>{});busy=false;$('activity').close();setStatus();detail();iconify();}
}
$('search').oninput=()=>{limit=60;render();};
function updateGames(){const p=$('platform').value;const names=[...new Set(catalog.flatMap(games).filter(g=>!p||g.platform===p).map(g=>g.gameName))].sort();$('game').innerHTML='<option value="">All games</option>'+names.map(n=>`<option>${escape(n)}</option>`).join('');}
$('platform').onchange=()=>{updateGames();limit=60;render();};$('game').onchange=()=>{limit=60;render();};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;limit=60;document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});render();});
$('grid').onclick=e=>{const b=e.target.closest('[data-id]');if(b){selected=b.dataset.id;$('selection').classList.add('open');render();$('close-detail').focus();}};
$('close-detail').onclick=()=>$('selection').classList.remove('open');
$('more').onclick=()=>{limit+=60;render();};
$('settings-open').onclick=()=>$('settings').showModal();$('settings-close').onclick=()=>$('settings').close();
$('drive-link').value=initialDriveLink(localStorage);
$('drive-link').oninput=setStatus;
$('connect').onclick=safe(connect);$('reload').onclick=safe(connect);
$('forget').onclick=()=>{clearSession();localStorage.setItem('driveLink','');$('drive-link').value='';setStatus();};
$('clear-memory').onclick=()=>{clearSession();notice('Session cleared.');};
for(const [button,input] of [['open-zip','zip-file'],['open-keys','key-file'],['open-table','table-file']])$(button).onclick=()=>$(input).click();
$('zip-file').onchange=safe(async e=>{const f=e.target.files[0],epoch=++sessionEpoch;e.target.value='';if(!f)return;if(f.size>8*1024*1024)throw Error('Archive exceeds 8 MB.');await acceptZip(new Uint8Array(await f.arrayBuffer()),epoch);});
$('key-file').onchange=safe(async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size!==160)throw Error('Choose a 160-byte combined retail key file.');const data=new Uint8Array(await f.arrayBuffer());try{const next=loadKeys(data);clearKeys(keys);keys=next;retailSource='loaded';}finally{data.fill(0);}setStatus();detail();iconify();});
$('table-file').onchange=safe(async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>4*1024*1024)throw Error('Key table exceeds 4 MB.');const parsed=parsePowerTagTable(await f.text());table=parsed;tableSource='loaded';setStatus();});
$('target').onchange=warning;$('ack').onchange=()=>$('start-write').disabled=!$('ack').checked;$('cancel').onclick=()=>$('confirm').close();
$('start-write').onclick=safe(()=>nfc(true));$('scan').onclick=safe(()=>nfc(false));
$('stop').onclick=safe(()=>Bridge.end());$('activity').addEventListener('cancel',e=>{e.preventDefault();Bridge.end().catch(()=>{});});
$('dismiss').onclick=()=>$('notice').hidden=true;
document.addEventListener('visibilitychange',()=>{if(document.hidden){Bridge.end().catch(()=>{});}else safe(capability)();});
window.addEventListener('pagehide',()=>Bridge.end().catch(()=>{}));
document.addEventListener('error', event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement)) return;
  const match = new URL(img.src).pathname.match(/^\/images\/([a-f0-9]{16})\.png$/i);
  if (match?.[1]==='f000000000000001') {img.src=new URL('../../shared/garden-scout.svg',import.meta.url).href;return;}
  const unavailable=()=>{const label=document.createElement('span');label.className='note';label.textContent='Image unavailable';img.replaceWith(label);};
  if (!match || img.dataset.remote) {unavailable();return;}
  const remote = catalog.find(row => id(row) === match[1])?.image;
  if (typeof remote === 'string' && remote.startsWith('https://raw.githubusercontent.com/')) {
    img.dataset.remote = '1'; img.src = remote;
  } else unavailable();
}, true);
let baseRows=[], hostedRows=[], archiveRows=[];
function showCatalog(rows) {
  baseRows=rows;
  const currentGame = $('game').value;
  catalog = applyHomeworld(applyHomeworld(enrichCatalog(rows),hostedRows),archiveRows).sort((a,b) => a.name.localeCompare(b.name) || a.amiiboSeries.localeCompare(b.amiiboSeries));
  updateGames();
  if ([...$('game').options].some(option => option.value === currentGame)) $('game').value = currentGame;
  render();
}
try {
  const base = await (await fetch('/catalog.json')).json();
  showCatalog(base);
  void watchCatalog(base, showCatalog).catch(() => {});
  if (Capacitor.getPlatform() === 'android') void watchHomeworld((rows, hash) => {
    hostedRows=rows; showCatalog(baseRows);
  }).catch(() => {});
  try {
    defaultPowerTagTable = await loadBundledPowerTagTable();
    if (!table) { table = defaultPowerTagTable; tableSource = table ? bundledRetailLabel : 'not loaded'; }
  } catch(e) { notice(e.message); }
  await safe(capability)();
  if (Capacitor.isNativePlatform() && $('drive-link').value.trim()) await safe(() => connect({automatic:true}))();
} catch(e) { notice(e.message); }
