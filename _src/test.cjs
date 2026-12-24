// Offline regression tests. All records are synthetic.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
function ctx(data){
 const elements=new Map(), listeners={}, messages=[];
 function el(k){if(!elements.has(k))elements.set(k,{innerHTML:'',textContent:k==='data'?JSON.stringify(data):'',style:{},hidden:false,value:'',options:[],classList:{add(){},remove(){},toggle(){}},addEventListener(n,f){(listeners[k+':'+n]??=[]).push(f);},setAttribute(){},querySelector(){return el('child')},before(){},after(){},append(){},replaceChildren(){},focus(){},contains(){return false}});return elements.get(k);}
 const doc={getElementById:el,querySelector:s=>s==='#results'?null:el(s.replace(/^#/,'')),querySelectorAll:()=>[],createComment:()=>el('comment'),createElement:()=>el('new'),addEventListener(n,f){(listeners[n]??=[]).push(f);}};
 const context={document:doc,window:{addEventListener(n,f){(listeners['win:'+n]??=[]).push(f)},scrollTo(){}},matchMedia:()=>({matches:false,addEventListener(){}}),parent:{postMessage(m){messages.push(m)}},console,TextEncoder,URL,Blob,Date,Intl,confirm:()=>true,setTimeout,clearTimeout,__els:elements,__listeners:listeners,__messages:messages};
 vm.createContext(context);
 return context;
}
function run(code,context){return vm.runInContext(code,context);}
function plain(x){return JSON.parse(JSON.stringify(x))}

function save(today){
 const counts=today ? [[100001,99],[100002,99],[100003,null],[100004,111],[100121,18]]
                    : [[100001,99],[100002,95],[100003,55],[100004,101]];
 return {
  schema:'haneoka-game-save-v1',server:'intl',
  savedAt:today?'2026-12-17T00:00:00Z':'2026-12-15T00:00:00Z',
  player:{
   _profileId:'123',
   _liveMusicResults:counts.map(([id])=>({_masterMusicId:id})),
   _missionCounters:counts.filter(([,n])=>n!=null).map(([id,n])=>({missionType:76,param1:id,param2:0,progress:n}))
  }
 };
}

for(const edition of ['public','private']){
 const html=fs.readFileSync(path.join(__dirname,'../dist',edition,'index.html'),'utf8');
 const c=ctx(), app=code=>run(code,c);
 app(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 c.raw=save(false);
 c.old=plain(app('parse(raw)'));
 c.raw=save(true);
 c.now=plain(app('parse(raw)'));
 const original=JSON.stringify(c.now);
 c.diff=plain(app('makeLiveComparison(now,old)'));
 assert.equal(c.diff.newReleaseNet,18);
 assert.equal(app('makeLiveComparison(old,now).newReleaseNet'),-18);
 assert.equal(app('makeLiveComparison(now,{...old,date:"?",exportMs:null}).newReleaseMatched'),0);
 assert.equal(c.diff.matched,4);
 assert.equal(c.diff.excludedCount,1);
 assert.equal(c.diff.changes.reduce((sum,x)=>sum+x.delta,0),22);
 assert.equal(c.diff.changes.reduce((sum,x)=>sum+x.actual,0),32);
 assert.equal(app('comparisonDeltas(diff).get(100001)'),0);
 assert.equal(app('comparisonDeltas(diff).get(100004)'),0);
 assert.equal(app('comparisonDeltas(diff).has(100003)'),false);
 assert.equal(app('comparisonDeltas({...diff,matchedIds:null}).has(100001)'),false);
 assert.equal(app('differentAccounts(now,{profileId:"456"})'),true);
 app('const mismatch={...now,warnings:[]};compareSnapshot(mismatch,{...old,profileId:"456"})');
 assert.equal(app('mismatch.comparison'),undefined);
 assert.equal(app('mismatch.warnings.length'),1);
 assert.equal(app('profileId("000")'),null);
 assert.equal(JSON.stringify(c.now),original);
 const data=plain(app('reportSnapshot({...now,sources:{haneoka:now}})'));
 assert(!('profileId' in data || 'sources' in data));
 const script=app('TEMPLATE').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
 const view=ctx(data), report=code=>run(code,view);
 report(script);
 // One blocked link per candidate or more. Each room belongs to both ends.
 view.rooms=[0,25000,37500,50000,0,0,0,0,0,0];
 const best=plain(report('captainCandidates(rooms,12500)[0]'));
 assert.deepEqual([best.i,best.eligible,best.gain,best.rounds],[0,3,37500,2]);
 assert.equal(report('captainRate(captainCandidates(rooms,12500)[0],12500)'),'75%');
 const overviewTest=ctx(data);
 run(script,overviewTest);
 overviewTest.rooms=view.rooms;
 run('captainBandData=()=>({known:10,ids:[1,2,3,4,5],rooms})',overviewTest);
 for(const fn of ['captainOverviewContent()', 'captainPlannerContent()']){
  const result=run(fn,overviewTest);
  assert.match(result,/37,500 EXP／場/);
  assert.match(result,/3\/4 組有效/);
  assert.match(result,/75%/);
  assert.match(result,/2 場/);
  assert.doesNotMatch(result,/無浪費場數|(?:^|\D)0 場/);
 }
 const cardForRooms=()=>report('captainBestCard({rooms,ids:[1,2,3,4,5]},"",12500,5)');
 assert.match(cardForRooms(),/37,500 EXP／場/);
 assert.match(cardForRooms(),/2 場.*10 火/);
 assert.match(cardForRooms(),/25,000 EXP。/);
 view.rooms=[0,1,37500,50000,0,0,0,0,0,0];
 assert.equal(report('captainCandidates(rooms,12500)[0].gain'),25001);
 assert.equal(report('captainCandidates(rooms,12500)[0].rounds'),1);
 view.rooms=[1,...Array(9).fill(0)];
 assert.match(cardForRooms(),/1 EXP／場/);
 assert.match(cardForRooms(),/&lt;0.1%/);
 assert.equal(report('captainRate({gain:49999},12500)'),'&gt;99.9%');
 assert.match(cardForRooms(),/1 場/);
 view.rooms=Array(10).fill(0);
 assert.match(cardForRooms(),/全團羈絆已達目前上限/);
 assert.doesNotMatch(cardForRooms(),/推薦隊長/);
 // First captain can keep earning longer but the second earns more next live.
 view.rooms=[0,100000,100000,0,12500,12500,12500,0,0,0];
 assert.equal(report('captainCandidates(rooms,12500)[0].i'),1);
 view.rooms=[0,100000,100000,0,12500,12500,0,0,0,0];
 assert.equal(report('captainCandidates(rooms,12500)[0].i'),0);
 for(let fire=0;fire<=10;fire++)for(const rank of ['SS','S','A','B','C','D']){
  const reward=report('bondReward("'+rank+'","'+fire+'")');
  view.rooms=[0,2*reward,3*reward+1,4*reward,0,0,0,0,0,0];
  const top=plain(report('captainCandidates(rooms,'+reward+')[0]'));
  assert.deepEqual([top.gain,top.rounds],[3*reward,2]);
 }

 assert.deepEqual(plain(report('dailyPlan(2).queue.map(s=>s.id)')),[100002]);
 assert.deepEqual(plain(report('dailyPlan(4).queue.map(s=>s.id)')),[100002,100001]);
 assert.equal(report('dailyPlan(4).plays'),2);
 assert.deepEqual(plain(report('go("clear");state.filter="unknown-progress";getSongs().map(s=>s.id)')),[100003]);
 const star=plain(app(`(()=>{
  const r={_mLiveMusicId:100001,_highScore:1};
  for(const diff of DIFFS){
   r['_highScoreOn'+diff]=1;
   r['_'+diff.toLowerCase()+'ClearedStatus']=30;
   for(const combo of COMBOS)r['_received'+diff+combo+'ComboReward']=true;
  }
  for(const rank of RANKS)r['_receivedScore'+rank+'Reward']=true;
  globalThis.starRaw={_starmoeBox:{server:'intl'},_player:{_profileId:'123',_liveMusicResults:[r],_normalMissions:[]}};
  return parse(starRaw);
 })()`));
 app('delete starRaw._player._liveMusicResults[0]._receivedScoreSsReward');
 assert.equal(app('parse(starRaw).songs[0].scoreRewards[4]'),null);
 // Ride on Pride! was playable in Challenge Live before general release.
 const eventSave=save(true);
 eventSave.savedAt='2026-12-19T06:05:00Z';
 eventSave.player._liveMusicResults.push({_masterMusicId:100122});
 eventSave.player._missionCounters.push({missionType:76,param1:100122,param2:0,progress:7});
 c.eventRaw=eventSave;
 const eventSong=plain(app('parse(eventRaw).songs.find(s=>s.id===100122)'));
 assert.deepEqual([eventSong.title,eventSong.band,eventSong.progress],['ライド・オン・プライド！',5,7]);
 assert.deepEqual(plain(app('EXPORT_CHART_LEVELS[100122]')),[8,13,19,26]);
 assert.equal(report('songDuration({id:100122})'),115);
 view.eventSong=eventSong;
 const rowHTML=report('clearRow(eventSong)');
 for(const label of ['ライド・オン・プライド！','一家Dumb Rock!','1:55','93','jkt_005_100122'])assert(rowHTML.includes(label),label);
 assert.equal(report('remainingSeconds(eventSong)'),93*115);
 assert.equal(app('makeLiveComparison(parse(eventRaw),now).newReleaseNet'),7);
 assert.equal(app('makeLiveComparison(now,parse(eventRaw)).newReleaseNet'),-7);
 assert.equal(app('makeLiveComparison(parse(eventRaw),parse({...raw,savedAt:"2026-12-19T06:01:00Z"})).newReleaseMatched'),0);
 const eventBox=structuredClone(c.starRaw);
 eventBox._player._liveMusicResults[0]._mLiveMusicId=100122;
 eventBox._player._normalMissions=[{_masterId:950000135,_currentProgress:12},{_masterId:950000136,_currentProgress:7}];
 c.eventBox=eventBox;
 assert.equal(app('parse(eventBox).songs[0].progress'),7);
 assert.equal(app('parse(eventBox).extra.find(s=>s.id===100121).progress'),12);
 eventBox._player._normalMissions.pop();
 assert.equal(app('parse(eventBox).songs[0].progress'),null);
 // 100065 is a shop cover. Missing counters after release must stay unknown.
 const coverSave=save(true);
 coverSave.savedAt='2026-12-24T06:02:00Z';
 coverSave.player._liveMusicResults.push({_masterMusicId:100065});
 coverSave.player._missionCounters.push({missionType:76,param1:100065,param2:0,progress:12});
 c.coverSave=coverSave;
 const cover=plain(app('parse(coverSave).songs.find(s=>s.id===100065)'));
 assert.deepEqual([cover.title,cover.band,cover.progress],['ずうっといっしょ！',3,12]);
 assert.deepEqual(plain(app('EXPORT_CHART_LEVELS[100065]')),[8,13,18,24]);
 view.coverSong=cover;
 for(const label of ['ずうっといっしょ！','夢限大みゅーたいぷ','1:45','88','jkt_003_100065'])assert(report('clearRow(coverSong)').includes(label),label);
 assert.equal(report('remainingSeconds(coverSong)'),88*105);
 assert.equal(app('makeLiveComparison(parse(coverSave),parse({...raw,savedAt:"2026-12-24T05:59:59Z"})).newReleaseNet'),12);
 assert.equal(app('makeLiveComparison(parse(coverSave),parse({...raw,savedAt:"2026-12-24T06:00:00Z"})).newReleaseMatched'),0);
 eventBox._player._liveMusicResults[0]._mLiveMusicId=100065;
 eventBox._player._normalMissions=[{_masterId:950000065,_currentProgress:112}];
 assert.equal(app('parse(eventBox).songs[0].progress'),100);
 eventBox._player._normalMissions=[];
 assert.equal(app('parse(eventBox).songs[0].progress'),null);
 // Complete, partial and contradictory snapshots after a song's release.
 const allIds=plain(app('Object.keys(SONGS).map(Number)'));
 const older={source:'haneoka',profileId:'123',date:'2026/12/24 16:00',hasCounters:true,
  songs:allIds.filter(id=>id!==100065).map(id=>({id,progress:1,clearCount:1})),
  liveTotals:{clear:allIds.length-1}};
 const playedCover={...older,date:'2026/12/25 01:00',songs:[...older.songs,{id:100065,progress:5,clearCount:5}],liveTotals:{clear:allIds.length+4}};
 c.noCover=older;c.playedCover=playedCover;
 const oldText=JSON.stringify(older);
 assert.equal(app('makeLiveComparison(noCover,noCover).matched'),allIds.length);
 assert.equal(app('makeLiveComparison(playedCover,noCover).changes.find(x=>x.id===100065).delta'),5);
 assert.equal(app('makeLiveComparison(noCover,playedCover).changes.find(x=>x.id===100065).actual'),-5);
 assert.equal(app('exportSnapshot(noCover).extra.find(x=>x.id===100065).progress'),0);
 assert.equal(JSON.stringify(older),oldText);
 for(const v of [{liveTotals:{}},{liveTotals:{clear:9999}},{liveTotalCarried:['clear']},{hasCounters:false},{date:'?'},{date:'2026/12/24 13:59'}]){
  c.partial={...older,...v};assert.equal(app('withUnplayed(partial).extra?.length||0'),0);
 }
 const blank={id:100065,progress:null,status:[0,0,0,0],scores:[0,0,0,0]};
 for(const source of ['starmoe','haneoka']){
  c.blank={source,date:older.date,songs:[blank]};
  assert.equal(app('reportSnapshot(blank).songs[0].progress'),0);
  for(const v of [{status:[0,0,0,null]},{scores:[1,0,0,0]},{byDiff:[0,1,0,0]},{counterCarried:['clearCount']},{fcCount:1},{status:[0,0,0,10]}]){
   c.blank.songs=[{...blank,...v}];assert.equal(app('reportSnapshot(blank).songs[0].progress'),null);
  }
 }
 if(edition==='private'){
  c.mixed={...older,source:'merged',sources:{haneoka:older,starmoe:{source:'starmoe',songs:[],date:older.date}}};
  assert.equal(app('makeLiveComparison(playedCover,mixed).matched'),allIds.length);
 }
 c.star=star;
 if(edition==='private'){
  assert.throws(()=>app('compose({haneoka:now,starmoe:{...star,profileId:"456"}})'),/ID/);
  assert.equal(app('compose({haneoka:{...now,warnings:undefined},starmoe:star}).songs.length'),5);
 }else assert(!html.includes('privateCloud'));
 const unclaimed=structuredClone(star.songs[0]);
 unclaimed.id=100002;
 unclaimed.comboRewards[2][0]=false;
 star.songs.push(unclaimed,data.songs.find(x=>x.id===100003));
 const rewards=ctx(star), check=code=>run(code,rewards);
 check(script);
 check('go("rewards")');
 for(const [key,id] of [['unknown-rewards',100003],['missing',100002],['received-all',100001]]){
  rewards.key=key;
  assert.deepEqual(plain(check('state.filter=key;getSongs().map(s=>s.id)')),[id]);
 }
 assert.match(check('rewardStatus(lookup.get(100003))'),/未知/);
 assert.equal(check('comboKnown'),32);
 assert.equal(check('comboClaimed'),31);
 assert.match(check('overview()'),/31\/32/);
 console.log(edition,'passed');
}
async function testDayComparison(){
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const c=ctx(), app=code=>run(code,c);
 const html=fs.readFileSync(path.join(__dirname,'../dist/private/index.html'),'utf8');
 app(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 const haneoka=(time,a,b)=>{
  const raw=save(true);
  raw.savedAt=time;
  raw.player._missionCounters[0].progress=a;
  raw.player._missionCounters[1].progress=b;
  c.raw=raw;
  return plain(app('parse(raw)'));
 };
 const base=haneoka('2026-05-04T17:24:00Z',66,104);
 const latest=haneoka('2026-05-05T16:53:00Z',83,119);
 const star={...latest,source:'starmoe',date:'2026/05/06 00:51',exportMs:Date.parse('2026-05-05T16:51:00Z'),
  songs:latest.songs.map(s=>({...s,clearCount:null}))};
 const merged=(h,s)=>{c.partsInput={haneoka:h,starmoe:s};return plain(app('compose(partsInput)'))};
 const early=merged(base,{...star,date:'2026/05/01 10:00',exportMs:Date.parse('2026-05-01T02:00:00Z')});
 const midway=merged(base,star);
 const now=merged(latest,star);
 const earlier=haneoka('2026-05-03T16:00:00Z',20,100);
 const midnight=haneoka('2026-05-05T16:00:00Z',80,105);
 const last=haneoka('2026-05-05T15:59:59Z',82,117);
 const missing={...last,songs:last.songs.map(s=>({...s,progress:null}))};
 const rows={now,midway,midnight,other:{...last,profileId:'456'},anonymous:{...last,profileId:null},missing,earlier,early};
 c.window.privateCloud={getHistory:()=>Object.keys(rows).map(id=>({id,label:id})),readSnapshot:id=>structuredClone(rows[id])};
 const initial=JSON.stringify(rows);
 c.now=now;
 const select=(id,value)=>{c.__els.get(id).value=value;c.__listeners[id+':change'][0]();};
 const diff=()=>plain(app('[current.comparison.changes.reduce((n,s)=>n+s.delta,0),current.comparison.changes.reduce((n,s)=>n+(s.actual||0),0)]'));
 app('render(now,"now")');await settle();
 assert.equal(app('compareChoice'),'daily');
 assert.deepEqual(diff(),[17,32]);
 assert.equal(app('current.comparison.date'),base.date);
 assert.match(app('current.comparisonNotice'),/2026\/05\/06 00:00/);
 assert.equal(app('comparisonDeltas(exportSnapshot(current).comparison).get(100001)'),17);
 select('compareBase','auto');await settle();
 assert.deepEqual(diff(),[0,32]);
 assert.match(app('current.comparisonNotice'),/兩個來源時間不同/);
 select('compareBase','daily');await settle();
 assert.deepEqual(diff(),[17,32]);
 assert.equal(app('current.comparisonOpen'),true);
 const ui=ctx(plain(app('reportSnapshot(current)')));
 run(app('TEMPLATE').match(/<script>\s*([\s\S]*?)<\/script>/)[1],ui);
 const text=ui.__els.get('view').innerHTML;
 assert.match(text,/換日比較/);assert.match(text,/\+17 次/);assert.match(text,/\+32 次/);
 select('sourceMode','haneoka');await settle();
 assert.deepEqual(diff(),[17,32]);
 select('sourceMode','merged');await settle();
 assert.equal(JSON.stringify(rows),initial);
 rows.last=last;
 app('window.musicPrivateUI.updateHistory()');await settle();
 assert.deepEqual(diff(),[1,3]);
 delete rows.last;delete rows.early;
 app('window.musicPrivateUI.updateHistory()');await settle();
 assert.match(app('current.comparisonNotice'),/2 天前/);
 delete rows.earlier;
 app('window.musicPrivateUI.updateHistory()');await settle();
 assert.equal(app('current.comparison'),null);
 assert.match(app('current.comparisonNotice'),/沒有同帳號/);
 c.unknown={...now,date:'日期不明',exportMs:null};
 app('render(unknown,"now")');await settle();
 assert.match(app('current.comparisonNotice'),/時間不明/);
 assert.equal(app('taipeiMidnight(Date.parse("2026-12-31T16:00:00Z"))'),Date.parse('2026-12-31T16:00:00Z'));
 app('cancelReport()');
 console.log('Taipei rollover and two-source history passed');
}
testDayComparison();
