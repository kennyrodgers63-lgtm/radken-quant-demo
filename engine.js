function account(){return {cash:10000,qty:0,cost:0,entry:0,price:0,last:0,day:-1,base:10000,peak:10000,dd:0,fees:0,wins:0,closed:0,loss:0,locked:false,history:[],source:''}}
function value(a){return a.cash+a.qty*a.price}
function trade(a,side,net=0){
 a.history.unshift({time:a.last,side,price:a.price,net})
 if(a.history.length>500)a.history.pop()
}
function exitTrade(a,reason){
 if(!a.qty)return
 const gross=a.qty*a.price,net=gross*.999-a.cost
 a.cash+=gross*.999;a.fees+=gross*.001;a.qty=0;a.closed++
 if(net>0)a.wins++
 a.loss=net<0?a.loss+1:0
 trade(a,reason,net)
 if(a.loss>=3||value(a)<=a.base*.97)a.locked=true
 measure(a)
}
function measure(a){a.peak=Math.max(a.peak,value(a));a.dd=Math.max(a.dd,1-value(a)/a.peak)}
function step(a,bars,i,filtered=false){
 const [time,p]=bars[i]
 if(time<=a.last||i<(filtered?30:10))return
 if(filtered && a.loss>=1)a.locked=true
 const window30=filtered?bars.slice(i-30,i).map(r=>r[1]):[]
 const mean=xs=>xs.reduce((s,p)=>s+p,0)/xs.length
 const day=Math.floor(time/86400)
 if(day!==a.day){a.day=day;a.base=value(a);a.loss=0;a.locked=false}
 a.price=p;a.last=time
 const prev=bars.slice(i-10,i).map(r=>r[1])
 if(value(a)<=a.base*.97)a.locked=true
 if(a.locked)exitTrade(a,'Daily limit')
 else if(a.qty){
 if(p<=a.entry*.98)exitTrade(a,'Stop')
 else if(p>=a.entry*1.04)exitTrade(a,'Target')
 else if(filtered?p<mean(window30.slice(-15)):p<mean(prev.slice(-5)))exitTrade(a,'Trend')
 }else if(filtered ? p>Math.max(...window30) &&
 mean(prev)>mean(window30) && p/Math.min(...window30)>=1.004 &&
 (!a.history.length||time-a.history[0].time>=900) : p>Math.max(...prev)){
 a.cost=a.cash*.2;a.cash-=a.cost;a.entry=p;a.qty=a.cost*.999/p;a.fees+=a.cost*.001;trade(a,'Buy')
 }
 if(filtered && a.loss>=1)a.locked=true
 measure(a)
}
function validate(raw,now,limit=75){
 const rows=raw.map(r=>[Number(r[0])+60,Number(r[4])]).filter(r=>r[0]<=now).sort((a,b)=>a[0]-b[0])
 if(rows.length<60||now-rows.at(-1)[0]>limit||rows.some(([t,p],i)=>!Number.isFinite(p)||p<=0||!Number.isInteger(t)||t%60||i&&t-rows[i-1][0]!==60))throw Error('Missing or stale minutes')
 return rows
}
async function candles(symbol,source){
 for(const venue of source?[source]:['Coinbase','Kraken']){
 try{
 const url=venue==='Coinbase'?'https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles?granularity=60':'https://api.kraken.com/0/public/OHLC?pair='+(symbol==='BTC'?'XBT':symbol)+'USD&interval=1'
 const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)})
 if(!res.ok)continue
 const data=await res.json()
 // For display only, so a feed running a few minutes late is still useful.
 const bars=validate(venue==='Coinbase'?data:Object.values(data.result).find(Array.isArray),Date.now()/1000,300)
 return {bars,venue}
 }catch{}
 }
 throw Error('Feed unavailable for '+symbol)
}
if(typeof module!=='undefined')module.exports={account,step,candles,value}

function compare(bars){
 const old=account(),candidate=account()
 for(let i=30;i<bars.length;i++){
 step(old,bars,i)
 step(candidate,bars,i,true)
 }
 exitTrade(old,'End');exitTrade(candidate,'End')
 return [old,candidate]
}
function hourly(raw,end,n){
 const map=new Map()
 for(const row of raw){
 const [start,l,h,o,c,v]=row.map(Number),t=start+3600
 if(t>end||t<=end-n*3600)continue
 if(![start,l,h,o,c,v].every(Number.isFinite)||start%3600||l<=0||h<Math.max(o,c)||l>Math.min(o,c)||v<0)throw Error('Invalid hourly prices')
 map.set(t,[t,c,h,l,v])
 }
 const bars=[...map.values()].sort((a,b)=>a[0]-b[0])
 if(bars.length!==n||bars.some(([t],i)=>t!==end-(n-1-i)*3600))throw Error('Incomplete hourly history')
 return bars
}
async function hours(symbol,n,end,progress=()=>{}){
 const all=[]
 for(let j=0;j<n;j+=275){
 progress(j,n)
 const start=end-(n-j)*3600,until=Math.min(end,start+275*3600)
 const url='https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles?granularity=3600&start='+new Date(start*1000).toISOString()+'&end='+new Date(until*1000).toISOString()
 for(let trial=0;trial<3;trial++){
 try{
 const res=await fetch(url,{signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error('Coinbase '+res.status)
 all.push(...await res.json());break
 }catch(e){if(trial===2)throw e;await new Promise(r=>setTimeout(r,1200*(trial+1)))}
 }
 }
 return hourly(all,end,n)
}
function indicators(rows,i){
 const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
 const prior=rows.slice(i-50,i),prices=prior.map(r=>r[1])
 let up=0,down=0,tr=0
 for(let j=i-13;j<=i;j++){
 const [,c,h,l]=rows[j],prev=rows[j-1][1]
 up+=Math.max(0,c-prev);down+=Math.max(0,prev-c)
 tr+=Math.max(h,prev)-Math.min(l,prev)
 }
 const v=avg(prior.slice(-20).map(r=>r[4]))
 return {fast:avg(prices.slice(-20)),slow:avg(prices),high:Math.max(...prices.slice(-20)),rsi:up+down?100*up/(up+down):50,atr:tr/14,volume:v?rows[i][4]/v:0}
}
function adaptive(a,rows,i){
 const [t,p]=rows[i]
 if(i<50||a.last>=t)return
 const day=Math.floor(t/86400)
 if(a.day!==day){a.day=day;a.base=value(a);a.locked=false;a.loss=0}
 a.last=t;a.price=p
 const x=indicators(rows,i)
 a.signals=x
 const trend=x.fast>x.slow&&p>x.fast,vol=x.atr/p
 a.regime=!trend?'Weak trend':vol<.002||vol>.03?'Volatility filter':'Uptrend'
 if(value(a)<=a.base*.97)a.locked=true
 if(a.locked)exitTrade(a,'Daily limit')
 else if(a.qty){
 if(p<=a.stop)exitTrade(a,'ATR stop')
 else if(p<x.fast)exitTrade(a,'Trend exit')
 else a.stop=Math.max(a.stop,p-2*x.atr)
 }else if(a.regime==='Uptrend'&&x.rsi>=52&&x.rsi<=75&&x.volume>=1.15&&p>x.high){
 const distance=Math.min(.04*p,Math.max(.008*p,2*x.atr))
 a.cost=Math.min(a.cash*.2,a.cash*.003*p/distance)
 a.entry=p;a.stop=p-distance;a.qty=a.cost*.999/p;a.cash-=a.cost;a.fees+=a.cost*.001;trade(a,'Buy')
 }
 if(a.loss>=1)a.locked=true
 measure(a)
}
function portfolio(){return [account(),account(),account()]}
function advance(list,rows,i){
 step(list[0],rows,i);step(list[1],rows,i,true);adaptive(list[2],rows,i)
}
function evaluateWindow(rows,start,end){
 const list=portfolio()
 for(let i=start;i<end;i++)advance(list,rows,i)
 list.forEach(a=>exitTrade(a,'End'))
 return list
}
if(typeof module!=='undefined')Object.assign(module.exports,{hours,portfolio,advance,hourly,adaptive,evaluateWindow})

if(typeof module!=='undefined')module.exports.validate=validate
const assets6=['BTC','ETH','SOL']
function start6(){
 const base=portfolio()
 for(const a of base)a.cash=a.base=a.peak=10000/3
 return {base,pick:account(),held:-1,peak:10000,dd:0,last:0,gaps:0,active:0,total:0}
}
function mark6(s){
 const v=s.base.reduce((n,a)=>n+value(a),0)
 s.peak=Math.max(s.peak,v);s.dd=Math.max(s.dd,1-v/s.peak)
}
function rank6(series,i){
 return series.map((rows,j)=>{
 const x=indicators(rows,i),p=rows[i][1],r=p/rows[i-24][1]-1,vol=x.atr/p
 const rising=x.fast>x.slow&&p>x.fast&&r>0
 const ready=rising&&vol>=.002&&vol<=.03&&x.rsi>=52&&x.rsi<=75&&x.volume>=1.15&&p>x.high
 return {j,rising,ready,score:r/vol||0}
 })
}
function update6(s,series,i){
 const t=series[0][i][0]
 if(i<50||s.last>=t)return
 if(series.some(rows=>rows[i][0]!==t))throw Error('Unaligned prices')
 if(s.last&&t-s.last>3600)s.gaps++
 if(!s.start)s.start=t
 s.last=t;s.total++
 s.base.forEach((a,j)=>adaptive(a,series[j],i));mark6(s)
 const ranks=rank6(series,i),broad=ranks.filter(r=>r.rising).length
 const best=ranks.filter(r=>r.ready).sort((a,b)=>b.score-a.score)[0]
 const a=s.pick
 s.broad=broad
 if(s.held>=0){
 adaptive(a,series[s.held],i)
 if(!a.qty)s.held=-1
 }else if(broad>=2&&best){
 adaptive(a,series[best.j],i)
 if(a.qty)s.held=best.j
 }
 if(a.qty)s.active++
 s.status=a.qty?'Holding '+assets6[s.held]:a.locked&&a.day===Math.floor(t/86400)?'Cash · daily pause':broad<2?'Cash · weak market breadth':'Cash · waiting for breakout'
}
function replay6(series){
 const s=start6()
 for(let i=50;i<series[0].length;i++)update6(s,series,i)
 for(const a of [...s.base,s.pick])exitTrade(a,'End')
 mark6(s);return s
}
if(typeof module!=='undefined')Object.assign(module.exports,{start6,update6,replay6})
function start7(){return {...start6(),models:[account(),account()]}}
function enter7(a,j,p,t,d){
 const cost=Math.min(a.cash*.10,a.cash*.0015/(d/p+.002))
 a.asset=j;a.price=a.entry=p;a.cost=cost;a.qty=cost*.999/p
 a.cash-=cost;a.fees+=cost*.001;a.stop=p-d;a.risk=d;a.opened=t
 trade(a,'Buy '+assets6[j]);measure(a)
}
function model7(a,series,i,mode){
 const t=series[0][i][0]
 if(t<=a.last)return
 const day=Math.floor(t/86400)
 if(day!==a.day){a.day=day;a.base=value(a);a.locked=false;a.loss=0}
 a.last=t
 if(a.qty){
 const bars=series[a.asset],p=bars[i][1],x=indicators(bars,i)
 a.price=p
 const reason=value(a)<=a.base*.97?'Daily limit':p<=a.stop?'Stop':mode===1&&p>=a.entry+2*a.risk?'Target':p<x.slow?'Trend exit':t-a.opened>=72*3600?'Time exit':''
 if(reason){
 exitTrade(a,reason)
 a.next=t+12*3600
 if(a.loss)a.locked=true
 }else if(mode!==1)a.stop=Math.max(a.stop,p-3*x.atr)
 measure(a);return
 }
 if(a.locked||t<(a.next||0))return
 const options=[]
 for(let j=0;j<3;j++){
 const bars=series[j],p=bars[i][1],x=indicators(bars,i),vol=x.atr/p
 if(!(x.fast>x.slow&&p>x.fast&&vol>=.003&&vol<=.025))continue
 const signal=mode===0?p>Math.max(...bars.slice(i-48,i).map(r=>r[1]))&&x.volume>=1.2:
 bars[i-1][1]<=x.fast&&x.rsi>=45&&x.rsi<=65
 if(signal)options.push({j,p,d:Math.max(.012*p,2.5*x.atr),score:(x.fast-x.slow)/x.atr})
 }
 const best=options.sort((a,b)=>b.score-a.score)[0]
 if(best)enter7(a,best.j,best.p,t,best.d)
}
function update7(s,series,i){
 if(i<50||series[0][i][0]<=s.last)return
 update6(s,series,i)
 s.models.forEach((a,k)=>model7(a,series,i,k))
}
function replay7(series){
 const s=start7()
 for(let i=50;i<series[0].length;i++)update7(s,series,i)
 for(const a of [...s.base,s.pick,...s.models])exitTrade(a,'End')
 mark6(s);return s
}
if(typeof module!=='undefined')Object.assign(module.exports,{start7,update7,replay7,enter7})
function group4(rows){
 const out=[]
 for(let i=3;i<rows.length;i++){
 const t=rows[i][0]
 if(t%14400)continue
 const pack=rows.slice(i-3,i+1)
 if(pack.some((r,j)=>r[0]!==t-(3-j)*3600))throw Error('Incomplete 4h bar')
 out.push([t,rows[i][1],Math.max(...pack.map(r=>r[2])),Math.min(...pack.map(r=>r[3])),pack.reduce((v,r)=>v+r[4],0)])
 }
 return out
}
function advance8(prev,series,replay=false){
 const grouped=series.map(group4),end=grouped[0].at(-1)[0]
 const s=prev||{models:Array.from({length:4},()=>account()),last:0,gaps:0,start:replay?end-2160*3600:end}
 const first=s.last||s.start
 if(first>=end)return s
 if(first<grouped[0][49][0])s.gaps++
 const cutoff=Math.max(first,grouped[0][49][0])
 for(const [k,sets] of [series,grouped].entries()){
 for(let i=50;i<sets[0].length;i++){
 const t=sets[0][i][0]
 if(t<=cutoff||t>end)continue
 if(sets.some(rows=>rows[i][0]!==t))throw Error('Unaligned bars')
 model7(s.models[k*2],sets,i,1)
 model7(s.models[k*2+1],sets,i,2)
 }
 }
 s.last=end
 if(replay)for(const m of s.models)exitTrade(m,'End')
 return s
}
if(typeof module!=='undefined')Object.assign(module.exports,{advance8,group4})
function bands9(rows,i){
 const x=indicators(rows,i),p=rows[i][1],prev=rows[i-1][1]
 const sd=Math.sqrt(rows.slice(i-20,i).reduce((s,r)=>s+(r[1]-x.fast)**2,0)/20)
 const low=x.fast-2*sd
 const regime=x.fast-x.slow>x.atr?'up':x.slow-x.fast>x.atr?'down':'range'
 return {...x,p,regime,low,rebound:sd>0&&prev<low&&p>=low&&p<x.fast,trend:prev<=x.fast&&p>x.fast&&x.rsi>=45&&x.rsi<=65}
}
function order9(a,j,p,t,buy,amount=0){
 a.price=p;a.last=t
 if(buy){
 a.cost=amount;a.cash-=amount;a.qty=amount*.999/(p*1.0005);a.asset=j;a.entry=p;a.opened=t
 a.fees+=amount-a.qty*p
 }else{
 const gross=a.qty*p,net=gross*.9995*.999
 if(a.ledger){
 const move=a.qty*(p-a.entry)
 a.ledger.push({symbol:assets6[j],start:a.opened,end:t,buy:a.entry,sell:p,regime:a.tag,reason:a.reason||'Window end',gross:move,costs:move-(net-a.cost),net:net-a.cost})
 }
 a.cash+=net;a.fees+=gross-net;a.qty=0;a.closed++;if(net>a.cost)a.wins++
 a.next=t+43200
 }
 measure(a)
}
const signal9=(x,dynamic)=>x.atr>0&&(!dynamic?x.rebound:x.regime==='up'?x.trend:x.regime==='range'&&x.rebound)
const stop9=x=>Math.max(.012,2.5*x.atr/x.p)
function exit9(a,x,t){return x.p<=a.stop?'Stop':t-a.opened>=72*3600?'72 hours':(a.follow?x.p<x.slow:x.p>=x.fast)?a.follow?'Trend exit':'Mean reached':''}
function advance9(old,series,replay=false){
 const end=series[0].at(-1)[0],s=old||{models:[account(),account(),account()],last:0,start:replay?end-2160*3600:end,gaps:0}
 const [mean,dyn,hold]=s.models
 if(replay){mean.ledger=[];dyn.ledger=[]}
 for(let i=50;i<series[0].length;i++){
 const t=series[0][i][0]
 if(t<s.start||t<=s.last)continue
 if(series.some(r=>r[i][0]!==t))throw Error('Alignment')
 if(s.last&&t-s.last!==3600)s.gaps++
 const signals=series.map(r=>bands9(r,i))
 s.regimes=signals.map((x,j)=>assets6[j]+' '+x.regime).join(' · ')
 const basket=signals.reduce((n,x,j)=>n+x.p/(s.initial?.[j]||x.p),0)/3
 if(!s.last){s.initial=signals.map(x=>x.p);order9(hold,0,1,t,true,10000)}
 hold.price=basket;measure(hold)
 const first=!s.last;s.last=t
 if(first)continue
 for(const a of [mean,dyn]){
 if(a.qty){
 const x=signals[a.asset];a.price=x.p
 const reason=exit9(a,x,t)
 if(reason){a.reason=reason;order9(a,a.asset,x.p,t,false)}
 else if(a.follow)a.stop=Math.max(a.stop,x.p-3*x.atr)
 measure(a);continue
 }
 if(t<a.next)continue
 const best=signals.map((x,j)=>({...x,j})).filter(x=>signal9(x,a===dyn)).sort((x,y)=>y.volume-x.volume)[0]
 if(!best)continue
 const d=stop9(best)
 order9(a,best.j,best.p,t,true,a.cash*Math.min(.1,.0015/(d+.003)))
 a.tag=best.regime;a.reason='';a.stop=best.p*(1-d);a.follow=a===dyn&&best.regime==='up'
 }
 }
 if(replay)for(const a of s.models)if(a.qty)order9(a,a.asset,a.price,end,false)
 return s
}
if(typeof module!=='undefined')module.exports.advance9=advance9

// v1.1 outcome check: before buying, look at how similar finished setups ended after costs.
const check10={days:180,min:20}
function setups10(series,signals,dynamic=false){
 const done=[];done.open=[]
 series.forEach((rows,j)=>{
 let open=null
 for(let i=50;i<rows.length;i++){
 const t=rows[i][0],x=signals[j][i]
 if(open){if(exit9(open,x,t)){done.push({j,regime:open.regime,start:open.opened,end:t,net:x.p*.9995*.999*.999/(open.entry*1.0005)-1});open=null}else if(open.follow)open.stop=Math.max(open.stop,x.p-3*x.atr)}
 else if(signal9(x,dynamic))open={entry:x.p,stop:x.p*(1-stop9(x)),opened:t,regime:x.regime,follow:dynamic&&x.regime==='up'}
 }
 if(open)done.open.push({j,regime:open.regime,start:open.opened})
 })
 return done.sort((a,b)=>a.end-b.end)
}
function expect10(done,t,regime){
 // Only setups that had already closed by now. Never the future.
 const known=done.filter(d=>d.end<=t&&d.end>t-check10.days*86400),same=known.filter(d=>d.regime===regime)
 const used=same.length>=check10.min?same:known,n=used.length
 if(n<check10.min)return {n,ok:false,why:'Not enough history'}
 const avg=used.reduce((s,d)=>s+d.net,0)/n,sd=Math.sqrt(used.reduce((s,d)=>s+(d.net-avg)**2,0)/(n-1))
 const margin=sd/Math.sqrt(n),ok=avg-margin>0
 return {n,avg,margin,win:used.filter(d=>d.net>0).length/n,ok,why:ok?'Expected gain':avg>0?'Too close to call':'Expected loss'}
}
// Replays Mean reversion or Dynamic with the check. Rows before start are history only.
function replay10(series,start,checked=true,dynamic=false){
 const a=account(),skipped=[],signals=series.map(rows=>rows.map((_,i)=>i<50?null:bands9(rows,i))),done=setups10(series,signals,dynamic)
 a.ledger=[]
 for(let i=50;i<series[0].length;i++){
 const t=series[0][i][0]
 if(series.some(r=>r[i][0]!==t))throw Error('Alignment')
 if(t<=start)continue
 const now=signals.map(s=>s[i])
 if(a.qty){
 const x=now[a.asset];a.price=x.p
 const reason=exit9(a,x,t)
 if(reason){a.reason=reason;order9(a,a.asset,x.p,t,false)}
 else if(a.follow)a.stop=Math.max(a.stop,x.p-3*x.atr)
 measure(a);continue
 }
 if(t<a.next)continue
 const best=now.map((x,j)=>({...x,j})).filter(x=>signal9(x,dynamic)).sort((x,y)=>y.volume-x.volume)[0]
 if(!best)continue
 const view=expect10(done,t,best.regime)
 if(checked&&!view.ok){skipped.push({t,symbol:assets6[best.j],...view});continue}
 const d=stop9(best)
 order9(a,best.j,best.p,t,true,a.cash*Math.min(.1,.0015/(d+.003)))
 a.tag=best.regime;a.reason='';a.stop=best.p*(1-d);a.follow=dynamic&&best.regime==='up'
 }
 if(a.qty)order9(a,a.asset,a.price,series[0].at(-1)[0],false)
 return {account:a,skipped,done}
}
// Every buy signal of the last 30 days: what the check decided then, and how the trade ended.
const hours10=5160
function panel10(series){
 const last=series[0].at(-1)[0],signals=series.map(rows=>rows.map((_,i)=>i<50?null:bands9(rows,i)))
 if(series.some(rows=>rows.length!==series[0].length||rows.at(-1)[0]!==last))throw Error('Alignment')
 const round=n=>Math.round(n*1e6)/1e6
 return {last,strategies:[false,true].map(dynamic=>{
 const done=setups10(series,signals,dynamic)
 return [...done,...done.open].filter(s=>s.start>last-30*86400).sort((a,b)=>b.start-a.start).map(s=>{
 const v=expect10(done,s.start,s.regime)
 return {t:s.start,symbol:assets6[s.j],regime:s.regime,n:v.n,ok:v.ok,why:v.why,...(v.avg===undefined?{}:{avg:round(v.avg),margin:round(v.margin),win:round(v.win)}),...(s.net===undefined?{}:{net:round(s.net)})}
 })
 })}
}
if(typeof module!=='undefined')Object.assign(module.exports,{panel10,hours10,setups10,expect10,replay10,bands9})

// v1.2 slow rules. Each coin is a separate third of the account. Decisions use daily closes only.
const week12=604800,monday12=t=>t%week12===345600
const names12=['20-week trend','20-week trend, sized by risk','4-week momentum','55-day breakout','Buy and hold']
function view12(rows,i){
 const c=rows.slice(i-140,i+1).map(r=>r[1]),p=c[140],mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
 const moves=c.slice(-30).map((v,k)=>v/c[110+k]-1),m=mean(moves)
 return {p,avg:mean(c.slice(-140)),month:p/c[112]-1,high:Math.max(...c.slice(-56,-1)),low:Math.min(...c.slice(-21,-1)),vol:Math.sqrt(mean(moves.map(x=>(x-m)**2))*365)}
}
// How much of its third each rule wants in the coin, from 0 to 1. null means leave it alone today.
function want12(k,x,held,t,first){
 if(k===4)return first?1:null
 if(k===3)return held?(x.p<x.low?0:null):(x.p>x.high?1:null)
 if(!first&&!monday12(t))return null
 if(k===2)return x.month>0?1:0
 return x.p>x.avg?(k===1?Math.min(1,.5/x.vol):1):0
}
function set12(a,w,t){
 const v=value(a),now=a.qty*a.price/v
 // Small size changes are not worth the fees.
 if(w===0&&!a.qty||a.qty&&w>0&&(Math.abs(w-now)<.1||w===1&&now>.99))return
 const change=w*v-a.qty*a.price
 if(change>0){
 const spend=Math.min(change,a.cash),qty=spend*.999/(a.price*1.0005)
 if(!a.qty){a.opened=t;a.entry=a.price;a.began=v}
 a.cash-=spend;a.qty+=qty;a.fees+=spend-qty*a.price
 }else{
 const gross=w===0?a.qty*a.price:-change,net=gross*.9995*.999
 a.cash+=net;a.fees+=gross-net
 if(w===0){
 a.qty=0;a.closed++;if(a.cash>a.began)a.wins++
 a.ledger.unshift({start:a.opened,end:t,buy:a.entry,sell:a.price,net:a.cash-a.began});a.ledger.length=Math.min(a.ledger.length,100)
 }else a.qty-=gross/a.price
 }
}
function start12(start){
 return {start,last:0,gaps:0,models:names12.map(()=>({peak:10000,dd:0,sleeves:assets6.map(()=>({...account(),cash:10000/3,ledger:[]}))}))}
}
function advance12(s,series){
 const n=series[0].length
 if(series.some(r=>r.length!==n||r[n-1][0]!==series[0][n-1][0]))throw Error('Alignment')
 for(let i=140;i<n;i++){
 const t=series[0][i][0]
 if(t<s.start||t<=s.last)continue
 const first=!s.last
 if(!first&&t-s.last!==86400)s.gaps++
 const views=series.map(r=>view12(r,i))
 s.models.forEach((m,k)=>{
 m.sleeves.forEach((a,j)=>{
 a.price=views[j].p;a.last=t
 const w=want12(k,views[j],a.qty>0,t,first)
 if(w!==null)set12(a,w,t)
 })
 const v=m.sleeves.reduce((x,a)=>x+value(a),0)
 m.peak=Math.max(m.peak,v);m.dd=Math.max(m.dd,1-v/m.peak)
 })
 s.last=t
 }
 s.seen=series[0][n-1][0];s.views=series.map(r=>view12(r,n-1))
 return s
}
// Completed UTC days, oldest first, with none missing.
async function days(symbol,n,end,progress=()=>{}){
 const found=new Map()
 for(let k=0;k<n;k+=280){
 progress(k,n)
 const a=end-(n-k)*86400,b=Math.min(end,a+280*86400)
 for(let q=0;q<3;q++){
 try{
 const res=await fetch('https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles?granularity=86400&start='+new Date(a*1000).toISOString()+'&end='+new Date(b*1000).toISOString(),{signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error('Coinbase '+res.status)
 for(const r of await res.json()){const t=r[0]+86400;if(t>end-n*86400&&t<=end)found.set(t,[t,r[4]])}
 break
 }catch(e){if(q===2)throw e;await new Promise(r=>setTimeout(r,1200*(q+1)))}
 }
 }
 const rows=[...found.values()].sort((a,b)=>a[0]-b[0])
 if(rows.length!==n||rows.some(([t,p],i)=>t!==end-(n-1-i)*86400||!(p>0)))throw Error('Incomplete daily history')
 return rows
}
if(typeof module!=='undefined')Object.assign(module.exports,{start12,advance12,days,view12,want12,names12})
