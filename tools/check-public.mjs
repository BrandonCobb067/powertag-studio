import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const denied=/(?:^|\/)(?:\.private|node_modules|data|backups|dist|build|\.gradle|logs)(?:\/|$)|\.(?:bin|zip|apk|aab|jks|keystore|pem|p12|exe|dll|class)$/i;
for(const file of tracked){
  if(denied.test(file)||/(?:^|\/)(?:\.env(?:\..*)?|local\.properties|.*keytable\.json)$/i.test(file))throw Error('Private or generated file in Git: '+file);
  if(!fs.existsSync(file)||/\.(?:png|webp|jpg)$/i.test(file))continue;
  const src=fs.readFileSync(file,'utf8');
  if(/https?:\/\/drive\.google\.com\/(?:file\/d\/|drive\/folders\/)[\w-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|https?:\/\/100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./i.test(src))throw Error('Possible private content in '+file);
}
console.log('Checked '+tracked.length+' tracked paths for private archives, endpoints and key files.');
