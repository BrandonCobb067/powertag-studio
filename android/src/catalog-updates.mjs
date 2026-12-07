import { CapacitorHttp } from '@capacitor/core';

const feed = 'https://amiiboapi.org/api/amiibo/?showusage';
const cacheKey = '/saved-catalog-v1';
const day = 86400000;

function merge(base, rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Empty catalog update');
  const byId = new Map(base.map(row => [row.head + row.tail, row]));
  for (const row of rows) {
    if (!row || !/^[0-9a-f]{8}$/i.test(row.head) || !/^[0-9a-f]{8}$/i.test(row.tail) ||
        typeof row.name !== 'string' || typeof row.amiiboSeries !== 'string') throw Error('Invalid amiibo record');
    for (const platform of ['games3DS','gamesSwitch','gamesSwitch2','gamesWiiU']) {
      if (row[platform] != null && (!Array.isArray(row[platform]) || row[platform].some(game =>
        !game || typeof game.gameName !== 'string' || !Array.isArray(game.amiiboUsage) ||
        game.amiiboUsage.some(usage => !usage || typeof usage.Usage !== 'string')))) throw Error('Invalid game record');
    }
    const id = row.head + row.tail;
    byId.set(id, { ...byId.get(id), ...row });
  }
  return [...byId.values()];
}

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

export async function watchHomeworld(apply) {
  const base = import.meta.env.VITE_PUBLIC_CONTENT_BASE;
  if (!base) return;
  const endpoint = new URL('catalog.json', base.replace(/\/?$/, '/'));
  if (endpoint.protocol !== 'https:') return;
  const cache=await caches.open('studio-content-v1');
  const key='/homeworld-catalog-v1';
  function validate(data) {
    if(data?.schema !== 1 || !Array.isArray(data.figures)) throw Error('Unsupported Homeworld catalog');
    return data.figures.length ? merge([],data.figures) : [];
  }
  try { apply(validate(await (await cache.match(key)).json())); } catch {}
  let pending=false, last=0;
  async function check() {
    if(pending || Date.now()-last<60000) return;
    pending=true; last=Date.now();
    try {
      const response=await CapacitorHttp.get({url:endpoint.href,responseType:'json',connectTimeout:6000,readTimeout:15000});
      if(response.status!==200) return;
      const rows=validate(response.data);
      apply(rows,response.data.librarySha256);
      await cache.put(key,new Response(JSON.stringify(response.data)));
    } finally { pending=false; }
  }
  const refresh=()=>check().catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) void refresh();});
  setInterval(()=>{if(!document.hidden) void refresh();},300000);
  await refresh();
}

export async function watchCatalog(base, apply) {
  const cache = await caches.open('studio-catalog-v1');
  let rows = base, checked = 0, pending = false, attempted = 0;
  try {
    const saved = await (await cache.match(cacheKey)).json();
    rows = merge(base, saved.rows);
    apply(rows);
    checked = Number(saved.checked) || 0;
  } catch { /* First launch or invalid cache: the bundled catalog stays available. */ }
  async function refresh() {
    if (pending || Date.now()-checked < day || Date.now()-attempted < 60000) return;
    pending = true;
    attempted = Date.now();
    try {
      const response = await CapacitorHttp.get({ url: feed, responseType: 'json', connectTimeout: 10000, readTimeout: 20000 });
      if (response.status !== 200) throw Error('Catalog temporarily unavailable');
      const next = merge(rows, response.data.amiibo);
      const timestamp = Date.now();
      await cache.put(cacheKey, new Response(JSON.stringify({ rows: next, checked: timestamp })));
      rows = next; checked = timestamp; apply(next);
    } catch { /* Retry on a later foreground event or hourly check. */ }
    finally { pending = false; }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  setInterval(refresh, 3600000);
  await refresh();
}
