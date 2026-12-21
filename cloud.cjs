const {account,step,candles}=require('./engine.js')
const fs=require('node:fs')
const {hours,portfolio,advance}=require('./engine.js')
async function minutes(source){
 if(source!=='Coinbase')return candles('BTC',source)
 const end=Math.floor(Date.now()/60000)*60
 const url='https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=60&start='+new Date((end-270*60)*1000).toISOString()+'&end='+new Date(end*1000).toISOString()
 const res=await fetch(url,{signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 const raw=await res.json()
 const bars=require('./engine.js').validate(raw,Date.now()/1000)
 return {bars,venue:source}
}
async function retry(fn){
 for(let i=0;i<3;i++){
 try{return await fn(i)}catch(e){
 console.warn('Minute fetch',i+1,e.message);if(i===2)throw e
 await new Promise(r=>setTimeout(r,4000*(i+1)))
 }
 }
}
async function updateHour(a){
 const end=Math.floor((Date.now()/1000-90)/3600)*3600
 if(a.hour?.last>=end)return
 const rows=await hours('BTC',240,end)
 const h=a.hour||{start:end,last:0,accounts:portfolio(),gaps:0}
 if(h.last&&h.last<rows[49][0])h.gaps++
 for(let i=50;i<rows.length;i++)if(rows[i][0]>=h.start&&rows[i][0]>h.last)advance(h.accounts,rows,i)
 h.last=end;a.hour=h
}

async function run(){
 const path='state.json'
 const a=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)):account()
 a.failures=[];try{
 const {bars,venue}=await retry(i=>i===1?candles('BTC',a.source):minutes(a.source))
 a.source=venue
 if(a.last&&a.last<bars[9][0])a.gaps=(a.gaps||0)+1
 if(!a.trial)a.trial={start:bars.at(-1)[0],old:account(),candidate:account(),gaps:0}
 const trial=a.trial
 if(trial.old.last&&trial.old.last<bars[29][0])trial.gaps++
 for(let i=a.last?10:bars.length-1;i<bars.length;i++){
 step(a,bars,i)
 if(i>=30&&bars[i][0]>=trial.start){
 step(trial.old,bars,i)
 step(trial.candidate,bars,i,true)
 }
 }
 }catch{a.failures.push('Minute feed')}
 try{await updateHour(a)}catch{a.failures.push('Hourly feed')}
 try{await scan6(a)}catch{a.failures.push('Portfolio feed')}
 // Extra information only: if it fails or is slow, the accounts above still save.
 try{await outcomes(a)}catch(e){console.log('::warning::Outcome check not updated: '+e.message)}
 a.checked=Math.floor(Date.now()/1000)
 if(a.failures.length)console.log('::warning::'+a.failures.join(', ')+' unavailable')
 if(a.failures.length===3)throw Error('No fresh feeds')
 fs.writeFileSync(path,JSON.stringify(a))
 console.log('BTC paper account updated',a.source,a.last)
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
async function outcomes(a){
 const {panel10,hours10}=require('./engine.js'),end=Math.floor((Date.now()/1000-90)/3600)*3600,deadline=Date.now()+60000
 if(a.ten?.last>=end)return
 const series=[]
 for(const sym of ['BTC','ETH','SOL'])series.push(await hours(sym,hours10,end,()=>{if(Date.now()>deadline)throw Error('took too long')}))
 a.ten=panel10(series)
}
async function scan6(a){
 const {start6,update6,start7,update7,advance8}=require('./engine.js')
 const end=Math.floor((Date.now()/1000-90)/3600)*3600
 if(a.scan?.last>=end&&a.seven?.last>=end&&a.eight&&a.nine)return
 const series=await Promise.all(['BTC','ETH','SOL'].map(sym=>hours(sym,240,end)))
 const scan=a.scan||start6()
 for(let i=scan.last?50:239;i<240;i++)update6(scan,series,i)
 a.nine=require('./engine.js').advance9(a.nine,series)
 a.scan=scan
 const seven=a.seven||start7()
 for(let i=seven.last?50:239;i<240;i++)update7(seven,series,i)
 a.seven=seven
 a.eight=advance8(a.eight,series)
}
