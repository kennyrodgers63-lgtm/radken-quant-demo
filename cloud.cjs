const fs=require('node:fs')
const {account,hours,days,start12,advance12}=require('./engine.js')
// The slow rules read completed days, so a late run catches up exactly instead of missing trades.
async function slow(a){
 const end=Math.floor((Date.now()/1000-120)/86400)*86400
 // A new test starts at the next daily close, never at a price that has already passed.
 const s=a.slow||start12(end+86400)
 if(s.seen>=end)return
 a.slow=advance12(s,await Promise.all(['BTC','ETH','SOL'].map(sym=>days(sym,280,end))))
}
async function outcomes(a){
 const {panel10,hours10}=require('./engine.js'),end=Math.floor((Date.now()/1000-90)/3600)*3600,deadline=Date.now()+60000
 if(a.ten?.last>=end)return
 const series=[]
 for(const sym of ['BTC','ETH','SOL'])series.push(await hours(sym,hours10,end,()=>{if(Date.now()>deadline)throw Error('took too long')}))
 a.ten=panel10(series)
}
// Rules retired in v1.2 no longer trade. Their last results stay in state.json as a record.
async function run(){
 const path='state.json',a=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)):account()
 a.failures=[]
 try{await slow(a)}catch(e){a.failures.push('Daily prices');console.warn(e.message)}
 try{await outcomes(a)}catch(e){a.failures.push('Outcome check');console.warn(e.message)}
 if(a.failures.length)console.log('::warning::'+a.failures.join(', ')+' not updated')
 if(a.failures.length===2)throw Error('No fresh feeds')
 a.checked=Math.floor(Date.now()/1000)
 fs.writeFileSync(path,JSON.stringify(a))
 console.log('Updated. Slow rules through',new Date(a.slow?.seen*1000).toISOString())
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
