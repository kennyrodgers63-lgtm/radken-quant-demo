let plotted=[]
const $=id=>document.getElementById(id)
const usd=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const signed=n=>(n>=.005?'+':'')+usd(Math.abs(n)<.005?0:n)
const tone=n=>n>=.005?'gain':n<=-.005?'loss':''
const date=t=>new Date(t*1000).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
const clock=t=>new Date(t*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
const names={BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana'}
const gaps=n=>n?n+(n===1?' gap':' gaps')+' in the data':'no gaps in the data'
// Every comparison uses this table. Bars share one scale and start from the $10,000 line.
function race(rows,cost='Fees'){
 const most=Math.max(1,...rows.map(r=>Math.abs(r.net)))
 return '<div class="race"><table><thead><tr><th>Strategy</th><th class="track">Loss or gain from $10,000</th><th>Net</th><th>Closed</th><th>Win rate</th><th>Drawdown</th><th>'+cost+'</th></tr></thead><tbody>'+rows.map(r=>
 '<tr><td><b>'+r.name+'</b>'+(r.now?'<small>'+r.now+'</small>':'')+'</td><td class="track"><div class="lane">'+(tone(r.net)?'<i class="'+(r.net>0?'up':'down')+'" style="width:'+(49*Math.abs(r.net)/most).toFixed(2)+'%"></i>':'')+'</div></td><td class="net '+tone(r.net)+'">'+signed(r.net)+'</td>'+
 [['Closed',r.closed],['Win rate',r.closed?(100*r.wins/r.closed).toFixed(1)+'%':'—'],['Drawdown',(100*r.dd).toFixed(2)+'%'],[cost,usd(r.fees)]].map(([k,v])=>'<td class="m" data-k="'+k+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
const entry=(name,a,now)=>({name,now,net:value(a)-10000,closed:a.closed,wins:a.wins,dd:a.dd,fees:a.fees})
let market,source,version=0,busy=0
function report(old,next,live){
 const delta=value(next)-value(old),now=m=>live?(m.qty?'Holding BTC':'In cash'):''
 return race([entry('v0.3 Baseline',old,now(old)),entry('v0.4 Filtered',next,now(next))])+'<p class="note">'+(Math.abs(delta)<.005?'Both finished level.':'v0.4 is '+usd(Math.abs(delta))+(delta>0?' ahead of':' behind')+' v0.3.')+(next.closed===0&&!next.qty?' It stayed in cash.':'')+'</p>'
}
$('offset').onchange=()=>{$('daytest').textContent=$('daynote').textContent=''}
$('long').onclick=async()=>{
 const id=version,symbol=market,box=$('daynote')
 $('daytest').textContent=''
 $('long').disabled=true;$('offset').disabled=true
 const end=Math.floor(Date.now()/60000)*60-60-86400*Number($('offset').value),start=end-1440*60,points=new Map()
 try{
 for(let j=0;j<5;j++){
 if(id!==version)return
 box.textContent='Loading minute prices, part '+(j+1)+' of 5'
 const from=start+j*288*60
 const url='https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles?granularity=60&start='+new Date(from*1000).toISOString()+'&end='+new Date((from+288*60)*1000).toISOString()
 const res=await fetch(url,{signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error()
 for(const r of await res.json())if(r[0]>=start&&r[0]<end)points.set(r[0],r)
 }
 const rows=validate([...points.values()],end)
 if(rows.length!==1440||rows.at(-1)[0]!==end)throw Error()
 if(id===version){box.textContent=names[symbol]+', '+date(start)+' to '+date(end);$('daytest').innerHTML=report(...compare(rows))}
 }catch{if(id===version)box.textContent='Some minute prices are missing, so no result is shown. Try again later.'}
 finally{if(id===version){$('offset').disabled=false;$('long').disabled=false}}
}
function show(bars,venue){
 const [t,p]=bars.at(-1)
 $('quote').textContent=usd(p)
 $('feed').textContent=names[market]+' in US dollars, from '+venue+' at '+clock(t)
 plotted=bars.slice(-60)
 const points=plotted.map(r=>r[1]),high=Math.max(...points),low=Math.min(...points),range=high-low||1
 $('line').setAttribute('points',points.map((v,i)=>[800*i/59,230-220*(v-low)/range].join(',')).join(' '))
 $('low').textContent='Hour low '+usd(low);$('high').textContent='Hour high '+usd(high)
 const change=p-points[0]
 $('move').innerHTML='<strong>'+signed(change)+' ('+(change>0?'+':'')+(100*change/points[0]).toFixed(2)+'%)</strong> over the last hour'
 const sample=bars.slice(-240)
 $('period').textContent=names[market]+' on '+venue+', '+sample.length+' minutes including warm-up, '+date(sample[0][0])+' to '+date(t)
 $('bt').innerHTML=report(...compare(sample))
}
$('chart').onpointermove=e=>{
 if(!plotted.length)return
 const box=$('line').ownerSVGElement.getBoundingClientRect(),i=Math.max(0,Math.min(59,Math.round(59*(e.clientX-box.left)/box.width))),x=800*i/59
 $('cursor').setAttribute('x1',x);$('cursor').setAttribute('x2',x);$('cursor').style.visibility='visible'
 $('readout').textContent=clock(plotted[i][0])+'  '+usd(plotted[i][1])
}
$('chart').onpointerleave=()=>{$('cursor').style.visibility='hidden';$('readout').textContent=''}
async function poll(){
 const id=version
 if(busy===id)return
 busy=id
 try{
 const {bars,venue}=await candles(market,source)
 if(id!==version)return
 source=venue;show(bars,venue)
 }catch{if(id===version)$('feed').textContent='Prices are unavailable or out of date. We are retrying.'}
 finally{if(id===version)busy=0}
}
function select(pair){
 $('era').disabled=false;$('run90').disabled=false;$('results').textContent='';$('notice').textContent=''
 $('offset').disabled=false;$('long').disabled=false;$('daytest').textContent=$('daynote').textContent='';version++;market=pair;source=''
 for(const id of ['quote','move','low','high','readout','period','bt'])$(id).textContent=''
 plotted=[];$('cursor').style.visibility='hidden'
 for(const b of document.querySelectorAll('[data-pair]'))b.setAttribute('aria-pressed',b.dataset.pair===market)
 $('line').setAttribute('points','');$('feed').textContent='Connecting…';showSays();poll()
}
for(const b of document.querySelectorAll('[data-pair]'))b.onclick=()=>{if(b.dataset.pair!==market)select(b.dataset.pair)}
async function cloud(){
 try{
 const res=await fetch('https://raw.githubusercontent.com/kennyrodgers63-lgtm/radken-quant-demo/paper-state/state.json?refresh='+Math.floor(Date.now()/120000),{cache:'no-store'})
 if(!res.ok)throw Error()
 cloudState=await res.json()
 }catch{cloudState=null}
 showSlow();showSays();showChecks()
}
const table5=(title,list,live)=>'<h3>'+title+'</h3>'+race(list.map((s,i)=>entry(['v0.3 Baseline','v0.4 Filtered','v0.5 Trend breakout'][i],s,live?(s.qty?'Holding BTC':'In cash'):'')))
function signal5(a){
 const s=a.signals
 return s?a.regime+', RSI '+s.rsi.toFixed(1)+', volume '+s.volume.toFixed(2)+'× average, ATR '+usd(s.atr)+', 20-hour average '+usd(s.fast)+', 50-hour average '+usd(s.slow)+(a.qty?', stop '+usd(a.stop):''):'indicators not ready'
}
$('era').onchange=()=>{$('results').textContent='';$('notice').textContent=''}
$('run90').onclick=async()=>{
 const id=version,symbol=market,end=Math.floor((Date.now()/1000-90)/3600)*3600-Number($('era').value)*86400
 $('era').disabled=true;$('run90').disabled=true;$('results').textContent=''
 try{
 const rows=await hours(symbol,2210,end,(j,n)=>{if(id!==version)throw Error();$('notice').textContent='Loading '+names[symbol]+', '+j+' of '+n+' hours'})
 if(id!==version)return
 const full=evaluateWindow(rows,50,2210),early=evaluateWindow(rows,50,1490),late=evaluateWindow(rows,1490,2210)
 $('notice').textContent=names[symbol]+', '+date(end-2160*3600)+' to '+date(end)+'. The final 30 days start '+date(end-720*3600)+'.'
 $('results').innerHTML=table5('Full 90 days',full)+table5('First 60 days',early)+table5('Final 30 days',late)
 const note=document.createElement('p')
 note.className='note';note.textContent='v0.5 has '+full[2].closed+' of the 100 exits we want before judging it. Latest reading: '+signal5(full[2])+'.'
 $('results').append(note)
 }catch{if(id===version)$('notice').textContent='Some hourly prices are missing, so no result is shown. Try again later.'}
 finally{if(id===version){$('era').disabled=false;$('run90').disabled=false}}
}
const say=r=>({success:'succeeded',failure:'failed',cancelled:'cancelled',in_progress:'running now',queued:'queued'})[r.conclusion||r.status]||r.conclusion||r.status
async function jobCheck(){
 try{
 const res=await fetch('https://api.github.com/repos/kennyrodgers63-lgtm/radken-quant-demo/actions/workflows/paper.yml/runs?per_page=30',{signal:AbortSignal.timeout(9000)})
 const jobs=(await res.json()).workflow_runs
 const j=jobs[0],sched=jobs.find(r=>r.event==='schedule')
 $('job').textContent='Latest cloud run: '+say(j)+', '+date(Date.parse(j.created_at)/1000)+'. '+(sched?'Latest scheduled run: '+say(sched)+'.':'No scheduled run in recent results.')
 }catch{$('job').textContent='Run status could not be loaded. The link below has the full list.'}
}
const trends={up:'Uptrend',range:'Sideways',down:'Downtrend'}
function audit10(s){
 const trades=s.models.slice(0,2).flatMap((a,i)=>a.ledger.map(r=>({...r,model:i?'Dynamic':'Mean reversion'})))
 const sum=(list,k)=>list.reduce((v,r)=>v+r[k],0)
 function group(label,list){
 if(!list.length)return ''
 return '<tr>'+[label,list.length,list.filter(r=>r.net<0).length,signed(sum(list,'gross')),usd(sum(list,'costs')),signed(sum(list,'net')),list.filter(r=>r.gross>0&&r.net<=0).length].map((v,i)=>'<td'+(i===5?' class="'+tone(sum(list,'net'))+'"':'')+'>'+v+'</td>').join('')+'</tr>'
 }
 let html='<h3>Where the results came from</h3><p>Gross is the result before simulated fees and slippage. “Lost to costs” counts trades that were profitable until costs were taken off. The trend is measured when the trade opened. Small groups can be misleading.</p><div class="scroll"><table><tr><th>Strategy and trend</th><th>Trades</th><th>Losses</th><th>Gross</th><th>Costs</th><th>Net</th><th>Lost to costs</th></tr>'
 for(const name of ['Mean reversion','Dynamic']){
 const list=trades.filter(t=>t.model===name)
 html+=group(name,list)
 for(const tag of ['up','range','down'])html+=group(name+', '+trends[tag].toLowerCase(),list.filter(t=>t.regime===tag))
 }
 html+='</table></div><h3>Every closed trade, worst first</h3><div class="scroll tall" tabindex="0" role="region" aria-label="Closed trades"><table><tr>'+['Strategy','Asset','Trend','Entry','Exit','Buy','Sell','Reason','Gross','Costs','Net'].map(k=>'<th>'+k+'</th>').join('')+'</tr>'
 for(const t of trades.sort((x,y)=>x.net-y.net))html+='<tr>'+[t.model,t.symbol,trends[t.regime]||t.regime,date(t.start),date(t.end),usd(t.buy),usd(t.sell),t.reason,signed(t.gross),usd(t.costs),signed(t.net)].map((v,i)=>'<td'+(i===10?' class="'+tone(t.net)+'"':'')+'>'+v+'</td>').join('')+'</tr>'
 return html+'</table></div>'
}

function table6(s,lab=false,live=false){
 const row=(name,list,dd,now)=>{
 const total=f=>list.reduce((n,a)=>n+f(a),0)
 return {name,now:live?now||list.filter(a=>a.qty).map(a=>'Holding '+assets6[a.asset??(a===s.pick?s.held:s.base?.indexOf(a))]).join(', ')||'In cash':'',net:total(value)-10000,closed:total(a=>a.closed),wins:total(a=>a.wins),dd,fees:total(a=>a.fees)}
 }
 const cash=row('Cash',[account()],0,'Never trades')
 if(lab===9)return race([...s.models.map((m,i)=>row(['Mean reversion','Dynamic','Buy and hold'][i],[m],m.dd,i===2&&'BTC, ETH and SOL')),cash],'Costs')
 if(lab)return race([...s.models.map((m,i)=>row(['1 hour, fixed target','1 hour, trailing stop','4 hour, fixed target','4 hour, trailing stop'][i],[m],m.dd)),cash])
 return race([row('v0.5 Three markets',s.base,s.dd),row('v0.6 Best market',[s.pick],s.pick.dd),...s.models.map((a,i)=>row(i?'v0.7 Pullback':'v0.7 Breakout',[a],a.dd))])
}
$('range6').onchange=()=>{$('msg6').textContent='';$('result6').textContent=''}
$('test6').onclick=async()=>{
 const end=Math.floor((Date.now()/1000-90)/14400)*14400-86400*Number($('range6').value)
 $('test6').disabled=$('range6').disabled=true
 $('result6').textContent=''
 try{
 const series=[]
 for(const sym of assets6)series.push(await hours(sym,2360,end,j=>{$('msg6').textContent='Loading '+names[sym]+', '+j+' of 2360 hours'}))
 const lab=advance8(null,series,true),s=replay7(series.map(rows=>rows.slice(-2210)))
 $('msg6').textContent=date(end-2160*3600)+' to '+date(end)+'. Version 0.9, after fees and slippage.'
 const audited=advance9(null,series,true)
 $('result6').innerHTML=table6(audited,9)+audit10(audited)+'<details><summary>v0.8 on the same dates, fees only</summary>'+table6(lab,true)+'</details><details><summary>v0.5 to v0.7 on the same dates, fees only</summary>'+table6(s)+'</details>'
 }catch{$('msg6').textContent='Some hourly prices are missing, so no result is shown. Try again later.'}
 finally{$('test6').disabled=$('range6').disabled=false}
}
// ---- Slow rules ----
let cloudState
const missing='Cloud results could not be loaded. We retry every two minutes.'
const day=t=>new Date(t*1000).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const monday=t=>{t+=86400;while(!monday12(t))t+=86400;return t}
const holdings=m=>{const h=m.sleeves.map((a,j)=>a.qty?names[assets6[j]]:'').filter(Boolean);return h.length?'Holding '+h.join(', '):'In cash'}
function slowTable(s){
 const total=(m,f)=>m.sleeves.reduce((n,a)=>n+f(a),0)
 return race([...s.models.map((m,k)=>({name:names12[k],now:holdings(m),net:total(m,value)-10000,closed:total(m,a=>a.closed),wins:total(m,a=>a.wins),dd:m.dd,fees:total(m,a=>a.fees)})),{...entry('Cash',account()),now:'Never trades'}],'Costs')
}
function slowTrades(s){
 const list=s.models.flatMap((m,k)=>m.sleeves.flatMap((a,j)=>a.ledger.map(r=>({...r,rule:names12[k],coin:names[assets6[j]]})))).sort((x,y)=>y.end-x.end)
 return list.length?'<div class="scroll tall" tabindex="0" role="region" aria-label="Closed trades"><table><thead><tr>'+['Rule','Coin','Bought','Sold','Buy price','Sell price','Result'].map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+list.map(r=>'<tr>'+[r.rule,r.coin,day(r.start),day(r.end),usd(r.buy),usd(r.sell)].map(v=>'<td>'+v+'</td>').join('')+'<td class="'+tone(r.net)+'">'+signed(r.net)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="note">No closed trades yet. These rules trade rarely, so the first may take weeks.</p>'
}
function showSlow(){
 const s=cloudState?.slow
 $('slow').innerHTML=s?slowTable(s):'';$('slowtrades').innerHTML=s?slowTrades(s):''
 $('slownote').textContent=cloudState===null?missing:!s?'Waiting for the first update.':(Date.now()/1000-s.seen>100000?'Delayed. ':'')+(s.last?'Running since '+date(s.start)+'. Prices to '+date(s.last)+', '+gaps(s.gaps)+'.':'The test starts at the next daily close, '+date(s.start)+'.')+' The weekly rules next decide '+date(monday(s.seen))+'.'
 const c=cloudState?.checked
 $('health').textContent=cloudState===null?missing:c?'Last updated '+date(c)+'.'+(cloudState.failures?.length?' Not updated in that run: '+cloudState.failures.join(', ').toLowerCase()+'.':''):'Waiting for the first update.'
 checks=cloudState?.ten||null
}
// The Market page: each rule's view of the chosen coin, and the number behind it.
function showSays(){
 const s=cloudState?.slow,j=assets6.indexOf(market),x=s?.views?.[j]
 $('saytitle').textContent='What the rules say about '+names[market]
 if(!x){$('says').textContent='';$('saynote').textContent=cloudState===null?missing:'Waiting for the rules.';return}
 const gap=x.p/x.avg-1,plain=n=>(100*Math.abs(n)).toFixed(1)+'%',held=s.models[3].sleeves[j].qty>0
 const trend='The price is '+plain(gap)+(gap<0?' below':' above')+' its 20-week average of '+usd(x.avg)+'.'
 const why=[trend,trend+(gap>0?' Recent swings allow '+Math.round(100*Math.min(1,.5/x.vol))+'% of a full position.':''),'It is '+(x.month<0?'down ':'up ')+plain(x.month)+' over four weeks.',held?'It sells on a daily close below '+usd(x.low)+'.':'It buys on a daily close above '+usd(x.high)+'.']
 const agrees=[gap>0,gap>0,x.month>0,held]
 $('says').innerHTML='<ul class="says">'+why.map((w,k)=>'<li><b>'+names12[k]+'</b><strong class="'+(agrees[k]?'in':'out')+'">'+(agrees[k]?'Hold':'Stay in cash')+'</strong><span>'+w+'</span></li>').join('')+'</ul>'
 $('saynote').textContent='Based on the daily close at '+date(s.seen)+'. The first three act once a week, next on '+date(monday(s.seen))+'. This is a paper test, not advice.'
}
$('since').onchange=()=>{$('slowresult').textContent=$('slowmsg').textContent=''}
$('runslow').onclick=async()=>{
 const start=Date.UTC(+$('since').value,0,1)/1000,end=Math.floor((Date.now()/1000-120)/86400)*86400,n=(end-start)/86400+141
 $('runslow').disabled=$('since').disabled=true;$('slowresult').textContent=''
 try{
 const series=[]
 for(const sym of assets6)series.push(await days(sym,n,end,k=>{$('slowmsg').textContent='Loading '+names[sym]+', '+k+' of '+n+' days'}))
 const s=advance12(start12(start),series)
 $('slowresult').innerHTML=slowTable(s)+'<h3>Closed trades, latest first</h3>'+slowTrades(s)
 $('slowmsg').textContent=day(start)+' to '+day(end)+', after fees and slippage.'
 }catch{$('slowmsg').textContent='Some daily prices are missing, so no result is shown. Try again later.'}
 finally{$('runslow').disabled=$('since').disabled=false}
}
$('retired').innerHTML=[['v0.3 minute breakout','30 days, by the minute',118,-454.02],['v0.4 filtered minute breakout','30 days, by the minute',34,-166.81],['v0.5 Three markets','450 days, hourly',292,-407.74],['v0.6 Best market','450 days, hourly',123,-585.06],['v0.7 Breakout','450 days, hourly',105,-215.18],['v0.7 Pullback','450 days, hourly',148,-229.44],['v0.8 1 hour, trailing stop','450 days, hourly',139,-172.6],['v0.8 4 hour, fixed target','450 days, hourly',45,-128.36],['v0.8 4 hour, trailing stop','450 days, hourly',45,-130.07],['v0.9 Mean reversion','450 days, hourly',216,-646.06],['v0.9 Dynamic','450 days, hourly',193,-709.42]].map(([n,p,t,v])=>'<tr><td>'+n+'</td><td class="loss">'+signed(v)+'</td><td>'+t+'</td><td>'+p+'</td></tr>').join('')

// Outcome check: what it decided at each signal, next to what happened afterwards.
let checks=null,checkView=0
const pct=n=>(n>=.00005?'+':'')+(100*(Math.abs(n)<.00005?0:n)).toFixed(2)+'%'
const reasons={'Expected loss':'similar trades lost money on average','Too close to call':'the average gain is within the margin of error','Not enough history':'fewer than 20 similar trades to go on','Expected gain':'similar trades made a clear gain'}
function showChecks(){
 for(const b of document.querySelectorAll('[data-check]'))b.setAttribute('aria-pressed',+b.dataset.check===checkView)
 $('checksum').textContent=$('checklist').textContent=''
 if(!checks){$('checknote').textContent=cloudState===null?missing:'Waiting for the first outcome check.';return}
 const list=checks.strategies[checkView],skipped=list.filter(s=>!s.ok),ended=skipped.filter(s=>s.net!==undefined),won=ended.filter(s=>s.net>0).length
 const mean=ended.reduce((n,s)=>n+s.net,0)/ended.length,count=(n,word)=>n+' '+word+(n===1?'':'s')
 $('checksum').textContent=!list.length?'No buy signals in the last 30 days.':count(list.length,'buy signal')+' in the last 30 days. The check would have bought '+(list.length-skipped.length||'none')+' and skipped '+(skipped.length||'none')+'.'+(ended.length?' The skipped ones that have finished '+(Math.abs(mean)<.00005?'broke even':(mean<0?'lost ':'made ')+pct(Math.abs(mean)).slice(1))+' on average, and '+won+' of '+ended.length+' would have won.':'')
 if(list.length)$('checklist').innerHTML='<div class="scroll tall checks" tabindex="0" role="region" aria-label="Buy signals and decisions"><table><thead><tr><th>Buy signal</th><th>Trend</th><th>Similar trades</th><th>Expected result</th><th>Decision</th><th>What happened</th></tr></thead><tbody>'+list.map(s=>
 '<tr><td><b>'+names[s.symbol]+'</b> <small>'+date(s.t)+'</small></td><td data-k="Trend">'+trends[s.regime]+'</td><td data-k="Similar trades">'+s.n+(s.win===undefined?'':', '+(100*s.win).toFixed(0)+'% won')+'</td><td data-k="Expected result" class="'+(s.avg===undefined?'':tone(s.avg*100))+'">'+(s.avg===undefined?'—':pct(s.avg)+' <small>± '+(100*s.margin).toFixed(2)+'</small>')+'</td><td data-k="Decision"><b>'+(s.ok?'Buy':'Skip')+'</b>, '+reasons[s.why]+'</td><td data-k="What happened" class="'+(s.net===undefined?'':tone(s.net*100))+'">'+(s.net===undefined?'Not finished':pct(s.net))+'</td></tr>').join('')+'</tbody></table></div>'
 $('checknote').textContent=(Date.now()/1000-checks.last>7200?'Delayed. ':'')+'Checked against prices to '+date(checks.last)+'. Results are percentages of the amount traded, after costs.'
}
for(const b of document.querySelectorAll('[data-check]'))b.onclick=()=>{checkView=+b.dataset.check;showChecks()}
showChecks()

function openView(){
 const id=['market','strategies','backtests','guide'].find(v=>'#'+v===location.hash)||'market'
 for(const v of document.querySelectorAll('.view'))v.hidden=v.id!=='view-'+id
 for(const l of document.querySelectorAll('nav a'))l.getAttribute('href')==='#'+id?l.setAttribute('aria-current','page'):l.removeAttribute('aria-current')
 scrollTo(0,0)
}
onhashchange=openView;openView()
jobCheck();setInterval(jobCheck,300000);select('BTC');cloud();setInterval(poll,20000);setInterval(cloud,120000)
