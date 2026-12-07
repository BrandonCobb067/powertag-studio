import { createHash } from 'node:crypto';

export function inspectBin(data) {
  if (![532,540,572].includes(data.length)) throw new Error('Expected a raw 532, 540, or 572-byte amiibo BIN. Container and decrypted formats are not supported.');
  if (data[0] !== 4 || data[3] !== (0x88 ^ data[0] ^ data[1] ^ data[2]) || data[8] !== (data[4] ^ data[5] ^ data[6] ^ data[7])) throw new Error('Invalid raw NFC UID/check bytes. This may be a decrypted or unsupported BIN.');
  if (!['f110ffee','e1103e00'].includes(data.subarray(12,16).toString('hex'))) throw new Error('Not a supported raw amiibo dump: header bytes do not match.');
  return { id:createHash('sha256').update(data).digest('hex'), amiiboId:data.subarray(84,92).toString('hex'), size:data.length, writable:data.length>=540, validation:'Structure checked; cryptographic authenticity not checked' };
}

export const POWER_SIGNATURE = '213c65444901602985e9f6b50cacb9c8ca3c4bcd13142711ff571cf01e66bd6f';

// Command order follows malc0mn/amiigo's MIT-licensed STM32F0 driver.
export class Portal {
  constructor(transport) { this.transport=transport; }
  command(code,args=[]) {
    const packet=Buffer.alloc(65,0xcd); packet[0]=0; packet[1]=code; Buffer.from(args).copy(packet,2);
    this.transport.write([...packet]);
    const response=Buffer.from(this.transport.readTimeout(2000));
    if(response.length!==64) throw new Error('USB response missing or unexpected length. Close the official PowerSaves app and reconnect the reader.');
    if(response[0]!==0 || response[1]!==0) {
      const error=new Error(code===0x12 && response[0]===1 && response[1]===2
        ? 'Reader connected, but no readable tag was detected. Place the PowerTag flat in the center and close the official PowerSaves app, then scan again.'
        : `Reader rejected command 0x${code.toString(16)} (${response.subarray(0,2).toString('hex')}).`);
      error.noTag=code===0x12 && response[0]===1 && response[1]===2;
      throw error;
    }
    return response;
  }
  identify() {
    this.command(0x11); this.command(0x10);
    let r;
    for(let attempt=0;attempt<3;attempt++) {
      // Only retry tag discovery; a failed write must never be replayed blindly.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);
      try {r=this.command(0x12);break;}catch(e){if(!e.noTag||attempt===2)throw e;}
    }
    const n=r[4];
    if(![4,7].includes(n)) throw new Error('No supported tag detected. Place one PowerTag on the reader.');
    const uid=r.subarray(5,5+n);
    const signature=this.command(0x21).subarray(2,34).toString('hex');
    return {uid:uid.toString('hex'),powerTag:signature===POWER_SIGNATURE};
  }
  read() {
    const out=Buffer.alloc(540);
    for(let page=0;page<=0x84;page+=4) this.command(0x1c,[page]).subarray(2,18).copy(out,page*4);
    return out;
  }
  stableRead() {
    const a=this.read(), b=this.read();
    if(!a.equals(b)) throw new Error('Repeated tag reads disagree. No write performed.');
    return a;
  }
  write(data,expectedUid,onProgress=()=>{}) {
    if(data.length!==540) throw new Error('Writing requires a complete 540-byte raw dump.');
    const tag=this.identify();
    if(!tag.powerTag) throw new Error('Tag is not a recognized PowerTag. Regular figures/cards cannot be overwritten.');
    if(tag.uid!==expectedUid) throw new Error('Tag changed since the backup was made. Scan again.');
    const page=this.command(0x1c,[0x10]).subarray(2,18);
    const key=this.command(0x30,Buffer.concat([Buffer.from(tag.uid,'hex'),page])).subarray(2,18);
    this.command(0x1e,Buffer.concat([Buffer.from([0]),key])); this.command(0x1b);
    const pages=[0x86,...Array.from({length:0x85},(_,i)=>i+1),0];
    for(let i=0;i<pages.length;i++) {const p=pages[i];this.command(0x1d,Buffer.concat([Buffer.from([p]),data.subarray(p*4,p*4+4)]));onProgress(i+1,pages.length);}
    const actual=this.stableRead();
    // Password/PACK pages are masked by some tags. Verify UID, payload and config, not secret pages.
    if(!actual.subarray(0,532).equals(data.subarray(0,532))) throw new Error('Write finished but readable bytes did not verify. Keep the backup; do not treat this as a successful write.');
    return {verifiedBytes:532,passwordPagesVerified:false};
  }
}
