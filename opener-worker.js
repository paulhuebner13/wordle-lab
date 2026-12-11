// Exact singles and pairs; diversified beam search for larger combinations.
const F=[780,200,400,380,1100,140,300,230,860,25,97,530,270,720,610,280,19,730,870,670,330,100,91,27,160,44];
const FULL=(1<<26)-1;
function mask(w){let m=0;for(const c of w)m|=1<<(c.charCodeAt(0)-97);return m;}
function count(m){let n=0;while(m){m&=m-1;n++;}return n;}
const weightCache=new Map();
function weight(m){let v=weightCache.get(m);if(v!==undefined)return v;let s=0,x=m;while(x){const b=x&-x;s+=F[31-Math.clz32(b)];x^=b;}if(weightCache.size<300000)weightCache.set(m,s);return s;}
function compare(a,b){return b.count-a.count || b.weight-a.weight;}
function make(m,words){return {mask:m,words,count:count(m),weight:weight(m)};}
function calculate(words, emit) {
 const groups=new Map(); for(const word of words){const m=mask(word);if(!groups.has(m))groups.set(m,[]);groups.get(m).push(word);}
 const items=[...groups].map(([m,ws])=>make(m,ws));
 items.sort(compare); const results=[];
 function expand(paths,k){const out=[],seen=new Set();for(const p of paths){const lists=p.parts.map(m=>groups.get(m));function visit(i,chosen){if(out.length>=10)return;if(i===lists.length){const key=[...chosen].sort().join(' ');if(!seen.has(key)){seen.add(key);out.push({words:[...chosen],mask:p.mask,count:p.count,score:p.weight/100});}return;}for(const w of lists[i])if(!chosen.includes(w)){visit(i+1,[...chosen,w]);if(out.length>=10)break;}}visit(0,[]);if(out.length>=10)break;}return out;}
 let beam=items.map(x=>({...x,parts:[x.mask]}));
 results[1]=expand(beam,1);emit(1,results[1]);
 for(let k=2;k<=6;k++) {
   const bestByMask=new Map(), top=[]; let threshold=-1;
   function consider(p,x){if(p.parts.includes(x.mask)&&groups.get(x.mask).length<=p.parts.filter(m=>m===x.mask).length)return;const m=p.mask|x.mask;const n=count(m);if(n<threshold)return;const w=weight(m);const path={mask:m,count:n,weight:w,parts:[...p.parts,x.mask]};
     // Keep several distinct paths per best union so 26-letter ties can yield ten combinations.
     if(top.length<60 || compare(path,top[top.length-1])<0){const key=[...path.parts].sort((a,b)=>a-b).join(',');if(!top.some(t=>t.key===key)){path.key=key;top.push(path);top.sort(compare);if(top.length>60)top.pop();threshold=top.length===60?top[top.length-1].count:-1;}}
     if(!bestByMask.has(m))bestByMask.set(m,path);
   }
   if(k===2){for(let i=0;i<items.length;i++)for(let j=i;j<items.length;j++)consider(beam[i],items[j]);}
   else {for(const p of beam)for(const x of items)consider(p,x);}
   results[k]=expand(top,k);emit(k,results[k]);
   // Preserve the best union masks plus a diversity sample of high-coverage masks.
   beam=[...bestByMask.values()].sort(compare).slice(0,160);
   if(!beam.length)break;
 }
 return results;
}
if(typeof self!=='undefined')self.addEventListener('message',e=>calculate(e.data.words,(size,results)=>self.postMessage({requestId:e.data.requestId,size,results})));
if(typeof module!=='undefined')module.exports={calculate,mask,count,weight};
