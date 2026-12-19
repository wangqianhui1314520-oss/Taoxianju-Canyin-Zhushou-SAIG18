import {createApp} from './server.mjs';
import {modelKey} from './credentials.mjs';
import {once} from 'node:events';
import {MODEL} from './biz.mjs';
if(process.argv[2]!=='--live-demo')throw Error('Use --live-demo to test 4 synthetic requests on the real gateway.');
const key=modelKey();
if(!key)throw Error('Configure local key first.');
const app=createApp({key});
app.listen(0,'127.0.0.1');await once(app,'listening');
const base='http://127.0.0.1:'+app.address().port;
const tok=(await (await fetch(base)).text()).match(/name="txj-session" content="([^"]+)"/)?.[1];
const samples=[{scene:'menu',budget:20,preference:0,prices:[18,12,2],sold:[false,false,false]},
 {scene:'ledger',sample:0},{scene:'review',sample:0},{scene:'reminder',theme:0}];
const out=[];
try{
 for(const body of samples){
  const r=await fetch(base+'/api/ai',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Session':tok,Origin:base},body:JSON.stringify(body)});
  const result=await r.json();
  const pass=Boolean(r.ok&&result.meta?.model===MODEL&&({
   menu:result.ids?.join(',')==='0,2'&&result.totalCents===2000,
   ledger:result.rows?.[0].delta===4&&result.rows?.[0].amount===7200&&result.rows?.[1]?.amount===4600,
   review:result.label==='差评'&&result.draft?.includes('蛋'),
   reminder:result.draft?.includes('面')
  })[body.scene]);
  out.push({body,status:r.status,pass,result});
 }
}finally{app.close()}
console.log(JSON.stringify({time:new Date().toISOString(),fixtureOnly:true,out},null,2));
if(out.some(r=>!r.pass))process.exitCode=1;
