'use strict';
const PRIVATE_EDITION=@@PRIVATE@@;
const BANDS=[{"color":"#67b5e1","id":1,"name":"MyGO!!!!!"},{"color":"#e17caa","id":2,"name":"Ave Mujica"},{"color":"#ff9dad","id":3,"name":"夢限大みゅーたいぷ"},{"color":"#c58bf6","id":4,"name":"millsage"},{"color":"#ffbf63","id":5,"name":"一家Dumb Rock!"},{"color":"#91c8d5","id":6,"name":"CRYCHIC"},{"color":"#a1a1aa","id":0,"name":"未分類"}];
@@CATALOG@@
const TEMPLATE=@@REPORT@@
 .replace('__STATIC_CHARTS__',()=>JSON.stringify([EXPORT_CHART_LEVELS,EXPORT_BGM_SECONDS,EXPORT_REF_SECONDS]))
 .replace('__PRIVATE_EDITION__',()=>String(PRIVATE_EDITION));
const $=id=>document.getElementById(id),DIFFS=['Easy','Normal','Hard','Expert'],RANKS=['C','B','A','S','Ss'],COMBOS=['Quarter','Half','ThreeQuarter','Full'],DAILY=[100000018,100000019,100000021];
let current=null,serial=0;
const sourceLabel=k=>k==='haneoka'?'Haneoka':k==='starmoe'?'StarMoe':'整合資料';
function sourceStamp(d){if(Number.isFinite(d?.exportMs))return d.exportMs;const m=String(d?.date||'').match(/^(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})日?[^\d]*(\d{1,2}):(\d{2})/);return m?Date.UTC(+m[1],+m[2]-1,+m[3],+m[4]-8,+m[5]):null;}
function num(v,label){if(!Number.isSafeInteger(v)||v<0)throw Error(label+' 必須是非負整數');return v}
function records(p,k){const v=p[k]??[];if(!Array.isArray(v)||v.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error(k+' 格式錯誤');return v}
function idx(a,k){const m=new Map();for(const r of a){const id=num(r[k],k);if(m.has(id)&&JSON.stringify(m.get(id))!==JSON.stringify(r))throw Error(k+' 重複且不一致');m.set(id,r)}return m}
function flag(r,k){if(r[k]==null)return null;if(typeof r[k]!=='boolean')throw Error(k+' 缺少有效獎勵紀錄');return r[k]}
function date(raw){const stamp=raw._starmoeBox?.modifiedAt; if(typeof stamp!=='number'||!Number.isFinite(stamp))return '匯出日期不明';const d=new Date(stamp);return Number.isNaN(d.getTime())?'匯出日期不明':new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d)}
function profileId(v){return typeof v==='string'&&/^\d+$/.test(v)&&/[1-9]/.test(v)?v.replace(/^0+(?=\d)/,''):Number.isSafeInteger(v)&&v>0?String(v):null;}
function identity(d){return profileId(d?.profileId)||profileId(d?.confirmedProfileId);}
function differentAccounts(a,b){return !!(identity(a)&&identity(b)&&identity(a)!==identity(b));}
function songMeta(id,s={}){
 const [title,band,resource]=SONGS[id]??[s.title??('樂曲 ID '+id+'（曲名待補）'),s.band??0,s.jacketResource??''];
 const urls=resource?['zh-Hans','jp/ja'].map(l=>`https://assets.bdon.moe/${l}/Image/Jacket/${resource}/${resource}.webp`):[];
 return {id,title,band,jacketResource:resource,cover:urls[0]||'',coverAlternates:urls.slice(1)};
}
function parseStarMoe(raw){if(raw?._starmoeBox?.server!=='intl')throw Error('僅支援 StarMoe Box 國際服（intl）JSON。');const p=raw._player;if(!p||typeof p!=='object'||Array.isArray(p))throw Error('找不到 _player');if(!Array.isArray(p._liveMusicResults)||!Array.isArray(p._normalMissions))throw Error('缺少樂曲成績或一般任務欄位。');const live=idx(records(p,'_liveMusicResults'),'_mLiveMusicId'),tasks=idx(records(p,'_normalMissions'),'_masterId'),unlock=idx(records(p,'_liveMusics'),'_masterId'),progress=new Map(),unknown=[];for(const [mid,t] of tasks){if(Object.hasOwn(MISSIONS,mid)){progress.set(MISSIONS[mid],Math.min(100,num(t._currentProgress,'任務 '+mid)))}else if(mid>950000000&&mid<960000000){unknown.push([mid,Number.isSafeInteger(t._currentProgress)?t._currentProgress:null])}}
const warnings=[];
const catalog=id=>({...songMeta(id),progress:progress.get(id)??null});
const songs=[...live].map(([id,r])=>{const u=unlock.get(id);return {...catalog(id),high:num(r._highScore,'最高分'),scores:DIFFS.map(d=>num(r['_highScoreOn'+d],d+' 分數')),status:DIFFS.map(d=>num(r['_'+d.toLowerCase()+'ClearedStatus'],d+' 狀態')),scoreRewards:RANKS.map(x=>flag(r,'_receivedScore'+x+'Reward')),comboRewards:DIFFS.map(d=>COMBOS.map(c=>flag(r,'_received'+d+c+'ComboReward'))),unlock:Number.isSafeInteger(u?._unlockedStatus)?u._unlockedStatus:null,favorites:Array.isArray(u?._favorites)?u._favorites.filter(x=>typeof x==='boolean'):null}});
const incomplete=songs.filter(s=>s.scoreRewards.includes(null)||s.comboRewards.some(row=>row.includes(null))).length;
if(incomplete)warnings.push(`${incomplete} 首歌的獎勵紀錄不完整，缺少的項目列為未知。`);
const extra=[...progress.keys()].filter(id=>!live.has(id)).map(id=>({...catalog(id),noResult:true}));if(unknown.length)warnings.push(`${unknown.length} 筆疑似新增百次任務沒有對照，未納入進度（可下載 TXT 查看）`);if(extra.length)warnings.push(`${extra.length} 首有百次任務但無成績，僅納入百次通關頁面`);const newCount=songs.filter(s=>!Object.hasOwn(SONGS,s.id)).length;if(newCount)warnings.push(`${newCount} 首新曲尚無曲名或樂團對照`);const noProgress=songs.filter(s=>s.progress===null).length;if(noProgress)warnings.push(`${noProgress} 首樂曲沒有可辨識的百次任務，顯示未知而非 0`);if(!songs.length)warnings.push('此檔案沒有樂曲成績紀錄。');
const ratings=records(p,'_topHighScoreRatings').map(r=>({band:num(r._bandId,'樂團 ID'),type:num(r._musicType,'類型'),id:num(r._mstLiveMusicId,'樂曲 ID'),diff:num(r._difficulty,'難度'),value:num(r._highScoreRating,'Rating')}));const daily=DAILY.map(id=>{let n=tasks.get(id)?._startCount;return {id,count:Number.isSafeInteger(n)&&n>=0?n:null}});return {source:"starmoe",profileId:profileId(p._profileId),date:date(raw),exportMs:Number.isFinite(raw._starmoeBox?.modifiedAt)?raw._starmoeBox.modifiedAt:null,songs,extra,ratings,bands:BANDS,daily,warnings,unknown};}

function hnum(v,label){if(typeof v==='string'&&/^\d+$/.test(v))v=Number(v);return num(v,label)}
function hoptional(v,label){return v===undefined||v===null?null:hnum(v,label)}
function parseHaneoka(raw){
 if(raw.schema!=='haneoka-game-save-v1'||raw.server!=='intl')throw Error('僅支援 Haneoka v1 國際服（intl）JSON。');
 const p=raw.player;if(!p||typeof p!=='object'||Array.isArray(p)||!Array.isArray(p._liveMusicResults))throw Error('缺少 Haneoka 玩家或樂曲成績欄位。');
 const hasCounters=Array.isArray(p._missionCounters)&&p._missionCounters.length>0;
 if(p._missionCounters!=null&&!Array.isArray(p._missionCounters))throw Error('Haneoka 任務計數器格式錯誤。');
 const counters=new Map(),warnings=[];for(const r of records(p,'_missionCounters')){const k=[hnum(r.missionType,'計數器種類'),hnum(r.param1,'param1'),hnum(r.param2,'param2')].join(':');const v=hnum(r.progress,'進度');if(counters.has(k)&&counters.get(k)!==v)throw Error('計數器重複且不一致：'+k);counters.set(k,v)}
 const get=(type,a=0,b=0)=>counters.get(`${type}:${a}:${b}`)??null;
 const result=new Map();for(const r of records(p,'_liveMusicResults')){const id=hnum(r._masterMusicId,'樂曲 ID');if(result.has(id))throw Error('樂曲 ID 重複：'+id);result.set(id,r)}
 const ids=new Set(result.keys());for(const k of counters.keys()){const [type,a,b]=k.split(':').map(Number);if([76,77,78,81,108].includes(type)&&a>0)ids.add(a)}
 const songs=[...ids].sort((a,b)=>a-b).map(id=>{const r=result.get(id)||{};
 let clear=get(76,id),alt=get(81,id);if(clear===null)clear=alt;else if(alt!==null&&clear!==alt)warnings.push(`${id}：76 與 81 計數不一致，以 76 為準`);
 const byDiff=[1,2,3,4].map(d=>get(108,id,d));const recorded=byDiff.filter(x=>x!==null).reduce((a,b)=>a+b,0);if(clear!==null&&recorded===clear){for(let i=0;i<4;i++)if(byDiff[i]===null)byDiff[i]=0;}else if(clear!==null&&byDiff.some(x=>x!==null))warnings.push(`${id}：各難度計數合計未能核對總通關，保留未知值`);
 const status=DIFFS.map(d=>hoptional(r['_'+d.toLowerCase()+'ClearedStatus'],d+' 狀態')),scores=DIFFS.map(d=>hoptional(r['_'+d.toLowerCase()+'HighScore'],d+' 分數'));
 return {...songMeta(id),progress:clear===null?null:Math.min(clear,100),clearCount:clear,fcCount:get(77,id),apCount:get(78,id),byDiff,rawModeCounts:[144,145,146].map(type=>[1,2,3,4].map(d=>get(type,d,id))),status,scores,high:Math.max(0,...scores.map(x=>x??0)),scoreRewards:[null,null,null,null,null],comboRewards:Array.from({length:4},()=>[null,null,null,null]),unlock:null,favorites:null};});
 const stamp=new Date(raw.savedAt??NaN);const date=Number.isNaN(stamp.getTime())?'匯出日期不明':new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(stamp);
 const rows=(key,fields)=>records(p,key).map(r=>Object.fromEntries(fields.map(f=>[f.slice(1),hoptional(r[f],key+' '+f)])));
 const growth={members:rows('_memberCards',['_masterId','_exp','_awakeCount','_rank','_liveSkillLevel','_performanceSkillLevel']),supports:rows('_supportCards',['_masterId','_exp','_rank','_duplicateCount']),items:rows('_bandItems',['_masterId','_level']),characters:rows('_characters',['_masterId','_exp']),friendships:rows('_characterFriendships',['_masterId','_exp']),vip:hoptional(p._vip?._rank,'VIP'),playerExp:hoptional(p._exp,'玩家 EXP')};
 for(const [type,field] of [[76,'clearCount'],[77,'fcCount'],[78,'apCount']]){const n=get(type);if(n!==null&&songs.every(s=>s[field]!==null)&&songs.reduce((a,s)=>a+s[field],0)!==n)warnings.push(`計數器 ${type}：單曲加總與全帳號計數不一致`)}
 const unknown=songs.filter(s=>!Object.hasOwn(SONGS,s.id)).length;if(unknown)warnings.push(`${unknown} 首歌曲缺少內建對照，顯示 ID`);
 warnings.unshift('Haneoka：76/81＝通關、108＝分難度通關（本次可核對）；77/78 暫推定 FC/AP，狀態碼 30 暫解讀為 AP。144–146 保留原始值，未納入分難度 FC/AP。Rating、獎勵領取、多人及 Boost 欄位未提供，不以零代替。');
 if(!hasCounters)warnings.unshift('此 Haneoka 檔案未提供任務計數器：通關次數、百次進度、FC/AP 累計及演出排行均未知；仍可分析樂曲成績與養成。');
 return {source:'haneoka',profileId:profileId(p._profileId),hasCounters,counterDate:hasCounters?date:null,date,exportMs:Number.isNaN(stamp.getTime())?null:stamp.getTime(),songs,extra:[],ratings:[],bands:BANDS,daily:[],warnings,unknown:[],growth,liveTotals:{clear:get(76),fc:get(77),ap:get(78),raw102:get(102),raw137:get(137)}};
}
function parse(raw){if(raw?.schema==='haneoka-game-save-v1')return parseHaneoka(raw);return parseStarMoe(raw)}
function compareGrowth(d,base){
 if(!d.growth||!base.growth)return null;
 const result={beforeDate:base.sourceDates?.haneoka||base.date,afterDate:d.sourceDates?.haneoka||d.date};
 for(const [key,countKey] of [['characters','characterMatched'],['friendships','friendshipMatched']]){
  const old=new Map((Array.isArray(base.growth[key])?base.growth[key]:[]).filter(x=>Number.isSafeInteger(x.masterId)&&Number.isSafeInteger(x.exp)&&x.exp>=0).map(x=>[x.masterId,x.exp]));
  const current=(Array.isArray(d.growth[key])?d.growth[key]:[]).filter(x=>Number.isSafeInteger(x.masterId)&&Number.isSafeInteger(x.exp)&&x.exp>=0&&old.has(x.masterId));
  result[countKey]=current.length;
  result[key]=current.map(x=>({id:x.masterId,before:old.get(x.masterId),after:x.exp})).filter(x=>x.before!==x.after);
 }
 return result.characterMatched||result.friendshipMatched?result:null;
}

function compareSnapshot(d,base){if(!base||base===d||!Array.isArray(base.songs))return;if(differentAccounts(d,base)){d.warnings.unshift('與前次快照玩家 ID 不同，不進行進度比較。');return;}if(!identity(d)||!identity(base)){d.warnings.unshift('至少一份快照缺少已確認玩家 ID，未自動比較。');return;}d.comparison=makeLiveComparison(d,base);}

function safeJSON(d){return JSON.stringify(d).replace(/</g,'\\u003c')}
// Derive zeros only in report/comparison views. Never write them back to raw saves.
function withUnplayed(d){
 const list=v=>Array.isArray(v)?v.filter(Boolean):[];
 const rows=x=>[...list(x?.songs),...list(x?.extra)];
 const byId=x=>new Map(rows(x).map(s=>[Number(s.id),s]));
 const h=d.source==='merged'?d.sources?.haneoka:d.source==='haneoka'?d:null;
 const star=d.source==='merged'?d.sources?.starmoe:d.source==='starmoe'?d:null;
 const hm=byId(h),sm=byId(star),all=byId(d);
 const positive=v=>Array.isArray(v)?v.some(positive):v===true||Number(v)>0;
 const played=s=>s&&positive([s.progress,s.high,s.scores,s.status,s.byDiff,s.clearCount,s.fcCount,s.apCount,s.rawModeCounts,s.scoreRewards,s.comboRewards]);
 const zeros=a=>Array.isArray(a)&&a.length===4&&[0,1,2,3].every(i=>a[i]===0);
 const complete=s=>s&&(zeros(s.byDiff)||(zeros(s.scores)&&zeros(s.status)));
 const total=h?.liveTotals?.clear,hr=rows(h);
 const reconciled=h?.hasCounters!==false&&Number.isSafeInteger(total)&&total>=0&&hr.length>0&&hm.size===hr.length&&
  !h.liveTotalCarried?.includes('clear')&&!h.counterInheritedCount&&(!h.counterDate||h.counterDate===h.date)&&
  hr.every(s=>!s.counterCarried?.length&&(s.clearCount==null?!played(s):Number.isSafeInteger(s.clearCount)&&s.clearCount>=0))&&
  hr.reduce((n,s)=>n+(s.clearCount??0),0)===total;
 const additions=[],changes=new Map(),titles=[];
 for(const [key,release] of Object.entries(SONG_RELEASE_MS)){
  const id=Number(key),s=all.get(id),a=hm.get(id),b=sm.get(id);
  if(s?.progress!=null||played(s)||played(a)||played(b)||s?.counterCarried?.length)continue;
  if([d,h,star].some(x=>list(x?.ratings).some(r=>Number(r.id)===id&&r.value>0)))continue;
  const hZero=h&&sourceStamp(h)>=release&&(complete(a)||reconciled);
  const starZero=star&&sourceStamp(star)>=release&&complete(b);
  if(!hZero&&!starZero)continue;
  const row={...(s||{...songMeta(id),noResult:true}),progress:0,progressSource:hZero?'haneoka':'starmoe',unplayedZero:true};
  if(hZero)row.clearCount=0;
  if(s)changes.set(s,row);else additions.push(row);
  titles.push(SONGS[id][0]);
 }
 if(!titles.length)return d;
 const songs=list(d.songs).map(s=>changes.get(s)||s),extra=list(d.extra).map(s=>changes.get(s)||s).concat(additions);
 const note='新歌未通關，百次進度按 0 次計算：'+titles.join('、')+'。';
 const warnings=list(d.warnings).filter(w=>typeof w!=='string'||!w.includes('首樂曲沒有可辨識的百次任務'));
 return {...d,songs,extra,warnings:[note,...warnings],comparisonNotice:[d.comparisonNotice,note].filter(Boolean).join(' ')};
}
function makeLiveComparison(d,base){
 d=withUnplayed(d);base=withUnplayed(base);
 const all=x=>[...(Array.isArray(x.songs)?x.songs:[]),...(Array.isArray(x.extra)?x.extra:[])].filter(s=>s&&Number.isSafeInteger(Number(s.id)));
 const count=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
 const p=x=>Math.min(100,x);
 const old=new Map(all(base).map(s=>[Number(s.id),s])),now=new Map(all(d).map(s=>[Number(s.id),s]));
 const beforeStamp=sourceStamp(base),afterStamp=sourceStamp(d);
 const ids=new Set([...now.keys(),...old.keys()]);
 const preRelease=(id,stamp,otherStamp)=>Number.isFinite(SONG_RELEASE_MS[id])&&Number.isFinite(stamp)&&Number.isFinite(otherStamp)&&stamp<SONG_RELEASE_MS[id]&&otherStamp>=SONG_RELEASE_MS[id];
 let actualMatched=0,newReleaseMatched=0,newReleaseNet=0;const changes=[],matchedIds=[];
 for(const id of ids){
  let b=old.get(id),s=now.get(id),releaseSide=null;
  if(!b&&s&&count(s.progress)&&preRelease(id,beforeStamp,afterStamp)){b={progress:0,clearCount:0};releaseSide='before';}
  else if(!s&&b&&count(b.progress)&&preRelease(id,afterStamp,beforeStamp)){s={progress:0,clearCount:0};releaseSide='after';}
  if(!b||!s||!count(b.progress)||!count(s.progress))continue;
  if((s.unplayedZero&&b.progress>0&&afterStamp>=beforeStamp)||(b.unplayedZero&&s.progress>0&&beforeStamp>=afterStamp))continue;
  matchedIds.push(id);
  const before=p(b.progress),after=p(s.progress),delta=after-before,actual=count(s.clearCount)&&count(b.clearCount)?s.clearCount-b.clearCount:null;
  if(actual!==null)actualMatched++;
  if(releaseSide){newReleaseMatched++;newReleaseNet+=delta;}
  if(delta||actual||releaseSide)changes.push({id,title:SONGS[id]?.[0]??s.title??b.title,before,after,delta,actual,...(releaseSide?{releaseSide}: {})});
 }
 return {date:base.date,source:base.source||'starmoe',afterDate:d.date,afterSource:d.source||'starmoe',beforeSourceDates:base.sourceDates,afterSourceDates:d.sourceDates,beforeCounterDate:base.counterDate,afterCounterDate:d.counterDate,matched:matchedIds.length,matchedIds,excludedCount:ids.size-matchedIds.length,actualMatched,newReleaseMatched,newReleaseNet,changes,growth:compareGrowth(d,base)};
}
// Render only dashboard fields, never the duplicate source snapshots or player identity.
// Older cloud snapshots are repaired in memory only; original records stay unchanged.
function reportSnapshot(d){
 d=withUnplayed(d);
 const ar=v=>Array.isArray(v)?v:[],fixed=(v,n)=>Array.from({length:n},(_,i)=>v?.[i]??null);
 const song=s=>{const id=Number(s.id);return {...s,...songMeta(id,s),progress:s.progress??null,clearCount:s.clearCount??null,fcCount:s.fcCount??null,apCount:s.apCount??null,byDiff:fixed(s.byDiff,4),status:fixed(s.status,4),scores:fixed(s.scores,4),scoreRewards:fixed(s.scoreRewards,5),comboRewards:Array.from({length:4},(_,i)=>fixed(s.comboRewards?.[i],4))};};
 const warnings=ar(d.warnings).filter(x=>typeof x==='string').slice();
 const legacy=!Array.isArray(d.extra)||!Array.isArray(d.ratings)||!Array.isArray(d.daily)||!Array.isArray(d.warnings)||ar(d.songs).some(s=>!s||!Array.isArray(s.status)||!Array.isArray(s.scores)||!Array.isArray(s.scoreRewards)||!Array.isArray(s.comboRewards));
 if(legacy)warnings.unshift('此為舊版快照；缺少的統計欄位保留未知，不會覆寫原始紀錄。');
 const g=d.growth&&typeof d.growth==='object'?d.growth:null;
 const growth=g?{...g,members:ar(g.members),supports:ar(g.supports),items:ar(g.items),characters:ar(g.characters),friendships:ar(g.friendships)}:null;
 const sourceDates=d.source==='merged'?{haneoka:d.sourceDates?.haneoka??d.sources?.haneoka?.date??'未提供',starmoe:d.sourceDates?.starmoe??d.sources?.starmoe?.date??'未提供'}:d.sourceDates;
 return {source:d.source||'starmoe',date:d.date||'日期不明',sourceDates,counterDate:d.counterDate??null,songs:ar(d.songs).filter(s=>s&&Number.isSafeInteger(Number(s.id))).map(song),extra:ar(d.extra).filter(s=>s&&Number.isSafeInteger(Number(s.id))).map(song),bands:Array.isArray(d.bands)&&d.bands.length?d.bands:BANDS,ratings:ar(d.ratings).filter(r=>r&&Number.isFinite(r.value)),daily:ar(d.daily),warnings,growth,liveTotals:d.liveTotals??null,comparison:d.comparison&&Array.isArray(d.comparison.changes)?d.comparison:null,comparisonNotice:typeof d.comparisonNotice==='string'?d.comparisonNotice:'',comparisonOpen:d.comparisonOpen===true};
}
let reportTicket=0,reportLoadTimer=null,reportStartTimer=null,reportReady=false,reportAttempt=0;
const REPORT_WAIT=10000;
function stopReportTimers(){clearTimeout(reportLoadTimer);clearTimeout(reportStartTimer);reportLoadTimer=reportStartTimer=null;}
function reportMessage(text,canRetry=false){$('reportStateText').textContent=text;$('reportTryAgain').hidden=!canRetry;$('reportState').hidden=false;}
function cancelReport(){++reportTicket;stopReportTimers();reportReady=false;$('reportState').hidden=true;}
function startReport(d,attempt=0){
 stopReportTimers();const token=String(++reportTicket);reportAttempt=attempt;reportReady=false;
 reportMessage(attempt?'報表載入較慢，正在自動重新載入…':'資料已讀取，正在載入分析報表…');
 let page;try{page=TEMPLATE.replace('__REPORT_TOKEN__',()=>token).replace('__PLAYER_DATA__',()=>safeJSON(reportSnapshot(d)));}catch(e){reportMessage('無法準備分析報表（舊資料格式可能不完整）。請重新載入報表或切換歷史紀錄。',true);return;}
 const frame=$('frame');
 function timeout(){if(String(reportTicket)!==token||reportReady||!current)return;
  if(document.hidden){reportLoadTimer=setTimeout(timeout,REPORT_WAIT);return;}
  if(attempt===0){startReport(current,1);return;}
  reportMessage('資料已讀取，但分析報表未能啟動。請按「重新載入報表」，或切換資料檢視後再試。',true);
 }
 // Allow the parent flex layout to establish a visible frame before navigating to srcdoc.
 frame.hidden=false;
 reportStartTimer=setTimeout(()=>{if(String(reportTicket)!==token||!current)return;try{frame.srcdoc=page;reportLoadTimer=setTimeout(timeout,REPORT_WAIT);}catch(e){reportMessage('瀏覽器未能開啟分析報表，請重新載入。',true);}},0);
}
window.addEventListener('message',e=>{const m=e.data;if(e.source!==$('frame').contentWindow||!m||m.type!=='our-notes-report'||m.token!==String(reportTicket))return;
 if(m.state==='ready'){reportReady=true;stopReportTimers();$('reportState').hidden=true;}
 else if(m.state==='error'){const wasReady=reportReady;reportReady=false;stopReportTimers();if(!wasReady&&reportAttempt===0&&current){startReport(current,1);return;}reportMessage('分析報表執行失敗（'+(typeof m.code==='string'?m.code.slice(0,30):'RenderError')+'）。資料未刪除，請重新載入或切換快照。',true);}
});
for(const id of ['retryReport','reportTryAgain'])$(id).addEventListener('click',()=>{if(current)startReport(current);});

function display(d){current=d;$('welcome').hidden=true;$('shell').classList.add('loaded');for(const id of ['txt','csv','chartcsv','replace','retryReport','reset'])$(id).hidden=false;startReport(d);$('fileinfo').textContent=`${d.date} · ${sourceLabel(d.source)} · ${d.songs.length} 首成績`;}
for(const id of ['choose','replace'])$(id).addEventListener('click',()=>$('file').click());$('file').addEventListener('change',e=>load(e.target.files[0]));const drop=$('drop');for(const evt of ['dragenter','dragover'])drop.addEventListener(evt,e=>{e.preventDefault();drop.classList.add('drag')});for(const evt of ['dragleave','drop'])drop.addEventListener(evt,e=>{e.preventDefault();drop.classList.remove('drag')});drop.addEventListener('drop',e=>load(e.dataTransfer.files[0]));$('reset').addEventListener('click',()=>{serial++;cancelReport();current=null;resetEdition();$('frame').srcdoc='';$('frame').hidden=true;$('welcome').hidden=false;$('shell').classList.remove('loaded');for(const id of ['txt','csv','chartcsv','replace','retryReport','reset'])$(id).hidden=true;$('fileinfo').textContent='';$('error').textContent='';});
$('txt').addEventListener('click',()=>{if(!current)return;const d=exportSnapshot(current),all=[...d.songs,...d.extra],valid=all.filter(s=>s.progress!==null),n=valid.length,total=valid.reduce((a,s)=>a+s.progress,0),done=valid.filter(s=>s.progress===100).length;const lines=['Our Notes｜單曲百次通關進度','資料日期：'+d.date,...(d.sourceDates?['Haneoka：'+d.sourceDates.haneoka,'StarMoe：'+d.sourceDates.starmoe]:[]),`已辨識 ${n} 首｜已達標 ${done} 首｜未達標 ${n-done} 首`,n?`整體進度：${total}/${n*100}｜剩餘 ${n*100-total} 次`:'整體進度：未提供（無可辨識的計數）',''];for(const b of d.bands){const arr=all.filter(s=>s.band===b.id).sort((a,b)=>(a.progress===null?102:a.progress===100?101:100-a.progress)-(b.progress===null?102:b.progress===100?101:100-b.progress)||a.id-b.id);if(!arr.length)continue;lines.push('【'+b.name+'】');for(const s of arr)lines.push(`${s.title}｜${s.progress===null?'未知':s.progress+'/100｜'+(s.progress===100?'已達標':'還差 '+(100-s.progress)+' 次')+(s.clearCount==null?'':'｜實際 '+s.clearCount+' 次')}`);lines.push('')}if(d.unknown.length){lines.push('【未知任務】');for(const [id,n] of d.unknown)lines.push(`${id}：${n??'未知'}`)}const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\n')],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='our_notes_clear100.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});


function exportSnapshot(raw){
 return {...reportSnapshot(raw),unknown:Array.isArray(raw.unknown)?raw.unknown:[]};
}
function comparisonDeltas(comparison){
 const index=new Map((Array.isArray(comparison?.matchedIds)?comparison.matchedIds:[]).map(id=>[Number(id),0]));
 for(const x of comparison?.changes||[])index.set(Number(x.id),x.delta);
 return index;
}
function downloadCSV(chart){
 if(!current)return;
 const d=exportSnapshot(current),deltas=comparisonDeltas(d.comparison),rows=[],
 q=v=>'"'+(typeof v==='string'&&/^[=+@\-\t\r]/.test(v)?"'"+v:String(v??'')).replace(/"/g,'""')+'"',duration=id=>EXPORT_BGM_SECONDS[id]??EXPORT_REF_SECONDS[id]??null;
 if(chart){rows.push(['歌曲ID','歌曲','樂團','難度','譜面等級','通關次數','最高分','達成狀態碼','144 原始','145 原始','146 原始']);for(const s of d.songs)for(let i=0;i<4;i++)rows.push([s.id,s.title,d.bands.find(b=>b.id===s.band)?.name,DIFFS[i],EXPORT_CHART_LEVELS[s.id]?.[i],s.byDiff?.[i],s.scores[i],s.status[i],s.rawModeCounts?.[0]?.[i],s.rawModeCounts?.[1]?.[i],s.rawModeCounts?.[2]?.[i]])}
 else{rows.push(['歌曲ID','歌曲','樂團','百次進度','剩餘次數','實際通關','FC推定','AP推定','EASY通關','NORMAL通關','HARD通關','EXPERT通關','EXPERT難度','曲長秒','曲長來源','剩餘播放分鐘','最高分','EXPERT最高分','較選取基準百次差異']);for(const s of [...d.songs,...d.extra]){const sec=duration(s.id),rem=s.progress==null?null:100-s.progress;rows.push([s.id,s.title,d.bands.find(b=>b.id===s.band)?.name,s.progress,rem,s.clearCount,s.fcCount,s.apCount,...(s.byDiff||[null,null,null,null]),EXPORT_CHART_LEVELS[s.id]?.[3],sec,Object.hasOwn(EXPORT_REF_SECONDS,s.id)?'Haneoka 參考':sec!=null?'Moenotes':'',sec!=null&&rem!=null?(sec*rem/60).toFixed(2):null,s.high,s.scores?.[3],deltas.get(s.id)??null])}}
 if(PRIVATE_EDITION&&d.counterDate){rows[0].push('Haneoka計數日期');for(const row of rows.slice(1))row.push(d.counterDate)}
 if(d.sourceDates){rows[0].push('Haneoka資料日期','StarMoe資料日期');for(const row of rows.slice(1))row.push(d.sourceDates.haneoka,d.sourceDates.starmoe)}
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=chart?'our_notes_chart_details.csv':'our_notes_song_summary.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('csv').addEventListener('click',()=>downloadCSV(false));$('chartcsv').addEventListener('click',()=>downloadCSV(true));
(()=>{
 const shell=document.getElementById('shell'),top=shell.querySelector('.top'),menu=document.getElementById('mobileMenu'),panel=document.getElementById('mobilePanel'),actions=document.getElementById('mobileActions'),mq=matchMedia('(max-width:760px)');
 const items=['txt','csv','chartcsv','retryReport','reset','logout','historyBar','mergeBar','syncStatus'].map(id=>document.getElementById(id)).filter(Boolean).map(el=>{const anchor=document.createComment('mobile-position:'+el.id);el.before(anchor);return {el,anchor}});
 function position(){panel.style.top=(top.offsetTop+top.offsetHeight+5)+'px'}
 function close(){panel.hidden=true;menu.setAttribute('aria-expanded','false');menu.textContent='管理 ☰'}
 function open(){position();panel.hidden=false;menu.setAttribute('aria-expanded','true');menu.textContent='收合 ×'}
 function layout(){close();for(const {el,anchor} of items){if(mq.matches){(['historyBar','mergeBar','syncStatus'].includes(el.id)?panel:actions).append(el)}else{anchor.after(el)}}}
 menu.addEventListener('click',()=>panel.hidden?open():close());document.getElementById('mobileClose').addEventListener('click',()=>{close();menu.focus()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();menu.focus()}});
 document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!menu.contains(e.target))close()});
 for(const id of ['replace','retryReport','reset','logout','txt','csv','chartcsv','latest','saveMerge'])document.getElementById(id)?.addEventListener('click',close);
 document.getElementById('frame').addEventListener('load',close);
 // Sandboxed iframe sends only lifecycle status and a dismissal signal, never player data.
 window.addEventListener('message',e=>{if(e.source===document.getElementById('frame').contentWindow&&e.data==='our-notes-close-mobile-menu')close()});
 mq.addEventListener('change',layout);window.addEventListener('resize',()=>{if(!panel.hidden)position()});layout();
})();
