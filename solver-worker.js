// Every accepted word is both a possible answer and a legal probe.
// Packed 5-bit letters; a bitset of unused answer positions handles duplicates exactly.
const powers = [1,3,9,27,81];
function pack(w) { let x=0; for(let i=0;i<5;i++) x|=(w.charCodeAt(i)-97)<<(5*i); return x; }
function pattern(g,a) {
  let key=0, used=0, green=0;
  for(let i=0;i<5;i++) if(((g^a) >>> (5*i) & 31)===0) {key+=2*powers[i]; used|=1<<i; green|=1<<i;}
  for(let i=0;i<5;i++) {
    if(green & (1<<i)) continue;
    const c=(g >>> (5*i))&31;
    for(let j=0;j<5;j++) if(!(used & (1<<j)) && ((a >>> (5*j))&31)===c) {used|=1<<j; key+=powers[i]; break;}
  }
  return key;
}
function rank(candidates, allWords, turns) {
  const answers=candidates.map(pack), set=new Set(candidates), buckets=new Uint32Array(243), n=answers.length;
  const logs=Array.from({length:n+1},(_,i)=>i ? i*Math.log2(i):0), top=[];
  const pool=turns===1 ? candidates : allWords;
  for(const word of pool) {
    const g=pack(word); buckets.fill(0);
    for(const a of answers) buckets[pattern(g,a)]++;
    let sum=0,squares=0,worst=0;
    for(let i=0;i<242;i++) {const c=buckets[i]; if(c){sum+=logs[c];squares+=c*c;worst=Math.max(worst,c);}}
    const item={word,entropy:Math.log2(n)-sum/n,expectedRemaining:squares/n,worst,isCandidate:set.has(word)};
    top.push(item);
    top.sort((a,b)=> turns===2 ? a.worst-b.worst || Number(b.isCandidate)-Number(a.isCandidate) || b.entropy-a.entropy || a.word.localeCompare(b.word) : b.entropy-a.entropy || a.worst-b.worst || a.expectedRemaining-b.expectedRemaining || Number(b.isCandidate)-Number(a.isCandidate) || a.word.localeCompare(b.word));
    if(top.length>8) top.pop();
  }
  return top;
}
// Returns a proof, a complete disproof, or unknown. No heuristic failure is a disproof.
function prove(candidates, allWords, turns, suggestions, budget=1800) {
  if(!candidates.length) return {status:'unknown'};
  if(turns<=0) return {status:'no'};
  if(candidates.length<=turns) return {status:'yes',word:candidates[0]};
  if(turns===1) return {status:'no'};
  const direct=suggestions.find(x=>x.worst<=turns-1);
  if(direct) return {status:'yes',word:direct.word};
  // With two turns all possible legal probes have been scored by worst bucket.
  if(turns===2) return {status:'no'};
  if(candidates.length>85) return {status:'unknown'};
  const deadline=Date.now()+budget, words=allWords.map(word=>({word,g:pack(word)}));
  const packed=candidates.map(pack), memo=new Map();
  const wordMap=new Map(words.map(x=>[x.g,x.word]));
  function search(list,t,preferred=[]) {
    if(list.length<=t) return {status:'yes',word:wordMap.get(list[0])};
    if(t<=1) return {status:'no'};
    if(Date.now()>deadline) return {status:'unknown'};
    const key=t+':'+list.join(','); if(memo.has(key)) return memo.get(key);
    const preferredSet=new Set(preferred), seen=new Set(), candidatesHere=new Set(list);
    const ordered=[...preferred.map(word=>({word,g:pack(word)})), ...list.filter(g=>!preferredSet.has(wordMap.get(g))).map(g=>({g,word:wordMap.get(g)})), ...words];
    let unknown=false;
    for(const {word,g} of ordered) {
      if(seen.has(g)) continue; seen.add(g);
      if(Date.now()>deadline) return {status:'unknown'};
      const groups=new Map();
      for(const a of list) {const k=pattern(g,a); if(k===242) continue; if(!groups.has(k))groups.set(k,[]); groups.get(k).push(a);}
      if([...groups.values()].some(x=>x.length===list.length)) continue;
      const parts=[...groups.values()].sort((a,b)=>b.length-a.length);
      if(t===2 && parts.some(x=>x.length>1)) continue;
      let failed=false, unresolved=false;
      for(const p of parts) {const result=search(p,t-1); if(result.status==='no'){failed=true;break;} if(result.status==='unknown')unresolved=true;}
      if(!failed&&!unresolved){const r={status:'yes',word};memo.set(key,r);return r;}
      if(!failed&&unresolved) unknown=true;
    }
    const r={status:unknown?'unknown':'no'}; if(!unknown)memo.set(key,r); return r;
  }
  return search(packed,turns,suggestions.map(x=>x.word));
}
function solve({candidates,allWords,turns}) {
  const suggestions=rank(candidates,allWords,turns);
  const force=prove(candidates,allWords,turns,suggestions);
  // A guaranteed first move takes priority over an entropy-only choice.
  if(force.status==='yes' && force.word && suggestions[0]?.word!==force.word) {
    let item=suggestions.find(x=>x.word===force.word);
    if(!item) item=rank(candidates,[force.word],Math.max(2,turns))[0];
    suggestions.splice(0,suggestions.length,item,...suggestions.filter(x=>x.word!==force.word).slice(0,7));
  }
  return {suggestions,force,mode:'full'};
}
if(typeof self!=='undefined') self.addEventListener('message',e=>{
  const {requestId}=e.data;
  self.postMessage({requestId,...solve(e.data)});
});
if(typeof module!=='undefined') module.exports={pack,pattern,rank,prove,solve};
