import * as cryptoModule from 'maboii';
import { hex, inspectBin } from './library.mjs';
import { nextIdentity, requireDestinationEntry } from '../../shared/powertag-identity.mjs';
const maboii = cryptoModule.loadMasterKeys ? cryptoModule : cryptoModule.default;
const POWER_SIG = '213c65444901602985e9f6b50cacb9c8ca3c4bcd13142711ff571cf01e66bd6f';
const same = (a,b) => hex(a) === hex(b);
const uidOf = h => [h[0],h[1],h[2],h[4],h[5],h[6],h[7]];
const password = u => [0xaa^u[1]^u[3],0x55^u[2]^u[4],0xaa^u[3]^u[5],0x55^u[4]^u[6]];
export function loadKeys(bytes) {
  if (bytes.length !== 160) throw Error('Import a combined 160-byte retail key file.');
  for (const offset of [0,80]) if (!bytes.slice(offset+16,offset+30).includes(0) || bytes[offset+31] > 16) throw Error('Invalid key file structure.');
  const keys = maboii.loadMasterKeys([...bytes]);
  if (!keys) throw Error('Invalid key file.');
  return keys;
}
export function clearKeys(keys) {
  if (keys) for (const key of [keys.data,keys.tag]) for (const value of Object.values(key)) if (Array.isArray(value)) value.fill(0);
}
export function prepare(data, keys, header) {
  inspectBin(data);
  if (!keys) throw Error('Import your retail key file first.');
  const padded = new Uint8Array(540); padded.set(data.subarray(0,540));
  const decrypted = maboii.unpack(keys, [...padded]);
  padded.fill(0);
  if (!decrypted.result) { decrypted.unpacked.fill(0); throw Error('BIN authentication failed. Check the key file and BIN.'); }
  const plain = decrypted.unpacked;
  plain.splice(468,8,...header.slice(0,8)); plain[0] = header[8];
  const packed = Uint8Array.from(maboii.pack(keys, plain));
  plain.fill(0);
  return packed;
}
export class TagWriter {
  constructor(exchange, progress = () => {}) { this.exchange = exchange; this.progress = progress; this.mutated = false; }
  async tx(command) { return Uint8Array.from(await this.exchange(command)); }
  async read(page) { const data = await this.tx([0x30,page]); if (data.length !== 16) throw Error('Unexpected NFC read response.'); return data; }
  async write(page, bytes) {
    this.mutated = true;
    const result = await this.tx([0xa2,page,...bytes]);
    if (result.length !== 1 || (result[0] & 15) !== 10) throw Error(`Tag rejected page ${page}. Do not retry automatically.`);
  }
  async identify() {
    const signature = await this.tx([0x3c,0]);
    const header = await this.read(0);
    if (hex(signature) === POWER_SIG) return { type:'PowerTag', header, uid:hex(uidOf(header)), writable:true };
    const version = await this.tx([0x60]);
    if (hex(version) !== '0004040201001103' || header[0] !== 4) throw Error('Unsupported tag. Only NTAG215 and Datel PowerTag are supported.');
    const config = await this.read(130);
    const locked = header[10] !== 0 || header[11] !== 0 || config.slice(0,3).some(b=>b!==0) || config[7] !== 255 || (config[8] & 0xc0) !== 0;
    return {type:'NTAG215', header, uid:hex(uidOf(header)), writable:!locked};
  }
  async backup() {
    const data = new Uint8Array(540);
    for(let p=0;p<=132;p+=4) data.set((await this.read(p)).subarray(0,Math.min(16,540-p*4)),p*4);
    return data;
  }
  async verify(start,end,data) {
    for(let p=start;p<=end;p+=4) {
      const read = await this.read(p), n = Math.min(4,end-p+1)*4;
      if (!same(read.subarray(0,n),data.subarray(p*4,p*4+n))) throw Error(`Read-back mismatch at page ${p}. Write not verified.`);
    }
  }
  async program(source,keys,table,expectedType,{ allowPermanent = false, allowIdentityReuse = false, onBackup = () => {} } = {}) {
    this.mutated = false;
    const tag = await this.identify();
    if (tag.type !== expectedType) throw Error(`Expected ${expectedType}; scanned ${tag.type}. Nothing written.`);
    if (!tag.writable) throw Error('This NTAG215 is locked or protected. Use a blank NTAG215.');
    if (tag.type === 'NTAG215' && !allowPermanent) throw Error('Permanent locking must be confirmed first.');
    if(tag.type==='PowerTag'&&!table)throw Error('Import a PowerTag key table before writing.');
    const destination=tag.type==='PowerTag'?nextIdentity(tag.header,table,{allowIdentityReuse}).header:tag.header;
    const data = prepare(source,keys,destination);
    try {
      if(tag.type==='PowerTag')requireDestinationEntry(table,data);
      const backup = await this.backup();
      if (tag.type === 'NTAG215') {
        const user = backup.subarray(16,520);
        const empty = user.every(x=>x===0) || (user[0]===3 && user[1]===0 && user[2]===254 && user.subarray(3).every(x=>x===0));
        if (!empty) { backup.fill(0); throw Error('Tag contains existing data. Use a blank NTAG215.'); }
      }
      onBackup(backup);
      if (tag.type === 'PowerTag') {
        const keyId = hex(uidOf(tag.header).map(b=>b&0xfe)).toUpperCase();
        const page10 = await this.read(16), pageKey = hex([page10[0],page10[3]]).toUpperCase();
        const encoded = table?.[keyId]?.[pageKey];
        if (typeof encoded !== 'string') throw Error(table?'The loaded PowerTag key table has no matching entry for this tag. Nothing was written.':'Import a PowerTag key table containing this tag before writing.');
        const suffix = Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
        if (suffix.length !== 8) throw Error('Invalid PowerTag key-table entry.');
        this.mutated = true;
        await this.tx([0xa0,0]);
        await this.tx([...new Array(8).fill(255),...suffix]);
        if (tag.header[0] !== 255 || tag.header[1] !== 255) {
          const ack = await this.tx([0x1b,...password(uidOf(tag.header))]);
          if (!same(ack,[128,128])) throw Error('PowerTag authentication failed.');
        }
        await this.write(134,[0,0,0,0]);
        for(let p=1;p<=132;p++){await this.write(p,data.subarray(p*4,p*4+4));this.progress(Math.round(p/132*80));}
        await this.write(133,[0,0,0,0]);
        await this.write(0,data.subarray(0,4)); await this.write(0,data.subarray(0,4));
        await this.verify(0,132,data);
      } else {
        for(let p=3;p<=129;p++){await this.write(p,data.subarray(p*4,p*4+4));this.progress(Math.round((p-2)/127*75));}
        await this.verify(3,129,data);
        await this.write(134,[128,128,0,0]); await this.write(133,password(uidOf(tag.header)));
        const ack = await this.tx([0x1b,...password(uidOf(tag.header))]);
        if (!same(ack,[128,128])) throw Error('Password verification failed; tag has not been permanently locked.');
        await this.write(130,[1,0,15,0]); await this.write(131,[0,0,0,4]); await this.write(132,[95,0,0,0]);
        await this.write(2,[tag.header[8],tag.header[9],15,224]);
        await this.verify(3,129,data);
        const header = await this.read(0), config = await this.read(130);
        if (header[10]!==15 || header[11]!==224 || !same(config.subarray(0,12),[1,0,15,0,0,0,0,4,95,0,0,0])) throw Error('Final lock verification failed.');
      }
      this.progress(100);
      return tag;
    } finally { data.fill(0); }
  }
}
