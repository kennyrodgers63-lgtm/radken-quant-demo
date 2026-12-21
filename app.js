let plotted=[]
const $=id=>document.getElementById(id)
const usd=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const signed=n=>(n>=.005?'+':'')+usd(Math.abs(n)<.005?0:n)
const tone=n=>n>=.005?'gain':n<=-.005?'loss':''
const date=t=>new Date(t*1000).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
const clock=t=>new Date(t*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})
const names={BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana'}
const gaps=n=>n?n+(n===1?' gap':' gaps')+' in the data':'no gaps in the data'
const items=list=>list.map(([k,v,c])=>'<div><dt>'+k+'</dt><dd class="'+(c||'')+'">'+v+'</dd></div>').join('')
const facts=list=>'<dl class="facts">'+items(list)+'</dl>'
const metrics=a=>[['Net result',signed(value(a)-10000),tone(value(a)-10000)],['Closed trades',a.closed],['Win rate',a.closed?(100*a.wins/a.closed).toFixed(1)+'%':'—'],['Max drawdown',(100*a.dd).toFixed(2)+'%'],['Fees',usd(a.fees)]]
// Every comparison uses this table. Bars share one scale and start from the $10,000 line.
function race(rows,cost='Fees'){
 const most=Math.max(1,...rows.map(r=>Math.abs(r.net)))
 return '<div class="race"><table><thead><tr><th>Strategy</th><th class="track">Loss or gain from $10,000</th><th>Net</th><th>Closed</th><th>Win rate</th><th>Drawdown</th><th>'+cost+'</th></tr></thead><tbody>'+rows.map(r=>
 '<tr><td><b>'+r.name+'</b>'+(r.now?'<small>'+r.now+'</small>':'')+'</td><td class="track"><div class="lane">'+(tone(r.net)?'<i class="'+(r.net>0?'up':'down')+'" style="width:'+(49*Math.abs(r.net)/most).toFixed(2)+'%"></i>':'')+'</div></td><td class="net '+tone(r.net)+'">'+signed(r.net)+'</td>'+
 [['Closed',r.closed],['Win rate',r.closed?(100*r.wins/r.closed).toFixed(1)+'%':'—'],['Drawdown',(100*r.dd).toFixed(2)+'%'],[cost,usd(r.fees)]].map(([k,v])=>'<td class="m" data-k="'+k+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
const entry=(name,a,now)=>({name,now,net:value(a)-10000,closed:a.closed,wins:a.wins,dd:a.dd,fees:a.fees})
let a,key,market,version=0,busy=0,online=false
function save(){
 try{localStorage.setItem(key,JSON.stringify(a));$('saved').textContent='Saved in this browser.'}
 catch{$('saved').textContent='This browser is blocking storage, so the account lasts until you close the page.'}
}
function render(){
 $('status').textContent=a.paused?'Paused':!online?'Waiting for prices':a.locked?'Stopped until the next UTC day by the risk limit':'Trading automatically'
 $('toggle').textContent=a.paused?'Resume':'Pause'
 $('stop').disabled=!a.qty
 $('balance').textContent=usd(value(a))
 $('stats').innerHTML=items([...metrics(a),['Cash',usd(a.cash)]])
 $('trigger').style.visibility=$('triggerLabel').style.visibility=a.qty||!plotted.length?'hidden':'visible'
 $('position').innerHTML=a.qty?facts([['Holding',a.qty.toFixed(6)+' '+market],['Bought at',usd(a.entry)],['Stop',usd(a.entry*.98)],['Target',usd(a.entry*1.04)]]):'<p>None. The account is in cash.</p>'
 $('log').innerHTML=a.history.length?'<table><thead><tr><th>Time</th><th>Action</th><th>Price</th><th>Result</th></tr></thead><tbody>'+a.history.map(h=>'<tr><td>'+date(h.time)+'</td><td>'+(h.side==='Buy'?'Bought':'Sold: '+(sold[h.side]||h.side))+'</td><td>'+usd(h.price)+'</td><td class="'+(h.side==='Buy'?'':tone(h.net))+'">'+(h.side==='Buy'?'':signed(h.net))+'</td></tr>').join('')+'</tbody></table>':'<p>No trades yet. The first appears when the price closes above its previous ten closes.</p>'
}
const sold={Trend:'trend ended',Stop:'stop loss',Target:'target reached',Manual:'closed by you','Daily limit':'daily limit',End:'end of test'}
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
 const y=v=>230-220*(v-low)/range
 $('line').setAttribute('points',points.map((v,i)=>[800*i/59,y(v)].join(',')).join(' '))
 $('low').textContent='Hour low '+usd(low);$('high').textContent='Hour high '+usd(high)
 const change=p-points[0]
 $('move').innerHTML='<strong>'+signed(change)+' ('+(change>0?'+':'')+(100*change/points[0]).toFixed(2)+'%)</strong> over the last hour'
 // The next minute must close above this for v0.3 to buy.
 const trigger=Math.max(...points.slice(-10))
 $('trigger').setAttribute('y1',y(trigger));$('trigger').setAttribute('y2',y(trigger))
 $('triggerLabel').textContent='Buy signal above '+usd(trigger)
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
 const {bars,venue}=await candles(market,a.source)
 if(id!==version)return
 if(bars.at(-1)[0]<a.last)throw Error()
 online=true;a.source=venue;show(bars,venue)
 if(!a.paused)step(a,bars,bars.length-1)
 save()
 }catch{if(id===version){online=false;$('feed').textContent='Prices are unavailable or out of date. Trading is on hold while we retry.'}}
 finally{if(id===version){busy=0;render()}}
}
function select(pair){
 $('era').disabled=false;$('run90').disabled=false;$('results').textContent='';$('notice').textContent=''
 $('offset').disabled=false;$('long').disabled=false;$('daytest').textContent=$('daynote').textContent='';version++;market=pair;key='rq03-'+market;online=false
 try{a=JSON.parse(localStorage.getItem(key))||account()}catch{a=account()}
 for(const id of ['quote','move','triggerLabel','low','high','readout','period','bt','saved'])$(id).textContent=''
 plotted=[];$('trigger').style.visibility=$('cursor').style.visibility='hidden'
 for(const b of document.querySelectorAll('[data-pair]'))b.setAttribute('aria-pressed',b.dataset.pair===market)
 $('line').setAttribute('points','');$('feed').textContent='Connecting…';render();poll()
}
for(const b of document.querySelectorAll('[data-pair]'))b.onclick=()=>{if(b.dataset.pair!==market)select(b.dataset.pair)}
$('toggle').onclick=()=>{a.paused=!a.paused;save();render();if(!a.paused)poll()}
$('stop').onclick=()=>{a.paused=true;exitTrade(a,'Manual');save();render()}
async function cloud(){
 try{
 const res=await fetch('https://raw.githubusercontent.com/kennyrodgers63-lgtm/radken-quant-demo/paper-state/state.json?refresh='+Math.floor(Date.now()/120000),{cache:'no-store'})
 if(!res.ok)throw Error()
 const s=await res.json();health5(s)
 $('trial').innerHTML=s.trial?report(s.trial.old,s.trial.candidate,true)+'<p class="note">Running since '+date(s.trial.start)+', '+gaps(s.trial.gaps)+'.</p>':'<p class="note">Waiting for the first paired run.</p>'
 $('remote').innerHTML=facts([['Balance',usd(value(s))],...metrics(s)])+'<p class="note">'+(Date.now()/1000-s.last>2700?'Delayed. ':'')+s.source+' prices to '+date(s.last)+', '+gaps(s.gaps||0)+'.</p>'
 }catch{
 checks=null;showChecks();$('checknote').textContent='Cloud results could not be loaded. We retry every two minutes.'
 for(const id of ['regimes','live9','live8','forward6','trial','remote','hourlyCloud'])$(id).textContent=''
 for(const id of ['reg9','clock8','now6'])$(id).textContent='Cloud results could not be loaded. We retry every two minutes.'
 $('health').textContent='Cloud results could not be loaded. Your practice account is not affected.'
 for(const id of ['trial','remote','hourlyCloud'])$(id).innerHTML='<p class="note">Cloud results could not be loaded.</p>'
 }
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
function cloud6(s){
 const n=s.nine,late=(t,limit)=>Date.now()/1000-t>limit?'Delayed. ':''
 $('regimes').innerHTML=n?.regimes?n.regimes.split(' · ').map(r=>{const [sym,tag]=r.split(' ');return '<span>'+names[sym]+' <b>'+trends[tag]+'</b></span>'}).join(''):''
 $('reg9').textContent=n?late(n.last,5400)+'Running since '+date(n.start)+'. Prices to '+date(n.last)+', '+gaps(n.gaps)+'.':'Waiting for the first update.'
 $('live9').innerHTML=n?table6(n,9,true):''
 const x=s.eight
 $('clock8').textContent=x&&!x.last?'Started '+date(x.start)+'. The first four-hour update has not arrived yet.':x?late(x.last,16200)+'Running since '+date(x.start)+'. Prices to '+date(x.last)+', '+gaps(x.gaps)+'. Updates every four hours.':'Waiting for the first four-hour update.'
 $('live8').innerHTML=x?table6(x,true,true):''
 const a=s.seven
 $('now6').textContent=a?late(a.last,5400)+'Running since '+date(a.start)+'. Prices to '+date(a.last)+', '+gaps(a.gaps)+'.':'Waiting for the first three-market update.'
 $('forward6').innerHTML=a?table6(a,false,true):''
}

function health5(s){cloud6(s);checks=s.ten||null;showChecks()
 const now=Date.now()/1000,age=Math.floor((now-s.last)/60)
 $('health').textContent=(age>30?'Delayed: minute':'Minute')+' prices are '+(age<120?age+' minutes':Math.floor(age/60)+' hours')+' old.'+(s.failures?.length?' Unavailable in the last run: '+s.failures.join(', ').toLowerCase()+'.':'')
 const h=s.hour
 $('hourlyCloud').innerHTML=h?table5('Bitcoin, hourly',h.accounts,true)+'<p class="note">'+(now-h.last>5400?'Delayed. ':'')+'Running since '+date(h.start)+'. Prices to '+date(h.last)+', '+gaps(h.gaps)+'. Latest v0.5 reading: '+signal5(h.accounts[2])+'.</p>':'<p class="note">Waiting for the first hourly update.</p>'
}

// Outcome check: what it decided at each signal, next to what happened afterwards.
let checks=null,checkView=0
const pct=n=>(n>=.00005?'+':'')+(100*(Math.abs(n)<.00005?0:n)).toFixed(2)+'%'
const reasons={'Expected loss':'similar trades lost money on average','Too close to call':'the average gain is within the margin of error','Not enough history':'fewer than 20 similar trades to go on','Expected gain':'similar trades made a clear gain'}
function showChecks(){
 for(const b of document.querySelectorAll('[data-check]'))b.setAttribute('aria-pressed',+b.dataset.check===checkView)
 $('checksum').textContent=$('checklist').textContent=''
 if(!checks){$('checknote').textContent='Waiting for the first outcome check.';return}
 const list=checks.strategies[checkView],skipped=list.filter(s=>!s.ok),ended=skipped.filter(s=>s.net!==undefined),won=ended.filter(s=>s.net>0).length
 const mean=ended.reduce((n,s)=>n+s.net,0)/ended.length,count=(n,word)=>n+' '+word+(n===1?'':'s')
 $('checksum').textContent=!list.length?'No buy signals in the last 30 days.':count(list.length,'buy signal')+' in the last 30 days. The check would have bought '+(list.length-skipped.length||'none')+' and skipped '+(skipped.length||'none')+'.'+(ended.length?' The skipped ones that have finished '+(Math.abs(mean)<.00005?'broke even':(mean<0?'lost ':'made ')+pct(Math.abs(mean)).slice(1))+' on average, and '+won+' of '+ended.length+' would have won.':'')
 if(list.length)$('checklist').innerHTML='<div class="scroll tall checks" tabindex="0" role="region" aria-label="Buy signals and decisions"><table><thead><tr><th>Buy signal</th><th>Trend</th><th>Similar trades</th><th>Expected result</th><th>Decision</th><th>What happened</th></tr></thead><tbody>'+list.map(s=>
 '<tr><td><b>'+names[s.symbol]+'</b> <small>'+date(s.t)+'</small></td><td data-k="Trend">'+trends[s.regime]+'</td><td data-k="Similar trades">'+s.n+(s.win===undefined?'':', '+(100*s.win).toFixed(0)+'% won')+'</td><td data-k="Expected result" class="'+(s.avg===undefined?'':tone(s.avg*100))+'">'+(s.avg===undefined?'—':pct(s.avg)+' <small>± '+(100*s.margin).toFixed(2)+'</small>')+'</td><td data-k="Decision"><b>'+(s.ok?'Buy':'Skip')+'</b>, '+reasons[s.why]+'</td><td data-k="What happened" class="'+(s.net===undefined?'':tone(s.net*100))+'">'+(s.net===undefined?'Not finished':pct(s.net))+'</td></tr>').join('')+'</tbody></table></div>'
 $('checknote').textContent=(Date.now()/1000-checks.last>7200?'Delayed. ':'')+'Checked against prices to '+date(checks.last)+'. Results are percentages of the amount traded, after costs. The accounts above do not follow this check yet.'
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
