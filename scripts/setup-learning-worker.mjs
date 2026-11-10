// Creates local-only scoped worker credentials. Never print either credential or hash.
import { randomBytes, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const path = '.env.worker.local';
let existing = '';try {existing=await readFile(path,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
const token=existing.match(/^WORKER_TOKEN=(.+)$/m)?.[1]?.trim() || randomBytes(48).toString('hex');
const url='https://lockdin-iota.vercel.app';
const hash=createHash('sha256').update(token).digest('hex');
let worker=existing;
for(const [name,value] of [['WORKER_APP_URL',url],['WORKER_TOKEN',token]]){const pattern=new RegExp('^'+name+'=.*$','m');worker=pattern.test(worker)?worker.replace(pattern,name+'='+value):worker.trimEnd()+'\n'+name+'='+value+'\n';}
await writeFile(path,worker,{mode:0o600});
let app=await readFile('.env.local','utf8');
const line=`LEARNING_WORKER_TOKEN_HASH=${hash}`;
app=/^LEARNING_WORKER_TOKEN_HASH=.*$/m.test(app)?app.replace(/^LEARNING_WORKER_TOKEN_HASH=.*$/m,line):app.trimEnd()+'\n'+line+'\n';
await writeFile('.env.local',app,{mode:0o600});
console.log('Scoped worker credentials saved privately. Restart the local app; configure LEARNING_WORKER_TOKEN_HASH on Vercel using the secure environment helper.');
