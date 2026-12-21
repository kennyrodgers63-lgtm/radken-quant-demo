const {account,step,candles}=require('./engine.js')
const fs=require('node:fs')
const {hours,portfolio,advance}=require('./engine.js')
async function retry(fn){
 for(let i=0;i<3;i++){
 try{return await fn()}catch(e){
 if(i===2)throw e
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
 const {bars,venue}=await retry(()=>candles('BTC',a.source))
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
 a.checked=Math.floor(Date.now()/1000)
 if(a.failures.length)console.log('::warning::'+a.failures.join(', ')+' unavailable')
 if(a.failures.length===2)throw Error('No fresh feeds')
 fs.writeFileSync(path,JSON.stringify(a))
 console.log('BTC paper account updated',a.source,a.last)
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
