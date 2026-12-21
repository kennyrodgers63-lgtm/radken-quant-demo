const {account,step,candles}=require('./engine.js')
const fs=require('node:fs')
async function run(){
 const path='state.json'
 const a=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)):account()
 const {bars,venue}=await candles('BTC',a.source)
 a.source=venue
 if(a.last&&a.last<bars[9][0])a.gaps=(a.gaps||0)+1
 for(let i=a.last?10:bars.length-1;i<bars.length;i++)step(a,bars,i)
 fs.writeFileSync(path,JSON.stringify(a))
 console.log('BTC paper account updated',venue,a.last)
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
