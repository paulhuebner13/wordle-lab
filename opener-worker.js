// Rank by unique letters, then weighted frequency. Exact for <=2 free words;
// bounded beam search for more. Required words are fixed in every combination.
const F=[780,200,400,380,1100,140,300,230,860,25,97,530,270,720,610,280,19,730,870,670,330,100,91,27,160,44];
function mask(w){let m=0;for(const c of w)m|=1<<(c.charCodeAt(0)-97);return m;}
function count(m){let n=0;while(m){m&=m-1;n++;}return n;}
// Byte tables make millions of union evaluations inexpensive.
const counts=new Uint8Array(256), weights=Array.from({length:4},()=>new Uint16Array(256));
for(let v=1;v<256;v++){
  const b=v&-v, bit=31-Math.clz32(b);counts[v]=counts[v^b]+1;
  for(let i=0;i<4;i++)weights[i][v]=weights[i][v^b]+(F[i*8+bit]||0);
}
function weight(m){return weights[0][m&255]+weights[1][(m>>>8)&255]+weights[2][(m>>>16)&255]+weights[3][m>>>24];}
function rank(m){return (counts[m&255]+counts[(m>>>8)&255]+counts[(m>>>16)&255]+counts[m>>>24])*10000+weight(m);}
// Keep a second beam favoring rare letters; otherwise high-frequency early
// choices can crowd out Q/J/X/Z coverage in longer combinations.
const rareWeights=Array.from({length:4},()=>new Uint16Array(256));
const rare=F.map(v=>Math.round(1000/Math.sqrt(v)));
for(let v=1;v<256;v++){const b=v&-v,bit=31-Math.clz32(b);for(let i=0;i<4;i++)rareWeights[i][v]=rareWeights[i][v^b]+(rare[i*8+bit]||0);}
function rareRank(m){return count(m)*10000+rareWeights[0][m&255]+rareWeights[1][(m>>>8)&255]+rareWeights[2][(m>>>16)&255]+rareWeights[3][m>>>24];}
const BEAM=400, KEEP=10;
function calculate(words, emit=()=>{}, required=[], maxSize=6){
  const dictionary=[...new Set(words)].sort();
  const fixed=[...new Set(required)];
  if(fixed.length>6||fixed.some(w=>!dictionary.includes(w)))throw new Error('Invalid required words');
  const pool=dictionary.filter(w=>!fixed.includes(w)).map(word=>({word,mask:mask(word)}));
  const base=fixed.reduce((m,w)=>m|mask(w),0), results={};
  function result(path){return {words:[...fixed,...path.ids.map(i=>pool[i].word)],mask:path.mask,count:count(path.mask),score:weight(path.mask)/100};}
  if(fixed.length){results[fixed.length]=[result({ids:[],mask:base})];emit(fixed.length,results[fixed.length]);}
  let beam=[{ids:[],mask:base,rank:rank(base)}];
  for(let depth=1;depth<=maxSize-fixed.length;depth++){
    const size=fixed.length+depth, top=[], bestByMask=new Map(), rareByMask=new Map();let beamFloor=-1, rareFloor=-1;
    function trim(){const keep=[...bestByMask.values()].sort((a,b)=>b.rank-a.rank).slice(0,BEAM);bestByMask.clear();for(const p of keep)bestByMask.set(p.mask,p);beamFloor=keep.length===BEAM?keep[keep.length-1].rank:-1;}
    function trimRare(){const keep=[...rareByMask.values()].sort((a,b)=>b.rareRank-a.rareRank).slice(0,BEAM);rareByMask.clear();for(const p of keep)rareByMask.set(p.mask,p);rareFloor=keep.length===BEAM?keep[keep.length-1].rareRank:-1;}
    function consider(p,i){
      if(p.ids.includes(i))return;
      const m=p.mask|pool[i].mask, r=rank(m);
      const forTop=top.length<KEEP||r>top[top.length-1].rank;
      const forBeam=size<maxSize&&r>=beamFloor&&!bestByMask.has(m);
      const rr=size<maxSize?rareRank(m):0;
      const forRare=size<maxSize&&rr>=rareFloor&&!rareByMask.has(m);
      if(!forTop&&!forBeam&&!forRare)return;
      const ids=[...p.ids,i].sort((a,b)=>a-b), item={ids,mask:m,rank:r,rareRank:rr};
      if(forTop){const key=ids.join(',');if(!top.some(t=>t.key===key)){item.key=key;top.push(item);top.sort((a,b)=>b.rank-a.rank);if(top.length>KEEP)top.pop();}}
      if(forBeam){bestByMask.set(m,item);if(bestByMask.size>BEAM*12)trim();}
      if(forRare){rareByMask.set(m,item);if(rareByMask.size>BEAM*12)trimRare();}
    }
    if(depth===1){for(let i=0;i<pool.length;i++)consider(beam[0],i);}
    else if(depth===2){ // Exhaustive, independent of the beam from depth one.
      for(let i=0;i<pool.length;i++){const m=base|pool[i].mask,p={ids:[i],mask:m};for(let j=i+1;j<pool.length;j++)consider(p,j);}
    }else{for(const p of beam)for(let i=0;i<pool.length;i++)consider(p,i);}
    results[size]=top.map(result);emit(size,results[size]);
    trim();trimRare();beam=[...new Map([...bestByMask,...rareByMask]).values()];
  }
  return results;
}
if(typeof self!=='undefined')self.addEventListener('message',e=>{
  const {requestId,words,required=[]}=e.data;
  try{calculate(words,(size,results)=>self.postMessage({requestId,size,results}),required);}
  catch(error){self.postMessage({requestId,error:error.message});}
});
if(typeof module!=='undefined')module.exports={calculate,mask,count,weight,rank};
