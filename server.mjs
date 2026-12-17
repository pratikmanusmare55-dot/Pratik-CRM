import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
export function createServer({ demo=false }={}) {
  return http.createServer(async(req,res)=>{
    const headers={
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=()','Cache-Control':'no-store',
      'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'
    };
    const send=(code,body,type='application/json; charset=utf-8')=>{
      res.writeHead(code,{...headers,'Content-Type':type});
      res.end(req.method==='HEAD'?undefined:body);
    };
    try {
      const raw=(req.url||'/').split('?')[0];
      if(!['GET','HEAD'].includes(req.method)) return send(405,JSON.stringify({error:'Writes and real authentication are unavailable in this build'}));
      if(raw==='/health') return send(200,JSON.stringify({status:'ok',mode:demo?'fictional-demo':'locked',liveAuthentication:false}));
      if(!demo) return send(503,JSON.stringify({error:'Production deployment is locked until identity, database, device policy and security review are configured.'}));
      if(raw==='/api/config') return send(200,JSON.stringify({demo:true,liveAuthentication:false}));
      if(raw.startsWith('/api/')) return send(404,JSON.stringify({error:'Not found'}));
      const path=decodeURIComponent(raw);
      if(path.includes('..')||path.includes('\\')||path.includes('\0')) return send(400,'{"error":"Invalid path"}');
      const file=resolve(ROOT,'.'+(path==='/'?'/index.html':path));
      const type=TYPES[extname(file)];
      if(!file.startsWith(ROOT+sep)||!type) return send(404,'{"error":"Not found"}');
      if(!(await stat(file)).isFile()) return send(404,'{"error":"Not found"}');
      return send(200,await readFile(file),type);
    } catch(err) {
      return send(err.code==='ENOENT'?404:400,'{"error":"Request unavailable"}');
    }
  });
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const demo=process.argv.includes('--demo');
  const host=process.env.HOST||'127.0.0.1';
  if(demo && host!=='127.0.0.1' && host!=='localhost' && host!=='::1') throw new Error('Demo must bind to loopback only.');
  createServer({demo}).listen(Number(process.env.PORT||4173),host,()=>console.log('Pratik CRM '+(demo?'fictional demo':'locked')+' on http://'+host+':'+(process.env.PORT||4173)));
}
