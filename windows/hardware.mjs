import { parentPort,workerData } from 'node:worker_threads';
import HID from 'node-hid';
import { Portal,inspectBin } from './lib.mjs';
import { writeFileSync,mkdirSync,readFileSync } from 'node:fs';
import { prepareMobileCompatible } from './mobile-crypto.mjs';
import {parsePowerTagTable} from '../android/src/powertag-table.mjs';
import { tableEntry } from '../shared/powertag-identity.mjs';
import path from 'node:path';
let device;
try {
  const devices=HID.devices(0x1c1a,0x03d9);
  if(workerData.action==='devices') parentPort.postMessage({done:true,result:{connected:devices.length>0,count:devices.length}});
  else {
    if(devices.length!==1) throw new Error(devices.length?'More than one reader connected. Connect only one.':'PowerSaves reader not found. Connect its USB cable and close other reader software.');
    device=new HID.HID(devices[0].path);
    const portal=new Portal(device), tag=portal.identify();
    if(workerData.action==='scan') {
      const bytes=portal.stableRead();let info=null;try{info=inspectBin(bytes);}catch{}
      let table={};
      try { table=JSON.parse(readFileSync(new URL('../.private/powertag-keytable.json',import.meta.url),'utf8')); } catch(e) { if(e.code!=='ENOENT')throw e; }
      parentPort.postMessage({done:true,result:{...tag,amiiboId:info?.amiiboId||null,mobileCompatible:tag.powerTag&&!!tableEntry(table,bytes)}});
    } else if(workerData.action==='write'||workerData.action==='backup') {
      if(workerData.action==='write'&&!tag.powerTag) throw new Error('Only a recognized PowerTag can be written.');
      if(workerData.action==='write'&&tag.uid!==workerData.uid) throw new Error('Tag changed. Scan the reader again.');
      const before=portal.stableRead();
      mkdirSync(workerData.backupDir,{recursive:true});
      const backup=path.join(workerData.backupDir,`${Date.now()}-${tag.uid}.bin`);
      writeFileSync(backup,before,{flag:'wx'});
      parentPort.postMessage({progress:'Backup saved',backup});
      if(workerData.action==='write') {
        const bytes=Buffer.from(workerData.bytes); inspectBin(bytes);
        const tableBytes=readFileSync(new URL('../.private/powertag-keytable.json',import.meta.url));

        const table=parsePowerTagTable(tableBytes.toString('utf8'));
        const key=readFileSync(new URL('../.private/key_retail.bin',import.meta.url));
        let prepared;
        try {
          prepared=prepareMobileCompatible(bytes,key,table,before,{allowIdentityReuse:workerData.allowIdentityReuse===true});
          const result=portal.write(prepared.data,tag.uid,(n,total)=>parentPort.postMessage({progress:`Writing page ${n} of ${total}`,percent:Math.round(n/total*100)}));
          const after=portal.identify(),expected=prepared.data;
          const expectedUid=Buffer.from([expected[0],expected[1],expected[2],expected[4],expected[5],expected[6],expected[7]]).toString('hex');
          if(!after.powerTag||after.uid!==expectedUid)throw Error('Post-write UID verification failed.');
          parentPort.postMessage({done:true,result:{...result,backup,identitySlot:prepared.slot+1,mobileCompatible:true}});
        } finally {key.fill(0);prepared?.data.fill(0);}
      } else parentPort.postMessage({done:true,result:{backup}});
    } else throw new Error('Unsupported hardware action.');
  }
} catch(e) {parentPort.postMessage({done:true,error:e.message});}
finally {device?.close();}
