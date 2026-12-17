import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';
import { readFile } from 'node:fs/promises';
async function withServer(demo,work){
 const s=createServer({demo});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 try{await work('http://127.0.0.1:'+s.address().port)}finally{await new Promise(r=>s.close(r))}
}
test('production remains locked and rejects writes',()=>withServer(false,async url=>{
 assert.equal((await fetch(url+'/')).status,503);
 assert.equal((await fetch(url+'/screens/DASH-01.html')).status,503);
 assert.equal((await fetch(url+'/api/config')).status,503);
 assert.equal((await fetch(url+'/api/login',{method:'POST',body:'fake'})).status,405);
 assert.equal((await (await fetch(url+'/health')).json()).mode,'locked');
}));
test('all 54 approved pages, assets, and sidebar variants are served in demo only',()=>withServer(true,async url=>{
 const manifest=await (await fetch(url+'/manifest.json')).json();
 assert.equal(manifest.length,54);
 assert.equal(new Set(manifest.map(x=>x.id)).size,54);
 assert.equal(manifest.filter(x=>x.id.startsWith('MOB-')).length,5);
 for(const x of manifest){const r=await fetch(url+'/screens/'+x.id+'.html');assert.equal(r.status,200,x.id);assert.match(await r.text(),/<(?:section|main)\b/)}
 for(const p of ['/','/app.js','/reference.css','/app.css','/logo.svg','/screens/DASH-01-sidebar.html','/screens/DASH-02-sidebar.html','/screens/DASH-03-sidebar.html'])assert.equal((await fetch(url+p)).status,200,p);
 const r=await fetch(url+'/');assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await (await fetch(url+'/api/config')).json()).liveAuthentication,false);
 assert.equal((await fetch(url+'/api/unknown')).status,404);
 assert.equal((await fetch(url+'/%2e%2e%2fpackage.json')).status,400);
 assert.equal((await fetch(url+'/api/login',{method:'POST',body:'fake'})).status,405);
}));
test('manifest matches screen filenames directly',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../public/manifest.json',import.meta.url)));
 for(const x of manifest)assert.ok((await readFile(new URL('../public/screens/'+x.id+'.html',import.meta.url),'utf8')).length>100);
});
