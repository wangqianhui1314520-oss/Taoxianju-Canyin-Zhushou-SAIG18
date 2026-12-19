import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from './server.mjs';
import {MODEL,perform,chat,reconcile,BASELINE} from './biz.mjs';
const menu={scene:'menu',preference:0,budget:20,prices:[18,12,2],sold:[false,false,false]};
const response=(value,model=MODEL)=>Response.json({model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
const fake=value=>async()=>({value});
test('prices and available dish list come from the demo menu, not AI totals',async()=>{
 const r=await perform({...menu,prices:[19,12,2],sold:[false,false,true]},async(t,{combos})=>{
  assert.ok(combos.every(c=>!c.dishes.includes('五香卤蛋')&&c.yuan<=20));
  return {value:{id:0,why:'推荐鱼籽面。',totalCents:1}}
 });
 assert.equal(r.totalCents,1900);
});
test('empty menu blocks call, imaginary IDs, claims and bad budgets fail closed',async()=>{
 let n=0;await assert.rejects(perform({...menu,budget:1},async()=>n++),/no_combo/);assert.equal(n,0);
 await assert.rejects(perform({...menu,budget:2.3},fake({})),/invalid_input/);
 await assert.rejects(perform(menu,fake({id:99})),/menu_rejected/);
 await assert.rejects(perform(menu,fake({id:0,why:'最正宗'})),/copy_rejected/);
});
test('no user-supplied review, ledger or audience is forwarded to model',async()=>{
 for(const scene of ['review','ledger','reminder'])await assert.rejects(perform({scene,sample:0,privateText:'fixture-not-for-export'},()=>assert.fail()),/invalid_input/);
 await assert.rejects(perform({scene:'review',sample:0},fake({label:'好评',draft:'留电话联系'})),/copy_rejected/);
});
test('provider response cannot send a message or directly authorize a transaction',async()=>{
 const r=await perform({scene:'reminder',theme:0},fake({send:true,pay:true,draft:'请来吃碗面。'}));
 assert.deepEqual(Object.keys(r).sort(),['draft','meta']);
});
test('separate total vs delta; purchase total is not unit price; unknown item triggers question',()=>{
 const a={day:0,kind:'sale',name:'鱼籽炸酱面',qty:80,mode:'total'};
 const rs=reconcile([a,{...a,qty:75},{...a,qty:76},{...a,qty:3,mode:'add'},{...a,name:null},{kind:'buy',mode:'sum',qty:12,cents:4650},{kind:'buy',mode:'each',qty:2,cents:3250}],BASELINE);
 assert.deepEqual(rs.map(r=>r.amount),[7200,null,0,5400,null,4650,6500]);
 assert.deepEqual(rs.map(r=>r.unitCents),[1800,1800,1800,1800,null,null,3250]);
 assert.equal(rs[1].state,'核查差异');assert.equal(rs[4].state,'追问面种');
});
test('auth failure/timeout/invalid model are explicit; never return upstream raw body',async()=>{
 await assert.rejects(chat('','',{}),/not_configured/);
 await assert.rejects(chat('test','','',async()=>new Response('not for display',{status:401})),/upstream_401/);
 await assert.rejects(chat('test','','',async()=>{throw Object.assign(new Error(),{name:'TimeoutError'})}),/timeout/);
 await assert.rejects(chat('test','','',async()=>response({},'other')),/unexpected_model/);
});
test('loopback HTTP: session, origin and input restrictions; output contains no credential',async()=>{
 const marker='internal-only-string';let calls=0;
 const s=createApp({key:marker,transport:async (url,options)=>{
  calls++;assert.equal(url,'https://llm.markyin.com/v1/chat/completions');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+marker);
  return response({id:0,why:'选招牌面。'});
 }});
 try{
  s.listen(0,'127.0.0.1');await once(s,'listening');
  const base='http://127.0.0.1:'+s.address().port;
  const index=await (await fetch(base)).text();
  const tok=index.match(/name="txj-session" content="([a-f0-9]+)"/)[1];
  const post=(data,origin=base,session=tok)=>fetch(base+'/api/ai',{method:'POST',headers:{Origin:origin,'X-Demo-Session':session,'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await post(menu,'http://wrong.local')).status,403);
  assert.equal((await post(menu,base,'wrong')).status,403);
  assert.equal((await post({...menu,note:'not allowed'})).status,400);
  assert.equal((await fetch(base+'/backend/credentials.mjs')).status,404);
  const valid=await post(menu);assert.equal(valid.status,200);assert.equal(calls,1);
  for(const x of [index,await valid.text(),await(await fetch(base+'/ui.js')).text(),await(await fetch(base+'/health')).text()])assert(!x.includes(marker));
 }finally{s.close()}
});
