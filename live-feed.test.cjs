const test=require('node:test'),assert=require('node:assert/strict'),feed=require('./live-feed.js');
test('ticks update the forming candle and open a new one at the boundary',()=>{const rows=[];const m=5,t0=Date.UTC(2026,0,1,10,0);
 assert.equal(feed.applyTick(rows,100,t0+1000,m).closed,false);feed.applyTick(rows,103,t0+60000,m);feed.applyTick(rows,98,t0+120000,m);
 assert.deepEqual(rows[0],{timestamp:t0,open:100,high:103,low:98,close:98});
 const r=feed.applyTick(rows,99,t0+300000,m);assert.equal(r.closed,true);assert.equal(rows.length,2);assert.equal(rows[1].open,98);assert.equal(rows[1].timestamp,t0+300000);});
test('late and invalid ticks are ignored',()=>{const rows=[{timestamp:600000,open:1,high:1,low:1,close:1}];feed.applyTick(rows,5,1000,5);feed.applyTick(rows,NaN,700000,5);feed.applyTick(rows,-1,700000,5);assert.equal(rows.length,1);assert.equal(rows[0].close,1);});
test('stream candles replace the forming candle and report a close on a new period',()=>{const rows=[{timestamp:0,open:1,high:2,low:1,close:2}];assert.equal(feed.mergeCandle(rows,{timestamp:0,open:1,high:3,low:1,close:3}),false);assert.equal(rows[0].close,3);assert.equal(feed.mergeCandle(rows,{timestamp:60000,open:3,high:3,low:3,close:3}),true);assert.equal(rows.length,2);});
test('every market streams from Kraken with a unique id',()=>{const ids=new Set();for(const m of feed.MARKETS){assert.ok(!ids.has(m.id));ids.add(m.id);assert.equal(m.source,'kraken');assert.ok(m.ws&&m.rest);}assert.ok(feed.MARKETS.length>=9);});
