const {account,step,value}=require('./engine.js'),assert=require('node:assert')
let a=account()
function tick(t,p){step(a,Array.from({length:11},(_,i)=>[t-600+i*60,i===10?p:100]),10)}
tick(600,101);assert.equal(value(a),9998);tick(600,90);assert(a.qty)
tick(660,96);tick(720,101);tick(780,96);tick(840,101);tick(900,96)
assert(a.locked&&a.closed===3&&!a.qty)
tick(86400,101);tick(86460,110);assert(a.wins===1&&a.dd>0)
assert.deepStrictEqual(a,JSON.parse(JSON.stringify(a)))
console.log('PASS')
