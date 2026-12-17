// Offline regression tests. All records are synthetic.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
function ctx(data){
 const elements=new Map(), listeners={}, messages=[];
 function el(k){if(!elements.has(k))elements.set(k,{innerHTML:'',textContent:k==='data'?JSON.stringify(data):'',style:{},hidden:false,value:'',options:[],classList:{add(){},remove(){},toggle(){}},addEventListener(n,f){(listeners[k+':'+n]??=[]).push(f);},setAttribute(){},querySelector(){return el('child')},before(){},after(){},append(){},focus(){},contains(){return false}});return elements.get(k);}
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
