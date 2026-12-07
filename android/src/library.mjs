import {catalogFigures} from '../../shared/catalog-format.mjs';
import { unzipSync, strFromU8 } from 'fflate';
export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export const amiiboId = bytes => hex(bytes.subarray(84, 92));
export const excluded = a => /kirby air riders/i.test(a?.amiiboSeries || '');
export const digest = async bytes => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
export function driveUrl(input) {
  const u = new URL(input.trim());
  if (u.protocol !== 'https:' || u.hostname !== 'drive.google.com') throw Error('Enter a Google Drive file sharing link, not a folder.');
  const id = u.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1] || u.searchParams.get('id');
  if (!id || !/^[\w-]{10,200}$/.test(id)) throw Error('This is not a Drive file link.');
  const out = new URL('https://drive.google.com/uc');
  out.searchParams.set('export', 'download'); out.searchParams.set('id', id);
  const resource = u.searchParams.get('resourcekey');
  if (resource) out.searchParams.set('resourcekey', resource);
  return out.href;
}
export function inspectBin(data) {
  if (![532, 540, 572].includes(data.length)) throw Error('BIN must be 532, 540, or 572 bytes.');
  if ((0x88 ^ data[0] ^ data[1] ^ data[2]) !== data[3] || (data[4] ^ data[5] ^ data[6] ^ data[7]) !== data[8]) throw Error('Invalid BIN UID checksum.');
  if (!['f110ffee', 'e1103e00'].includes(hex(data.subarray(12, 16)))) throw Error('Not a supported amiibo BIN.');
  return amiiboId(data);
}
export async function loadArchive(bytes, catalog, onCatalog = () => {}) {
  if (bytes.length > 8 * 1024 * 1024) throw Error('Archive exceeds the 8 MB limit.');
  let count = 0, expanded = 0;
  const files = unzipSync(bytes, { filter: entry => {
    count++; expanded += entry.originalSize;
    if (count > 5000 || expanded > 16 * 1024 * 1024 || entry.originalSize > 4 * 1024 * 1024) throw Error('Archive exceeds safety limits.');
    return entry.name === 'catalog.json' || entry.name === 'manifest.json' || /^bins\/[a-f0-9]{64}\.bin$/.test(entry.name);
  } });
  if (!files['manifest.json']) throw Error('Not a PowerTag Studio library ZIP.');
  const manifest = JSON.parse(strFromU8(files['manifest.json']));
  if (manifest.format !== 'powertag-library' || manifest.version !== 1 || !Array.isArray(manifest.files) || manifest.files.length > 4000) throw Error('Unsupported library format.');
  const overrides = files['catalog.json'] ? catalogFigures(JSON.parse(strFromU8(files['catalog.json']))) : [];
  const blocked = new Set([...catalog,...overrides].filter(excluded).map(a => a.head + a.tail));
  const result = [], seen = new Set();
  for (const f of manifest.files) {
    if (!/^[a-f0-9]{64}$/.test(f.id) || seen.has(f.id)) throw Error('Invalid or duplicate library entry.');
    seen.add(f.id);
    const data = files[`bins/${f.id}.bin`];
    if (!data || data.length !== f.size || await digest(data) !== f.id || inspectBin(data) !== f.amiiboId) throw Error('Library integrity check failed.');
    if (blocked.has(f.amiiboId)) { data.fill(0); continue; }
    result.push({ id: f.id, amiiboId: f.amiiboId, name: String(f.name).slice(0, 240), size: data.length, data });
  }
  onCatalog(overrides);
  return result;
}
export function clearLibrary(files) { for (const f of files) f.data?.fill(0); }
