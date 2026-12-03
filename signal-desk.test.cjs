const test=require('node:test'),assert=require('node:assert/strict'),desk=require('./signal-desk.js');
function series(n,drift,seed=7){let x=seed,p=3800;const rnd=()=>{x=(x*16807)%2147483647;return x/2147483647-.5;};const out=[];for(let i=0;i<n;i++){const o=p;p=p+drift+rnd()*6;out.push({timestamp:Date.UTC(2026,0,1)+i*300000,open:o,high:Math.max(o,p)+Math.abs(rnd())*3,low:Math.min(o,p)-Math.abs(rnd())*3,close:p});}return out;}
test('needs enough history',()=>{assert.equal(desk.analyze(series(40,0)).ready,false);});
test('produces a complete call with consistent probabilities and path',()=>{const r=desk.analyze(series(700,0));assert.equal(r.ready,true);assert.ok(Math.abs(r.buy.probability+r.sell.probability-1)<1e-9);assert.ok(['BUY','SELL','WAIT'].includes(r.plan.action));assert.equal(r.horizon,6);if(r.projection.length){assert.equal(r.projection.length,2*r.horizon+1);assert.ok(r.projection[0].time<=r.asOf);for(const p of r.projection)assert.ok(p.low<=p.high+1e-9);}assert.ok(['A','B','C','D'].includes(r.buy.letter));});
test('a steady downtrend reads bearish and favors selling',()=>{const r=desk.analyze(series(700,-1.2));assert.equal(r.scanner.trend,'Bearish');assert.ok(r.sell.probability>r.buy.probability);assert.notEqual(r.plan.action,'BUY');if(r.plan.action==='SELL'){assert.ok(r.plan.stop>r.price);assert.ok(r.plan.tp1<r.price);}});
test('a steady uptrend favors buying with stop below entry',()=>{const r=desk.analyze(series(700,1.2));assert.ok(r.buy.probability>r.sell.probability);assert.notEqual(r.plan.action,'SELL');if(r.plan.action==='BUY'){assert.ok(r.plan.stop<r.price&&r.plan.tp1>r.price&&r.plan.tp2>=r.plan.tp1);}});
test('structure has no look-ahead: earlier states do not change when future candles arrive',()=>{const d=series(300,0),a=desk.structure(d.slice(0,200)).states,b=desk.structure(d).states.slice(0,200);assert.deepEqual(a,b);});
test('one strategy at a time: a BUY/SELL only fires when that strategy is proven',()=>{
 for(const drift of [-1.2,0,1.2]){const r=desk.analyze(series(700,drift)),st=r.strategy;
  assert.ok(st.id===null||['pullback','breakout','range'].includes(st.id));
  assert.equal(r.plan.action,st.action);
  if(st.action!=='WAIT'){assert.ok(st.proven&&st.record.trades>=12&&st.record.winRate>=.6&&st.record.expectancy>0);}
  for(const v of Object.values(st.records))assert.equal(v.wins+v.losses,v.trades);
  assert.ok(!desk.STRATEGIES.counter.id);assert.equal(desk.STRATEGIES.counter.off,true);}
});
test('strategy record has no look-ahead: adding future candles does not change past trades',()=>{
 const d=series(700,1.2),a=desk.analyze(d.slice(0,600)).strategy.records.pullback,b=desk.analyze(d).strategy.records.pullback;
 const old=new Set(a.recent.map(t=>t.time+':'+t.r));const shared=b.recent.filter(t=>t.time<=a.recent.at(-1)?.time);for(const t of shared)if(t.time>=(a.recent[0]?.time??0))assert.ok(old.has(t.time+':'+t.r));
});
test('live journal pauses a strategy whose recent live signals lose money, and only then',()=>{
 const d=series(700,1.2),base=desk.analyze(d),id=base.strategy.id;if(!id)return;
 const bad={[id]:{trades:25,wins:8,winRate:.32,expectancy:-.2}},good={[id]:{trades:25,wins:15,winRate:.6,expectancy:.4}},few={[id]:{trades:5,wins:0,winRate:0,expectancy:-1}};
 const p=desk.analyze(d,{live:bad}).strategy;assert.equal(p.paused,true);assert.equal(p.action,'WAIT');assert.equal(p.rawAction,base.strategy.action);assert.match(p.reason,/paused/);
 assert.equal(desk.analyze(d,{live:good}).strategy.paused,false);assert.equal(desk.analyze(d,{live:few}).strategy.paused,false);
});
test('projection follows the strategy and stays fixed inside its block of candles',()=>{
 const d=series(760,1.2);let same=0,checked=0;
 for(let end=700;end<760;end++){const a=desk.analyze(d.slice(0,end)),b=desk.analyze(d.slice(0,end+1));
  if(!a.strategy.id){assert.equal(a.projection.length,0);continue;}
  if(a.strategy.id===b.strategy.id&&a.strategy.projection&&b.strategy.projection&&!a.strategy.trade&&!b.strategy.trade){checked++;if(a.strategy.projection.anchor===b.strategy.projection.anchor){same++;assert.deepEqual(a.projection,b.projection.slice(0,a.projection.length));}}}
 assert.ok(checked>10);assert.ok(same/checked>.7);
});
