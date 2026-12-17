// Build only the fictional UI for a static-hosted preview.
// No API, credentials, live.js, database, storage, or real login are included.
import { copyFile, cp, mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const input = resolve(root, 'public');
const out = resolve(process.argv[2] || resolve(root, '.sandbox/hosted-preview'));
if (out === root || out === input || root.startsWith(out + '/')) throw Error('Use a dedicated preview output folder');
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) throw Error('Preview output folder must be empty');
for (const f of ['reference.css','app.css','logo.svg','manifest.json']) await copyFile(resolve(input,f),resolve(out,f));
const index = await readFile(resolve(input,'index.html'),'utf8');
await writeFile(resolve(out,'index.html'), index.replace(/(href|src)="\//g,'$1="./'));
await cp(resolve(input,'screens'),resolve(out,'screens'),{recursive:true});
const app = await readFile(resolve(input,'app.js'),'utf8');
const guard = "const {demo}=await fetch('/api/config').then(r=>r.json());\nif(!demo) throw new Error('Demo disabled');";
if (!app.includes(guard)) throw Error('Demo guard changed; review the preview adapter');
await writeFile(resolve(out,'app.js'),app.replace(guard,"// Explicitly fictional static hosted preview; no live API.").replace("fetch('/manifest.json')","fetch(new URL('./manifest.json',import.meta.url))").replace("fetch('/screens/'+id+'.html')","fetch(new URL('./screens/'+id+'.html',import.meta.url))"));
await writeFile(resolve(out,'boot.js'),"await import('./app.js');\n");
const manifest = JSON.parse(await readFile(resolve(out,'manifest.json'),'utf8'));
for (const screen of manifest) await readFile(resolve(out,'screens',screen.id+'.html'));
console.log('Static preview ready: '+manifest.length+' fictional screens');
