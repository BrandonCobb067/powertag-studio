import fs from 'node:fs/promises';
import path from 'node:path';
import {zipSync,strToU8} from 'fflate';
import {inspectBin} from './lib.mjs';
import {catalogFigures} from '../shared/catalog-format.mjs';
const [input,out,overrides]=process.argv.slice(2);
if(!input||!out)throw Error('Usage: node pack-library.mjs <BIN directory> <new output.zip> [catalog.json]');
const parts=Object.create(null),files=[];
async function walk(dir){
  for(const item of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const loc=path.join(dir,item.name);
    if(item.isDirectory())await walk(loc);
    if(!item.isFile()||!item.name.toLowerCase().endsWith('.bin'))continue;
    if(![532,540,572].includes((await fs.stat(loc)).size))throw Error('Unexpected BIN size: '+item.name);
    const bytes=await fs.readFile(loc),{id,amiiboId,size}=inspectBin(bytes),key='bins/'+id+'.bin';
    if(parts[key])continue;
    if(files.length>=4000)throw Error('At most 4,000 unique BINs are supported.');
    parts[key]=bytes;files.push({id,amiiboId,size,name:item.name});
  }
}
await walk(input);
if(overrides){const data=await fs.readFile(overrides);if(data.length>4194304)throw Error('Catalog exceeds 4 MiB');catalogFigures(JSON.parse(data));parts['catalog.json']=data;}
parts['manifest.json']=strToU8(JSON.stringify({format:'powertag-library',version:1,files}));
const zip=zipSync(parts);
if(zip.length>8388608)throw Error('Library exceeds 8 MiB');
await fs.writeFile(out,zip,{flag:'wx'});
console.log('Created '+out+' with '+files.length+' unique BINs.');
