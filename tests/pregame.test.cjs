const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({});
for (const filename of ['hockey', 'exchange', 'form', 'slate-model']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets', filename+'.js'), 'utf8'), context);
}
const row = { hits: 15, n: 20 };
test('Central calendar includes a late Western game and advances across year-end', () => {
  assert.equal(context.dateKey(Date.parse('2026-12-13T03:00Z')), '2026-12-12');
  assert.equal(context.addDay('2026-12-31',1), '2027-01-01');
});
test('only future scheduled games qualify', () => {
  const g={start:500,state:'pre',status:'STATUS_SCHEDULED'};
  assert.equal(context.scheduled(g,499),true);
  for (const change of [{start:499},{state:'in'},{status:'STATUS_POSTPONED'}]) assert.equal(context.scheduled({...g,...change},499),false);
});
test('qualified prices cover the fee and cushion and expire at sixty seconds', () => {
  const max=context.ceiling(row,'Yes');
  assert.ok(context.estimate(row,'Yes')-max-context.fee(max)>=.05-1e-9);
  const q={side:'Yes',p:max,stamp:1000};
  assert.equal(context.bestSide(row,[q],60999).qualified,true);
  assert.equal(context.bestSide(row,[q],61000).qualified,false);
  assert.equal(context.bestSide(row,[{...q,p:max+.01}],1200).qualified,false);
  assert.equal(context.bestSide(row,[],1200).q,undefined);
});
test('a fresh No offer can be the stronger side', () => {
  const pick=context.bestSide(row,[{side:'No',p:.10,stamp:1000}],1100);
  assert.equal(pick.side,'No');assert.equal(pick.qualified,true);
  assert.equal(context.american(.2),'(+400)');
  assert.equal(context.american(440/540),'(-440)');
});
test('injury exclusions use team and normalized athlete name', () => {
  const flags=context.flaggedPlayers({injuries:[{id:'11',injuries:[{status:'Day-To-Day',athlete:{displayName:'René Smith'}}]}]});
  assert.ok(flags.has(context.injuryKey({away:{abbr:'NJ',id:'11'},home:{abbr:'BOS',id:'1'}},{team:'NJ',name:'Rene Smith'})));
  assert.ok(!flags.has('1/renesmith'));
});
test('seeded research has matching scheduled games, observed samples, and no stored offers', () => {
  for (const day of ['2026-12-12','2026-12-13']){
    const seed=JSON.parse(fs.readFileSync(path.join(__dirname,'../data',day+'.json')));
    assert.equal(seed.day,day);assert.ok(seed.candidates.length>0);
    for(const r of seed.candidates){
      assert.ok(seed.games.some(g=>g.id===r.game&&context.dateKey(g.start)===day));
      assert.ok(r.n>=15&&r.n<=20&&r.hits<=r.n&&r.last.length<=10);
      assert.equal(r.p,undefined);assert.equal(r.stamp,undefined);
    }
  }
});
