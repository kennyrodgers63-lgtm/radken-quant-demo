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
function validate(raw,now){
 const rows=raw.map(r=>[Number(r[0])+60,Number(r[4])]).filter(r=>r[0]<=now).sort((a,b)=>a[0]-b[0])
 if(rows.length<60||now-rows.at(-1)[0]>75||rows.some(([t,p],i)=>!Number.isFinite(p)||p<=0||!Number.isInteger(t)||t%60||i&&t-rows[i-1][0]!==60))throw Error('Missing or stale minutes')
 return rows
}
async function candles(symbol,source){
 for(const venue of source?[source]:['Coinbase','Kraken']){
 try{
 const url=venue==='Coinbase'?'https://api.exchange.coinbase.com/products/'+symbol+'-USD/candles?granularity=60':'https://api.kraken.com/0/public/OHLC?pair='+(symbol==='BTC'?'XBT':symbol)+'USD&interval=1'
 const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)})
 if(!res.ok)continue
 const data=await res.json()
 const bars=validate(venue==='Coinbase'?data:Object.values(data.result).find(Array.isArray),Date.now()/1000)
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
