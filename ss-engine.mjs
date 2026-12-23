// Haneoka engine integration. No account token or original JSON is sent.
export const HANEOKA='https://haneoka.org';
export const FORMAT='8';
export async function loadGameCatalog(server='intl', signal){
  if(!['intl','jp'].includes(server))throw Error('不支援的伺服器');
  const res=await fetch(HANEOKA+'/api/v1/team-builder/'+server,{credentials:'omit',headers:{'X-Haneoka-Format':FORMAT},signal});
  if(!res.ok)throw Error('Haneoka 遊戲資料讀取失敗 HTTP '+res.status);
  const d=await res.json();
  if(d.schema!=='haneoka-team-builder-data-v1'||d.identity?.server!==server||!d.identity.releaseId||!d.identity.sourceId)throw Error('無法核對 Haneoka 遊戲資料版本');
  return d;
}
const num=(v)=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
const field=(o,k)=>o?.[k]??o?.['_'+k];
const req=(v,label)=>{const n=num(v);if(n===null||!Number.isSafeInteger(n)||n<0)throw Error('存檔缺少有效的 '+label);return n;};
function fromExp(table,exp,group,fieldName){
  const e=req(exp,'EXP');const candidates=table.filter(row=>(group==null||row.group===group)&&row.exp<=e);
  if(!candidates.length)throw Error('找不到 EXP 等級對照');
  return candidates.reduce((a,b)=>a.exp>b.exp?a:b)[fieldName];
}
function resolveLevel(rows,c,exp,level){
  const result=num(level)??fromExp(rows,exp,c.levelGroup,'level');
  return req(result,'卡片等級');
}
export function rawGrowth(raw){
  if(raw?.schema!=='haneoka-game-save-v1'||!raw.player)throw Error('請使用 Haneoka 遊戲存檔');
  const p=raw.player;
  return {members:p._memberCards,supports:p._supportCards,characters:p._characters,items:p._bandItems,vip:p._vip?._rank??null,vipPoint:p._vip?._point??null,modifiers:p.playerModifiers??null};
}
export function buildInventory(g,d){
  if(!g||!Array.isArray(g.members)||!Array.isArray(g.supports)||!Array.isArray(g.characters)||!Array.isArray(g.items))throw Error('此快照缺少 Haneoka 卡牌或帳號養成資料');
  const pg=d.progression;
  const members=g.members.map(r=>{
    const id=req(field(r,'masterId'),'團員卡 ID'),c=d.members[id];
    if(!c)throw Error('Haneoka 資料缺少團員卡 '+id);
    const awake=req(field(r,'awakeCount'),'特訓'),rank=req(field(r,'rank'),'覺醒');
    const level=resolveLevel(pg.memberCardLevels,c,field(r,'exp'),field(r,'level'));
    return {key:'m'+id,cardId:id,level,awake,rank,liveSkillLevel:req(field(r,'liveSkillLevel'),'演出技能'),gekisoSkillLevel:req(field(r,'performanceSkillLevel'),'激奏技能')};
  });
  const snaps=g.supports.map(r=>{
    const id=req(field(r,'masterId'),'快照卡 ID'),c=d.snapshots[id];
    if(!c)throw Error('Haneoka 資料缺少快照卡 '+id);
    return {key:'s'+id,cardId:id,level:resolveLevel(pg.supportCardLevels,c,field(r,'exp'),field(r,'level')),rank:req(field(r,'rank'),'開放上限')};
  });
  const characterRanks=Object.fromEntries(g.characters.map(r=>{
    const id=req(field(r,'masterId'),'角色 ID'),rank=num(field(r,'rank'))??fromExp(pg.characterRanks,field(r,'exp'),null,'rank');
    return [id,rank];
  }));
  const bandItems=Object.fromEntries(g.items.map(r=>[req(field(r,'masterId'),'樂團道具 ID'),req(field(r,'level'),'樂團道具等級')]));
  let vipRank=num(g.modifiers?.vipRank)??num(g.vip);
  if(vipRank===null&&num(g.vipPoint)!==null){
    const rows=d.runtimeRules?.tables?.vipRanks?.rows??[];
    vipRank=rows.filter(r=>r.point<=Number(g.vipPoint)).at(-1)?.vipRank??null;
  }
  if(vipRank===null)throw Error('快照缺少 VIP 等級或點數');
  if(members.length<5)throw Error('團員卡不足 5 張');
  for(const xs of [members,snaps])if(new Set(xs.map(x=>x.key)).size!==xs.length)throw Error('存檔有重複卡片 ID');
  return {members,snaps,player:{characterRanks,characterTotalRank:num(g.modifiers?.characterTotalRank)??Object.values(characterRanks).reduce((a,b)=>a+b,0),bandItems,vipRank,characterMemory:g.modifiers?.characterMemoryPoints??{},musicMemory:g.modifiers?.musicMemoryPoints??{}}};
}
export function songThreshold(d,id){
  const group=d.songs[id]?.liveScoreRankGroup;
  const row=d.liveTools.scoreRanks.find(r=>r.group===group&&r.liveScoreRank===7);
  return row?Number(row.requiredScore):null;
}
export function buildRequest(inventory,songs,limit=60000,objective='ss'){
 return {...inventory,unknownPolicy:'min',goal:{kind:'score',songs,criterion:'mean',play:{great:0,good:0,bad:0,miss:0},challengeEventId:null,...(objective==='ss'?{target:{kind:'at-least',rank:7}}:{})},constraints:{requiredMembers:[],excludedMembers:[],requiredSnaps:[],excludedSnaps:[],leader:null,bindings:[],noSnaps:false,minBonusPercent:null},k:1,timeLimitMs:limit};
}
export async function createEngine(d,signal){
 const {createTeamBuilder}=await import('https://haneoka.org/tools/team-builder.js');
 return createTeamBuilder({server:d.identity.server,release:d.identity.releaseId,maxWorkers:Math.max(1,Math.min(globalThis.matchMedia?.('(max-width:760px)').matches?2:4,navigator.hardwareConcurrency||1)),signal});
}
export const DIFFS=['EASY','NORMAL','HARD','EXPERT'];
export function selectSongs(d,snapshot,difficulty){
 const known=new Set((snapshot?.songs??[]).map(x=>Number(x.id)));
 return Object.values(d.songs).filter(s=>{
  const published=s.publishedAt?.some(t=>typeof t==='number'&&t<=Date.now());
  return (known.has(s.musicId)||published)&&s.difficulty?.some(c=>c.difficulty===difficulty);
 }).map(s=>({songId:s.musicId,difficulty}));
}
export function decodeResult(d,result,song){
 const meta=d.songs[song.songId],r=result?.results?.find(x=>x.song?.songId===song.songId&&x.song?.difficulty===song.difficulty),hit=r?.hits?.[0],s=hit?.score;
 const threshold=songThreshold(d,song.songId);
 const title=meta?.musicTitle?.[0]??String(song.songId);
 const level=meta?.difficulty?.find(c=>c.difficulty===song.difficulty)?.displayLevel??null;
 const bandId=meta?.bandId??0;
 const base={songId:song.songId,difficulty:song.difficulty,title,bandId,musicType:meta?.musicType??null,level,threshold,proven:r?.proven===true&&!(result?.unknownCards?.length)};
 if(!s||!s.ranks)return {...base,proven:false,rate:null,error:result?.error??'尚未取得可評估隊伍'};
 const total=Object.values(s.ranks).reduce((a,b)=>a+Number(b),0),passed=Object.entries(s.ranks).filter(([rank])=>Number(rank)>=7).reduce((a,[,b])=>a+Number(b),0);
 if(!(total>0))return {...base,proven:false,rate:null,error:'缺少達標統計'};
 // Rank counts, not mean-grade or display rounding, are authoritative.
 const cards=hit.members.map((key,i)=>{
  const mid=Number(key.slice(1)),sid=hit.snaps[i]?Number(hit.snaps[i].slice(1)):null,m=d.members[mid],support=d.snapshots[sid];
  return {memberId:mid,member:m?.name?.[2]??m?.name?.[0]??key,memberCharacter:m?.characterDescription?.[2]??m?.characterDescription?.[0]??'',snapId:sid,snap:support?.name?.[2]??support?.name?.[0]??(sid??''),memberImage:m?.image??null,snapImage:support?.image??null,power:hit.slotPowers?.[i]??null};
 });
 return {...base,rate:100*passed/total,passed,total,mean:Math.round(s.mean),min:Math.round(s.min),max:Math.round(s.max),power:hit.power,cards};
}
export async function runSongs({engine,inventory,catalog,songs,signal,onProgress=()=>{},limit=60000,batchSize=12,objective='ss'}){
 const rows=new Map();const key=x=>x.songId+':'+x.difficulty;
 async function runBatch(batch){
  signal?.throwIfAborted();const out=await engine.run(buildRequest(inventory,batch,limit,objective));
  signal?.throwIfAborted();
  if(out.unknownCards?.length)throw Error('配隊引擎無法辨識 '+out.unknownCards.length+' 張卡片');
  if(out.stopReason==='error'&&!out.results?.length)throw Error(out.error??'Haneoka 計算失敗');
  for(const song of batch){const item=decodeResult(catalog,out,song),old=rows.get(key(song));
   if(!old||item.proven||(!old.proven&&item.rate!==null&&(old.rate===null||(objective==='mean'?(item.mean??-1)>=(old.mean??-1):item.rate>=old.rate))))rows.set(key(song),item);
  }
  onProgress(Array.from(rows.values()),songs.length);
 }
 for(let i=0;i<songs.length;i+=batchSize)await runBatch(songs.slice(i,i+batchSize));
 // Retry incomplete results once, individually, without interpreting missing as 0%.
 for(const song of songs.filter(s=>!rows.get(key(s))?.proven))await runBatch([song]);
 return songs.map(s=>rows.get(key(s)));
}

// Compare across historical highest scores (all difficulties), never replace a better score.
export function historicalScores(...sources){
 const map=new Map();
 for(const source of sources)for(const s of [...(source?.songs??[]),...(source?.extra??[])]){
  if(s.noResult===true)continue;
  const id=Number(s.id),scores=(s.scores??[]).filter(v=>v!=null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0).map(Number);
  if(Number(s.high)>0)scores.push(Number(s.high));
  if(scores.length)map.set(id,Math.max(map.get(id)??0,...scores));
 }
 return map;
}
export function analyzeResults(rows,history){
 const result={earned:0,stable:0,possible:0,zero:0,unknown:0,pending:0,improved:0,comparable:0,oldTotal:0,meanTotal:0,projectedTotal:0,meanCount:0,meanProven:0,groups:[]};
 const groups=new Map();
 for(let band=1;band<=5;band++)for(let type=1;type<=5;type++)groups.set(band+':'+type,{band,type,current:0,target:0,oldSong:null,newSong:null,known:0});
 for(const r of rows){
  const known=history.has(r.songId),high=known?history.get(r.songId):null,mean=r.meanTeam?.mean??null;
  if(!known||r.threshold==null)result.unknown++;
  else if(high>=r.threshold)result.earned++;
  else if(r.rate===100)result.stable++;
  else if(r.rate>0)result.possible++;
  else if(r.proven&&r.rate===0)result.zero++;
  else result.pending++;
  if(mean!=null){result.meanCount++;if(r.meanTeam.proven)result.meanProven++;}
  if(known&&mean!=null){
   result.comparable++;result.oldTotal+=high;result.meanTotal+=mean;result.projectedTotal+=Math.max(high,mean);
   if(mean>high)result.improved++;
  }
  const g=groups.get(r.bandId+':'+r.musicType);
  if(!g)continue;
  if(known){g.known++;const rating=Math.floor(high/1000);if(rating>g.current){g.current=rating;g.oldSong=r.title;}}
  if(known||mean!=null){
   const rating=Math.floor(Math.max(high??0,mean??0)/1000);
   if(rating>g.target){g.target=rating;g.newSong=r.title;}
  }
 }
 result.groups=Array.from(groups.values());
 result.currentRating=result.groups.reduce((a,g)=>a+g.current,0);
 result.targetRating=result.groups.reduce((a,g)=>a+g.target,0);
 return result;
}
