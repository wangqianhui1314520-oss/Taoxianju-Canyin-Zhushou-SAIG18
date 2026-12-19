// Ten independent, fictional, pretranscribed cases. No microphone and no real store records.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {modelKey} from './credentials.mjs';
import {MODEL,chat,parseTranscript,reconcile} from './biz.mjs';
if(process.argv[2]!=='--live-demo')throw Error('Use --live-demo to make ten billed calls using only the supplied synthetic data.');
const read=name=>readFileSync(new URL('../验收素材/'+name+'.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(','));
const key=modelKey();
if(!key)throw Error('Configure MARKYIN_API_KEY or Windows local credential.');
const base=read('30天账本').slice(-3).reverse().map(r=>r.slice(1,4).map(Number));
const questions=read('语音题'),truth=read('语音答案');
if(createHash('sha256').update(readFileSync(new URL('../验收素材/语音题.csv',import.meta.url))).digest('hex')!=='a7cd38a4b210a08d37696c0fdaea1f8a8b51466f02d14cf698287d8fefd42613') throw Error('Changed input. Refusing to send.');
if(questions.length!==10||truth.length!==13||!questions.every(([id,q])=>/^V\d\d$/.test(id)&&q?.length<80&&!/[0-9@]/.test(q)))throw Error('Use unmodified synthetic fixtures.');
const r2s=n=>n===null?'':(n/100).toFixed(2);
const fmt=(id,r)=>[id,'2026-12-'+(18+r.day),r.kind==='sale'?'销售':'采购',r.name??'',({total:'全天总数',add:'增量',sum:'总价',each:'按单价'})[r.mode],r.qty??'',r.unit??'',r2s(r.unitCents),r.orig??'',r.delta??'',r2s(r.amount),r.state].join(',');
const out=[];let index=0;
async function worker(){
 while(index<questions.length){
  const [id,q]=questions[index++];
  try {
   const {rows,meta}=await parseTranscript(q,(t,p)=>chat(key,t,p));
   const got=reconcile(rows,base).map(r=>fmt(id,r)),expected=truth.filter(r=>r[0]===id).map(r=>r.join(','));
   out.push({id,pass:JSON.stringify(got)===JSON.stringify(expected),ms:meta.ms,got,expected});
  }catch(e){out.push({id,pass:false,error:e.code||'unexpected'})}
 }
}
await Promise.all([worker(),worker()]);
out.sort((a,b)=>a.id.localeCompare(b.id));
console.log(JSON.stringify({time:new Date().toISOString(),model:MODEL,scope:'10 synthetic transcripts, first responses, NO audio or ASR',pass:out.filter(i=>i.pass).length,total:out.length,out},null,2));
if(out.some(i=>!i.pass))process.exitCode=1;
