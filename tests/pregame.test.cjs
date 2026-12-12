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

test('rolling 24 hours crosses calendar dates and excludes the two boundary instants', () => {
  const now=Date.parse('2026-12-12T23:00:00-06:00'),hour=3600000;
  const games=[-1,0,1,23,24,25].map(h=>({id:String(h),start:now+h*hour,state:'pre'}));
  games.push({...games[2],state:'post',id:'final'});
  assert.deepEqual(Array.from(context.rollingGames(games,now),g=>g.id),['1','23']);
  assert.equal(context.uniqueGames([...games,...games]).length,games.length);
});
test('a fixed 24-hour window can touch three dates during the spring clock change', () => {
  const start=Date.parse('2027-03-13T23:30:00-06:00');
  assert.deepEqual(Array.from(context.daysCovered(start,start+86400000,'America/Chicago')),['2027-03-13','2027-03-14','2027-03-15']);
});
test('exchange catalogs preserve higher milestones, require verified teams and isolate ranked 1+ contracts', () => {
  const g={start:Date.parse('2026-12-12T18:00Z'),away:{abbr:'NJ',name:'New Jersey Devils'},home:{abbr:'BOS',name:'Boston Bruins'}};
  const market={active:true,status:'MARKET_STATUS_OPEN',sportsMarketType:'hockey_player_goals',line:1,slug:'one',metadata:{teamId:2,playerName:'Sample'},marketSides:[{long:true,tradable:true,description:'Yes'},{long:false,tradable:true,description:'No'}]};
  const e={active:true,slug:context.slugsFor(g)[0],startTime:'2026-12-12T18:00Z',teams:[{id:1,abbreviation:'NJ'},{id:2,abbreviation:'BOS'}],
    markets:[market,{...market,line:2,slug:'two'},{...market,slug:'other-team',metadata:{teamId:999,playerName:'Other'}},{...market,closed:true}]};
  const rows=context.exchangeInventory(e,g);assert.equal(rows.length,2);
  assert.equal(context.refsFrom(rows)['BOS/sample/goals'],'one');
  assert.deepEqual(Array.from(context.compactListings([...rows,...rows])[0][3]),['1+','2+']);
  assert.equal(context.exchangeInventory({...e,teams:[]},g),null);
  assert.equal(context.exchangeInventory({...e,markets:[]},g).length,0);
});
test('each dated fixture has matching source checks, even when neither provider posts a line', () => {
  for(const day of ['2026-12-12','2026-12-13']){
    const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../data',name+'.json')));
    const seed=read(day),inventory=read('listings-'+day);
    assert.equal(Object.keys(inventory.games).length,seed.games.length);
    for(const g of seed.games){
      const e=inventory.games[g.id];
      assert.equal(e.start,g.start);assert.equal(e.away,g.away.id);assert.equal(e.home,g.home.id);
      assert.ok(seed.candidates.some(p=>p.game===g.id));
      for(const source of [e.exchange,e.sportsbook]){
        assert.ok(Number.isFinite(Date.parse(source.at)));assert.ok(Array.isArray(source.rows));
        for(const [name,team,market,lines] of source.rows)assert.ok(name&&team&&market&&lines.length);
      }
    }
  }
});
