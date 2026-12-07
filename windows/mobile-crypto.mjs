import maboii from 'maboii';
import { inspectBin } from './lib.mjs';
import { nextIdentity,requireDestinationEntry } from '../shared/powertag-identity.mjs';

export function prepareMobileCompatible(source,keyBytes,table,header,options={}) {
  inspectBin(source);
  if(keyBytes.length!==160)throw Error('A valid 160-byte retail key is required.');
  const keys=maboii.loadMasterKeys([...keyBytes]);
  if(!keys)throw Error('Invalid retail keys.');
  let plain;
  try {
    const padded=new Uint8Array(540);padded.set(source.subarray(0,540));
    const decrypted=maboii.unpack(keys,[...padded]);padded.fill(0);plain=decrypted.unpacked;
    if(!decrypted.result)throw Error('BIN authentication failed. Nothing was written.');
    const identity=nextIdentity(header,table,options),target=identity.header;
    plain.splice(468,8,...target.slice(0,8));plain[0]=target[8];
    const data=Buffer.from(maboii.pack(keys,plain));
    data.fill(0,532,540);
    requireDestinationEntry(table,data);
    return {data,slot:identity.slot,wrapped:identity.wrapped};
  } finally {
    plain?.fill(0);
    for(const key of [keys.data,keys.tag])for(const value of Object.values(key))if(Array.isArray(value))value.fill(0);
  }
}
