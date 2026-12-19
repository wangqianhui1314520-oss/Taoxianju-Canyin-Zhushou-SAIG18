import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {modelKey} from './credentials.mjs';
import {MODEL,perform,chat,Issue} from './biz.mjs';

const pageURL=new URL('../模型联调版.html',import.meta.url);
const reviewURL=new URL('../../评价回复助手/index.html',import.meta.url);
const clientURL=new URL('./ui.js',import.meta.url);

export function createApp({key,transport=fetch,html=readFileSync(pageURL,'utf8')}){
 const session=randomBytes(24).toString('hex');
 const ui=readFileSync(clientURL,'utf8');
 let inflight=0, requests=[];
 const server=createServer(async (req,res)=>{
  const end=(code,obj,type='application/json')=>{
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self';connect-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';object-src 'none';base-uri 'none';form-action 'none';frame-ancestors 'none'"});
   res.end(typeof obj==='string'?obj:JSON.stringify(obj));
  };
  const host='127.0.0.1:'+server.address().port;
  if(req.headers.host!==host) return end(403,{error:'local_only'});
  if(req.method==='GET'){
   if(req.url==='/')return end(200,html.replace('__TXJ_SESSION__',session),'text/html');
   if(req.url==='/ui.js')return end(200,ui,'text/javascript');
   if(req.url==='/review') {
    try{return end(200,readFileSync(reviewURL,'utf8'),'text/html')}catch{return end(404,'请在原工作区打开同级目录的「评价回复助手/index.html」。','text/plain')}
   }
   if(req.url==='/health')return end(200,{model:MODEL,configured:Boolean(key),mode:'fixtures-only'});
   if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
  }
  if(req.url!=='/api/ai'||req.method!=='POST')return end(404,{error:'not_found'});
  if(req.headers.origin!=='http://'+host||req.headers['x-demo-session']!==session)return end(403,{error:'refresh'});
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return end(415,{error:'json_required'});
  if(!key)return end(503,{error:'not_configured'});
  const now=Date.now(); requests=requests.filter(t=>now-t<60000);
  if(requests.length>=18||inflight>=3)return end(429,{error:'busy'});
  inflight++;requests.push(now);
  try{
   const chunks=[];let size=0;
   for await(const c of req){size+=c.length;if(size>2048)return end(413,{error:'invalid_input'});chunks.push(c)}
   let body;try{body=JSON.parse(Buffer.concat(chunks))}catch{return end(400,{error:'invalid_json'})}
   const data=await perform(body,(task,payload)=>chat(key,task,payload,transport));
   end(200,data);
  }catch(e){
   end(e instanceof Issue?e.status:500,{error:e instanceof Issue?e.code:'internal'});
  }finally{inflight--}
 });
 server.requestTimeout=10000;server.headersTimeout=8000;
 return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const key=modelKey();
 const server=createApp({key});
 server.on('error',e=>{console.error('Server:',e.code);process.exitCode=1});
 server.listen(8717,'127.0.0.1',()=>console.log('http://127.0.0.1:8717/ | '+MODEL+' | '+(key?'configured (not yet called)':'not configured')));
}
