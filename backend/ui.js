// Only sample numbers, fixed menu switches and a budget are sent to this backend.
const scenarios=['AI 配一餐','AI 拆分账目','AI 拟回复','AI 拟提醒'];
const demoLines=['今天鱼籽面一共卖了八十碗，进鸡蛋花了四十六块。','今天又卖了两碗芝麻热干面，另买两袋芝麻酱，每袋二十六块八。','今天又卖了七碗面。'];
const fmtCents=c=>'¥'+(c/100).toFixed(2);
let instance=0,applyResult=null;
function aiLaunch(){
 if(location.protocol==='file:'){alert('请运行目录里的「启动联调.cmd」，然后在本机网址打开。');return}
 const n=++instance;
 const notes=[
 '只使用当前演示菜单、预算和偏好。先核算，再让模型从有效组合里选。',
 '只发送这里选定的虚构转写。不读取麦克风，也不传页面账本。模型提取字段，程序算金额。',
 '只发送选中的模拟评价，不发送店主编辑内容。采纳的草稿仍需审核。',
 '只起草示例，不发送消息。不会传入会员身份、订阅状态或消费记录。'
 ];
 const fields=[
 '<div class="between"><label for="limit">一人预算（元）</label><input class="field" type="number" id="limit" value="20" min="1" max="999"></div><label>想怎么吃？<select class="field full" id="pref"><option>招牌优先</option><option>尽量省钱</option><option>想吃卤蛋</option></select></label>',
 '<select id="phrase" class="field full" aria-label="模拟转写" onchange="$(\'exampleLine\').textContent=demoLines[this.selectedIndex]"><option>全天总数与进货</option><option>多品项和单价</option><option>没说是哪种面</option></select><p id="exampleLine">'+demoLines[0]+'</p>',
 '<p>'+esc(comments[cur][2])+'</p>',
 '<select id="theme" aria-label="文案主题" class="field full"><option>午市 · 鱼籽炸酱面</option><option>常客 · 芝麻热干面</option></select>'
 ];
 const blocked=page===2&&sent[cur];
 popup(scenarios[page],`<div class="stack">
 <div class="callout">${notes[page]}</div><div class="stack" id="aiFields">${fields[page]}</div>
 <button class="btn dark" id="invoke" onclick="askLive(${n})" ${blocked?'disabled':''}>${blocked?'该评价已处理':'调用 kimi-k3.1-pro'}</button>
 <div id="liveOut" aria-live="polite"><small>点击后才会请求模型，使用虚构数据。结果仅为建议。</small></div>
 ${page===0?'<button class="btn" onclick="suggest()">不等模型，用本地规则推荐</button>':''}</div>`);
 modal.addEventListener('close',()=>{if(instance===n){++instance;applyResult=null}},{once:true});
}
async function askLive(n) {
 if(n!==instance||$('invoke').disabled)return;
 let message;
 const index=cur;
 if(page===0){
  const budget=Number($('limit').value);
  if(!Number.isInteger(budget)||budget<1||budget>999){$('liveOut').textContent='请输入 1 到 999 的整数预算。';return}
  message={scene:'menu',budget,prices:[...price],sold:[...sold],preference:$('pref').selectedIndex};
 }else if(page===1)message={scene:'ledger',sample:$('phrase').selectedIndex};
 else if(page===2)message={scene:'review',sample:index};
 else message={scene:'reminder',theme:$('theme').selectedIndex};
 const view=$('liveOut'),btn=$('invoke');
 const controls=[...$('aiFields').querySelectorAll('input,select')];
 controls.forEach(c=>c.disabled=true);btn.disabled=true;applyResult=null;
 view.innerHTML='<div class="callout">模型正在处理… 可以关闭，继续手动操作。</div>';
 try{
  const r=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Session':document.querySelector('meta[name="txj-session"]').content},body:JSON.stringify(message),signal:AbortSignal.timeout(38000)});
  const result=await r.json();
  if(!r.ok)throw Error(result.error);
  if(!modal.open||n!==instance||!view.isConnected)return;
  let body,action='';
  const d=result;
  if(message.scene==='menu'){
   body=`<h3>${d.ids.map(i=>names[i]).join(' + ')} · ${fmtCents(d.totalCents)}</h3><p>${esc(d.why)}</p>`;
   action='加入购物车，不直接下单';
   applyResult=()=>{
    if(d.ids.some(i=>sold[i]||price[i]!==message.prices[i])){say('菜单已变化，请重新核对');return}
    d.ids.forEach(i=>add(i));say('已加入购物车，请核对下单');
   };
  }else if(message.scene==='ledger'){
   body=d.rows.map(row=>{
    const label=row.kind==='buy'?'采购':'销售';
    const extra=row.orig==null?'':row.mode==='total'?' · 原有 '+row.orig+'，口述累计 '+row.qty:' · 另售 '+row.qty;
    return `<div class="boxline"><b>${label} · ${esc(row.name||'未指定品种')}</b>　${row.amount===null?'':fmtCents(row.amount)}<br><small>${row.state}${extra}${row.delta!=null?' · 增加 '+row.delta+row.unit:''}${row.kind==='buy'&&row.qty!==null?' · '+row.qty+row.unit:''}</small></div>`
   }).join('')+'<small>示例快照，不写账本。确认入账需回到店主页。</small>';
   const a=d.rows[0],b=d.rows[1];
   if(!ledger&&message.sample===0&&d.rows.length===2&&a.name===names[0]&&a.mode==='total'&&a.state==='待确认'&&b.kind==='buy'&&b.name==='鸡蛋'){
    action='填入待核对草稿';applyResult=()=>{draftQty=String(a.qty);draftCost=String(b.amount/100);render();say('仅填入草稿，请核对后再记账')};
   }
  }else if(message.scene==='review'){
   body='<b>模型判断：'+esc(d.label)+'</b><p>'+esc(d.draft)+'</p>';
   if(!sent[index]){action='替换当前草稿，仍需审核';applyResult=()=>{if(index!==cur||sent[index])return;versions[index]=d.draft;render();say('草稿已更新，未发送')}}
  }else{
   body='<p>'+esc(d.draft)+'</p><small>'+(consent?'仅预览，不执行投递。':'当前未授权，不能发送。')+'</small>';
  }
  view.innerHTML=`<div class="stack"><div class="callout green">${body}</div><small>本次真实响应 · ${esc(d.meta.model)} · ${(d.meta.ms/1000).toFixed(1)} 秒</small>${action?`<button class="btn hot" onclick="acceptLive()">${action}</button>`:''}</div>`;
  // Change a parameter only by starting a fresh request.
  controls.forEach(c=>c.oninput=()=>{applyResult=null;view.innerHTML='<small>条件已变，请重新生成。</small>'});
 }catch(e){
  const msg={no_combo:'这个预算下没有在售主食，请改预算或修改供应状态。',refresh:'会话已变，请刷新页面。',busy:'请求较多，请稍后再试。',not_configured:'本机未配置密钥，请先运行配置脚本。',upstream_401:'密钥验证失败。',upstream_403:'模型权限不足。',upstream_429:'网关繁忙或额度不足。',timeout:'模型超时。本次未自动重试。',network:'网关连接失败。',copy_rejected:'文案未通过本地内容检查。',menu_rejected:'推荐与当前菜单不一致。'}[e.message]||'未获得格式合格的结果。';
  view.innerHTML='<div class="callout warn">'+msg+' 请手动操作或重新生成。</div>';
 }finally{
  controls.forEach(c=>c.disabled=false);btn.disabled=false;btn.textContent='重新生成';
 }
}
function acceptLive(){
 const fn=applyResult;applyResult=null;
 if(typeof fn==='function'){fn();modal.close()}
}
