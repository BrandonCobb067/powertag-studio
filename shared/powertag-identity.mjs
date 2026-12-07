// Version 1: both platforms advance from the UID on the tag, not local state.
// TagMo's table lookup masks each UID byte with 0xfe. Keep the manufacturer byte 04.
export const IDENTITY_ROOTS = Object.freeze(['04060808101212','04DE5E5AF83C80']);
export const IDENTITY_COUNT = IDENTITY_ROOTS.length * 64;
const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
export const tagUid = header => Uint8Array.from([header[0],header[1],header[2],header[4],header[5],header[6],header[7]]);
export function tableEntry(table, data) {
  return table?.[hex(tagUid(data).map(b=>b&0xfe))]?.[hex([data[64],data[67]])];
}
export function identityHeader(slot) {
  if(!Number.isInteger(slot)||slot<0||slot>=IDENTITY_COUNT)throw Error('Invalid compatible identity slot.');
  const root=IDENTITY_ROOTS[Math.floor(slot/64)],bits=slot%64;
  const uid=Uint8Array.from(root.match(/../g),b=>parseInt(b,16));
  for(let i=1;i<7;i++)uid[i]|=(bits>>(i-1))&1;
  return Uint8Array.from([uid[0],uid[1],uid[2],0x88^uid[0]^uid[1]^uid[2],uid[3],uid[4],uid[5],uid[6],uid[3]^uid[4]^uid[5]^uid[6],0,0,0,0,0,0,0]);
}
export function nextIdentity(header, table, {allowIdentityReuse=false}={}) {
  const uid=hex(tagUid(header));
  let current=-1;
  for(let i=0;i<IDENTITY_COUNT;i++)if(hex(tagUid(identityHeader(i)))===uid){current=i;break;}
  const wrapped=current===IDENTITY_COUNT-1;
  if(wrapped&&!allowIdentityReuse)throw Error('The 128-identity cycle is exhausted. Explicitly allow identity reuse to continue; games may reject identities already scanned today.');
  const slot=(current+1)%IDENTITY_COUNT,root=IDENTITY_ROOTS[Math.floor(slot/64)];
  if(!table?.[root]||Object.keys(table[root]).length!==65536)throw Error('Complete shared PowerTag table required. Nothing was written.');
  return {header:identityHeader(slot),slot,wrapped};
}
export function requireDestinationEntry(table,data) {
  const value=tableEntry(table,data);
  if(typeof value!=='string'||!/^[A-Za-z0-9+/]{11}=$/.test(value))throw Error('Prepared PowerTag identity has no valid mobile key-table entry. Nothing was written.');
}
