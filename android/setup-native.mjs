import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const main=path.join(root,'android/app/src/main');
const pkg='studio.powertag.community';
const java=path.join(main,'java',...pkg.split('.'));
await fs.mkdir(java,{recursive:true});
for(const name of ['MainActivity.java','StudioNfcPlugin.java']){
  const code=await fs.readFile(path.join(root,'native',name),'utf8');
  await fs.writeFile(path.join(java,name),code.replace('package studio.powertag.mobile;', 'package '+pkg+';'));
}
const manifest=path.join(main,'AndroidManifest.xml');
let xml=await fs.readFile(manifest,'utf8');
if(!xml.includes('android.permission.NFC'))xml=xml.replace('<application', '<uses-permission android:name="android.permission.NFC" />\n    <uses-feature android:name="android.hardware.nfc" android:required="false" />\n    <application');
await fs.writeFile(manifest,xml);
