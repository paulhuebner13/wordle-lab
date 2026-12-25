const LETTER_FREQUENCY = {
  a: 7.80, b: 2.00, c: 4.00, d: 3.80, e: 11.00, f: 1.40, g: 3.00,
  h: 2.30, i: 8.60, j: 0.25, k: 0.97, l: 5.30, m: 2.70, n: 7.20,
  o: 6.10, p: 2.80, q: 0.19, r: 7.30, s: 8.70, t: 6.70, u: 3.30,
  v: 1.00, w: 0.91, x: 0.27, y: 1.60, z: 0.44
};

const state = {
  words: [],
  preferred: new Set(),
  betweenWords: [],
  betweenPreferred: new Set(),
  betweenLoadError: false,
  sourcePreferred: new Set(),
  requiredOpeners: [],
  openerError: "",
  validSet: new Set(),
  openerResults: {},
  openerRequestId: 0,
  openerWorker: null,
  history: [],
  draftPattern: [0, 0, 0, 0, 0],
  candidates: [],
  solverRequestId: 0,
  solverWorker: null
};

const els = {};

document.addEventListener("DOMContentLoaded", () => {
  cacheElements();
  bindTabs();
  bindCompare();
  bindOpeners();
  bindBetween();
  els.solverSuggestions.addEventListener("click", selectSuggestion);
  els.possibleAnswers.addEventListener("click", selectSuggestion);
  els.bestSuggestion.addEventListener("click", () => fillGuess(els.bestSuggestion.textContent));
  bindSolver();
  bindDictionaryUpload();
  renderFrequencyGrid();
  renderDraftTiles();
  loadBundledDictionary();
});

function cacheElements() {
  [
    "dictionaryStatus", "dictionaryUpload", "openerResults", "openerSize", "openerSizeLabel", "openerMode", "possibleAnswers", "preferredCount", "forceStatus",
    "requiredWords", "requiredForm", "requiredError", "compareWords", "compareForm", "manualMissing", "analyzeButton", "compareError", "manualScore", "manualScoreBar",
    "manualUniqueCount", "manualOverlap", "manualLetters", "solverGuess", "draftTiles",
    "applyFeedback", "solverError", "historyRows", "guessCounter", "undoGuess", "resetSolver",
    "bestSuggestion", "suggestionExplanation", "candidateCount", "solverSuggestions",
    "solverMode", "recommendationLoading", "recommendationContent", "frequencyGrid",
    "betweenForm", "betweenWordA", "betweenWordB", "betweenDistanceA", "betweenDistanceB",
    "betweenRatio", "betweenPercent", "betweenLabelA", "betweenLabelB", "betweenError",
    "betweenRank", "betweenNeighbors", "betweenSolutions"
  ].forEach(id => els[id] = document.getElementById(id));
}

function bindTabs() {
  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(tab => tab.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.remove("active"));
      button.classList.add("active");
      document.getElementById(button.dataset.tab).classList.add("active");
    });
  });
}

function splitWords(text) {
  return text.toLowerCase().trim().split(/[\s,;]+/).filter(Boolean);
}
function bindCompare() {
  els.compareForm.addEventListener("submit", event => {
    event.preventDefault(); analyzeManualWords();
  });
  els.compareWords.addEventListener("input", analyzeManualWords);
}
function bindOpeners() {
  let timer;
  function apply() { clearTimeout(timer); updateRequiredOpeners(); }
  els.requiredForm.addEventListener("submit", event => { event.preventDefault(); apply(); });
  els.requiredWords.addEventListener("input", () => {
    clearTimeout(timer);
    // Never show results for outdated required words.
    state.openerRequestId++; state.openerWorker?.terminate();
    state.openerResults={}; state.openerError=""; renderOpenerRankings();
    timer=setTimeout(apply,250);
  });
  els.openerSize.addEventListener("input", () => {
    if(Number(els.openerSize.value)<state.requiredOpeners.length) els.openerSize.value=state.requiredOpeners.length;
    renderOpenerRankings();
  });
}
function updateRequiredOpeners() {
  const raw=splitWords(els.requiredWords.value), required=[...new Set(raw)];
  state.openerError="";
  if (required.length>6) state.openerError="Maximum 6 required words.";
  else if (required.some(w=>!state.preferred.has(w))) state.openerError=`Not in solution list: ${required.filter(w=>!state.preferred.has(w)).map(w=>w.toUpperCase()).join(", ")}`;
  els.requiredError.textContent=state.openerError;
  if (state.openerError) {
    state.openerRequestId++; state.openerWorker?.terminate(); state.openerResults={}; renderOpenerRankings(); return;
  }
  state.requiredOpeners=required;
  if (Number(els.openerSize.value)<required.length) els.openerSize.value=required.length;
  startOpeners();
}

// Between uses the bundled full dictionary independently of custom solver lists.
function parseBetweenDistance(text) {
  const value = String(text).trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return NaN;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

function betweenRatio(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || (a === 0 && b === 0)) return NaN;
  // Scale before addition to avoid overflow for large input values.
  const scale = Math.max(a, b);
  return (a / scale) / (a / scale + b / scale);
}

function estimateBetween(words, preferred, first, second, distanceA, distanceB) {
  const a = words.indexOf(first), b = words.indexOf(second);
  const ratio = betweenRatio(distanceA, distanceB);
  if (a < 0 || b < 0 || a === b || !Number.isFinite(ratio)) return null;
  const position = a + (b - a) * ratio;
  const center = Math.round(position);
  const neighbors = [-1, 0, 1].map(offset => {
    const index = center + offset;
    return index >= 0 && index < words.length
      ? { word: words[index], index, offset, preferred: preferred.has(words[index]) }
      : null;
  });
  const nearby = [];
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
    if (preferred.has(words[i])) nearby.push({ word: words[i], index: i, offset: i - center });
  }
  nearby.sort((x, y) => Math.abs(x.index - position) - Math.abs(y.index - position) || x.index - y.index);
  return { ratio, position, center, neighbors, nearby: nearby.slice(0, 5) };
}

function bindBetween() {
  els.betweenForm.addEventListener("submit", event => { event.preventDefault(); renderBetween(); });
  for (const input of [els.betweenWordA, els.betweenWordB]) {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/[^a-zA-Z]/g, "").slice(0, 5).toUpperCase();
      renderBetween();
    });
  }
  for (const input of [els.betweenDistanceA, els.betweenDistanceB]) input.addEventListener("input", renderBetween);
  els.betweenRatio.addEventListener("input", () => {
    const fraction = Number(els.betweenRatio.value) / 10000;
    let total = parseBetweenDistance(els.betweenDistanceA.value) + parseBetweenDistance(els.betweenDistanceB.value);
    if (!Number.isFinite(total) || total <= 0) total = 100;
    els.betweenDistanceA.value = String(Number((fraction * total).toPrecision(12)));
    els.betweenDistanceB.value = String(Number(((1 - fraction) * total).toPrecision(12)));
    renderBetween();
  });
  renderBetween();
}

function renderBetween() {
  const first = els.betweenWordA.value.trim().toLowerCase();
  const second = els.betweenWordB.value.trim().toLowerCase();
  const da = parseBetweenDistance(els.betweenDistanceA.value);
  const db = parseBetweenDistance(els.betweenDistanceB.value);
  const ratio = betweenRatio(da, db);
  els.betweenLabelA.textContent = first.toUpperCase() || "A";
  els.betweenLabelB.textContent = second.toUpperCase() || "B";
  els.betweenRatio.disabled = !Number.isFinite(ratio);
  if (Number.isFinite(ratio)) {
    els.betweenRatio.value = Math.round(ratio * 10000);
    els.betweenPercent.textContent = (ratio * 100).toLocaleString("en", {maximumFractionDigits: 2}) + "%";
  } else els.betweenPercent.textContent = "—";

  els.betweenError.textContent = "";
  els.betweenRank.textContent = "—";
  els.betweenSolutions.innerHTML = "";
  function empty(message, error = "") {
    els.betweenNeighbors.innerHTML = '<div class="empty-state"></div>';
    els.betweenNeighbors.firstElementChild.textContent = message;
    els.betweenError.textContent = error;
  }
  if (!state.betweenWords.length) { empty(state.betweenLoadError ? "Word lists unavailable." : "Loading words…"); return; }
  if (!first || !second) { empty("Enter both words."); return; }
  if (first.length !== 5 || second.length !== 5) { empty("Enter two five-letter words."); return; }
  if (!Number.isFinite(ratio)) { empty("No estimate.", "Use non-negative distances, not both zero."); return; }
  const missing = [first, second].filter(w => !state.betweenWords.includes(w));
  if (missing.length) { empty("No estimate.", "Not in valid word list: " + [...new Set(missing)].join(", ").toUpperCase()); return; }
  if (first === second) { empty("No estimate.", "Choose two different words."); return; }

  const result = estimateBetween(state.betweenWords, state.betweenPreferred, first, second, da, db);
  els.betweenRank.textContent = "#" + (result.center + 1).toLocaleString("en") + " / " + state.betweenWords.length.toLocaleString("en");
  els.betweenNeighbors.innerHTML = result.neighbors.map((item, i) => {
    const label = ["Previous", "Estimate", "Next"][i];
    return '<div class="between-word' + (i === 1 ? ' between-word-main' : '') + '"><span class="muted-label">' + label + '</span><strong>' +
      (item ? item.word.toUpperCase() : "—") + '</strong><span class="between-word-meta">' +
      (item ? (item.preferred ? "Solution list" : "Valid word") : "") + '</span></div>';
  }).join("");
  els.betweenSolutions.innerHTML = result.nearby.map(item => {
    const offset = item.offset === 0 ? "Exact estimate" : (item.offset > 0 ? "+" : "−") + Math.abs(item.offset) + (Math.abs(item.offset) === 1 ? " word" : " words");
    return '<div class="mini-row"><strong>' + item.word.toUpperCase() + '</strong><span>' + offset + '</span></div>';
  }).join("") || '<div class="empty-state">No solution words in this interval.</div>';
}

function bindDictionaryUpload() {
  els.dictionaryUpload.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    useDictionaryText(text, file.name, state.sourcePreferred);
    event.target.value = "";
  });
}

function bindSolver() {
  els.solverGuess.addEventListener("input", () => {
    els.solverGuess.value = els.solverGuess.value.replace(/[^a-zA-Z]/g, "").slice(0, 5).toUpperCase();
    state.draftPattern = [0, 0, 0, 0, 0];
    renderDraftTiles();
  });

  els.solverGuess.addEventListener("keydown", event => {
    if (event.key === "Enter") applySolverFeedback();
  });

  els.applyFeedback.addEventListener("click", applySolverFeedback);
  els.undoGuess.addEventListener("click", undoSolverGuess);
  els.resetSolver.addEventListener("click", resetSolver);
}

async function loadBundledDictionary() {
  try {
    const [valid, preferred] = await Promise.all([fetch("valid-wordle-words.txt"), fetch("words.txt")]);
    if (!valid.ok || !preferred.ok) throw new Error("Missing word list");
    const [validText, preferredText] = await Promise.all([valid.text(), preferred.text()]);
    const preferredWords = new Set(parseDictionary(preferredText));
    state.betweenWords = parseDictionary(validText).sort();
    state.betweenPreferred = preferredWords;
    renderBetween();
    useDictionaryText(validText, "Bundled lists", preferredWords, true);
  } catch (error) {
    if (!state.betweenWords.length) { state.betweenLoadError = true; renderBetween(); }
    setDictionaryStatus("Could not load both word lists", false);
    els.openerResults.textContent = "Add both dictionary files or load a custom valid-word list.";
  }
}

function parseDictionary(text) {
  const unique = new Set();
  for (const rawLine of text.split(/\r?\n/)) {
    const word = rawLine.trim().toLowerCase();
    if (/^[a-z]{5}$/.test(word)) unique.add(word);
  }
  return [...unique];
}

function useDictionaryText(text, label, preferred = new Set(), bundled = false) {
  const words = parseDictionary(text);
  if (!words.length) { setDictionaryStatus("No valid five-letter words", false); return; }
  state.words = words;
  state.validSet = new Set(words);
  state.sourcePreferred = new Set(preferred);
  state.preferred = new Set([...preferred].filter(w => state.validSet.has(w)));
  state.bundled = bundled;
  state.openerResults = {};
  setDictionaryStatus(`${words.length.toLocaleString()} valid · ${state.preferred.size.toLocaleString()} preferred`, true);
  updateRequiredOpeners(); resetSolver();
  analyzeManualWords();
}

function setDictionaryStatus(text, ready) {
  els.dictionaryStatus.textContent = text;
  document.querySelector(".status-dot")?.classList.toggle("ready", ready);
}

function wordMask(word) {
  let mask = 0;
  for (const ch of new Set(word)) {
    mask |= 1 << (ch.charCodeAt(0) - 97);
  }
  return mask;
}

function coverageScore(input) {
  const letters = new Set(input.toLowerCase().replace(/[^a-z]/g, ""));
  let score = 0;
  for (const letter of letters) score += LETTER_FREQUENCY[letter] || 0;
  return score;
}

async function startOpeners() {
  const requestId = ++state.openerRequestId;
  state.openerWorker?.terminate(); state.openerResults={}; renderOpenerRankings();
  const words=[...state.preferred];
  if (!words.length) { els.openerResults.textContent="No solution words available."; return; }
  if (state.bundled && !state.requiredOpeners.length) {
    try {
      const response = await fetch("opener-results.json?v=3");
      if (!response.ok) throw new Error("Missing cache");
      const data = await response.json();
      if (requestId !== state.openerRequestId) return;
      if (data.version!==3 || data.fingerprint !== dictionaryFingerprint(words)) throw new Error("Stale cache");
      state.openerResults = data.results; renderOpenerRankings(); return;
    } catch { if(requestId !== state.openerRequestId) return; }
  }
  if (!window.Worker) { els.openerResults.textContent = "Web Workers required."; return; }
  const worker = state.openerWorker = new Worker("opener-worker.js?v=3");
  worker.onmessage = ({data}) => {
    if(data.requestId!==state.openerRequestId) return;
    if(data.error){state.openerError=data.error;renderOpenerRankings();worker.terminate();return;}
    state.openerResults[data.size]=data.results; renderOpenerRankings();
    if(data.size===6){worker.terminate();if(state.openerWorker===worker)state.openerWorker=null;}
  };
  worker.onerror = () => { if(requestId===state.openerRequestId){state.openerError="Calculation failed.";renderOpenerRankings();} };
  worker.postMessage({requestId,words,required:state.requiredOpeners});
}
function dictionaryFingerprint(words) {
  let hash=2166136261;
  for(const w of words) for(const c of w+"\n") hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
  return hash;
}
function renderOpenerRankings() {
  const n=Number(els.openerSize.value);
  els.openerSizeLabel.textContent = `${n} ${n===1?'word':'words'}`;
  els.openerMode.textContent = n-state.requiredOpeners.length<=2 ? "Exact" : "Best found";
  if(state.openerError){els.openerResults.textContent=els.requiredError.textContent?"":state.openerError;return;}
  const results=state.openerResults[n];
  if(!results) { els.openerResults.innerHTML='<div class="empty-state">Calculating combinations…</div>'; return; }
  els.openerResults.innerHTML=results.map((r,i)=>{
    const covered=[...new Set(r.words.join(''))].sort().join('').toUpperCase();
    const missing=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c=>!covered.includes(c)).join('');
    return `<div class="rank-row"><span class="rank-number">${String(i+1).padStart(2,'0')}</span><div class="rank-word">${r.words.join(' + ').toUpperCase()}<small>${covered} · Missing: ${missing||'—'}</small></div><div class="rank-score"><strong>${r.count}/26</strong><span>${r.score.toFixed(2)}% weighted</span></div></div>`;
  }).join('') || '<div class="empty-state">Not enough distinct words.</div>';
}

function analyzeManualWords() {
  const words=splitWords(els.compareWords.value);
  const invalid=words.filter(w=>! /^[a-z]{5}$/.test(w));
  els.compareError.textContent=invalid.length?"Use five-letter words.":"";
  const valid=words.length && !invalid.length;
  const unique=valid?[...new Set(words.join(""))].sort():[];
  const score=valid?coverageScore(words.join("")):0;
  const counts=new Map();
  if(valid) for(const word of words) for(const c of new Set(word)) counts.set(c,(counts.get(c)||0)+1);
  const overlap=[...counts].filter(([,n])=>n>1).map(([c])=>c).sort();
  els.manualScore.textContent=valid?score.toFixed(2):"—";
  els.manualScoreBar.style.width=`${Math.min(score,100)}%`;
  els.manualUniqueCount.textContent=valid?`${unique.length}/26`:"—";
  els.manualOverlap.textContent=valid?(overlap.join("").toUpperCase()||"None"):"—";
  els.manualLetters.classList.toggle("empty",!valid);
  els.manualLetters.innerHTML=unique.map(c=>`<span class="letter-chip">${c.toUpperCase()}</span>`).join("");
  els.manualMissing.textContent=valid?([..."abcdefghijklmnopqrstuvwxyz"].filter(c=>!counts.has(c)).join(" ").toUpperCase()||"None"):"—";
}

function renderDraftTiles() {
  const letters = els.solverGuess?.value.padEnd(5, " ") || "     ";
  if (!els.draftTiles) return;

  els.draftTiles.innerHTML = [...letters].map((letter, index) => {
    const status = statusClass(state.draftPattern[index]);
    return `<button class="wordle-tile ${status}" data-index="${index}" type="button" aria-label="Change feedback for ${letter || `position ${index + 1}`}">${letter}</button>`;
  }).join("");

  els.draftTiles.querySelectorAll(".wordle-tile").forEach(tile => {
    tile.addEventListener("click", () => {
      const index = Number(tile.dataset.index);
      state.draftPattern[index] = (state.draftPattern[index] + 1) % 3;
      renderDraftTiles();
    });
  });
}

function statusClass(status) {
  return status === 2 ? "correct" : status === 1 ? "present" : "absent";
}

function patternKey(pattern) {
  let key = 0;
  let multiplier = 1;
  for (const value of pattern) {
    key += value * multiplier;
    multiplier *= 3;
  }
  return key;
}

function feedbackKey(guess, answer) {
  const result = [0, 0, 0, 0, 0];
  const counts = Object.create(null);

  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) {
      result[i] = 2;
    } else {
      counts[answer[i]] = (counts[answer[i]] || 0) + 1;
    }
  }

  for (let i = 0; i < 5; i++) {
    if (result[i] !== 0) continue;
    const letter = guess[i];
    if ((counts[letter] || 0) > 0) {
      result[i] = 1;
      counts[letter]--;
    }
  }

  return patternKey(result);
}

function applySolverFeedback() {
  els.solverError.textContent = "";

  if (!state.words.length) {
    els.solverError.textContent = "Load a dictionary first.";
    return;
  }

  if (state.history.length >= 6) {
    els.solverError.textContent = "The board already has six guesses.";
    return;
  }

  const guess = els.solverGuess.value.trim().toLowerCase();
  if (!/^[a-z]{5}$/.test(guess)) {
    els.solverError.textContent = "Enter exactly five letters.";
    return;
  }

  if (!state.validSet.has(guess)) { els.solverError.textContent = "Not in the valid Wordle word list."; return; }
  if (state.history.some(row => row.key === 242)) { els.solverError.textContent = "Already solved. Undo or reset to continue."; return; }

  const historyEntry = {
    guess,
    pattern: [...state.draftPattern],
    key: patternKey(state.draftPattern)
  };

  state.history.push(historyEntry);
  filterCandidatesFromHistory();
  renderSolverHistory();

  els.solverGuess.value = "";
  state.draftPattern = [0, 0, 0, 0, 0];
  renderDraftTiles();

  refreshSolver();
}

function filterCandidatesFromHistory() {
  state.candidates = state.words.filter(answer =>
    state.history.every(row => feedbackKey(row.guess, answer) === row.key)
  );
  els.candidateCount.textContent = state.candidates.length.toLocaleString();
}

function renderSolverHistory() {
  els.historyRows.innerHTML = state.history.map(row => `
    <div class="wordle-row">
      ${[...row.guess].map((letter, index) =>
        `<span class="wordle-tile ${statusClass(row.pattern[index])}">${letter.toUpperCase()}</span>`
      ).join("")}
    </div>
  `).join("");

  els.guessCounter.textContent = `${state.history.length} / 6`;
  els.undoGuess.disabled = state.history.length === 0;
  els.resetSolver.disabled = state.history.length === 0;
}

function undoSolverGuess() {
  if (!state.history.length) return;
  state.history.pop(); els.solverError.textContent="";
  filterCandidatesFromHistory(); renderSolverHistory(); refreshSolver();
}
function resetSolver() {
  state.history=[]; state.candidates=[...state.words];
  els.solverGuess.value=""; state.draftPattern=[0,0,0,0,0]; els.solverError.textContent="";
  renderDraftTiles(); renderSolverHistory(); refreshSolver();
}
function fillGuess(word) {
  if(state.history.length>=6 || state.history.some(r=>r.key===242)) return;
  if(!state.validSet.has(word.toLowerCase())) return;
  els.solverGuess.value=word.toUpperCase(); state.draftPattern=[0,0,0,0,0]; renderDraftTiles();
}
function selectSuggestion(e) {const button=e.target.closest('[data-guess]');if(button)fillGuess(button.dataset.guess);}
function renderPossibleAnswers() {
  const preferred=state.candidates.filter(w=>state.preferred.has(w));
  const other=state.candidates.filter(w=>!state.preferred.has(w));
  const order=(a,b)=>coverageScore(b)-coverageScore(a)||a.localeCompare(b);
  preferred.sort(order); other.sort(order);
  els.preferredCount.textContent=`${preferred.length.toLocaleString()} preferred / ${state.candidates.length.toLocaleString()} total`;
  els.possibleAnswers.innerHTML=[...preferred,...other].slice(0,5).map(w=>`<button type="button" class="mini-row suggestion-button" data-guess="${w}"><strong>${w.toUpperCase()}</strong><span>${state.preferred.has(w)?'Preferred':'Other'}</span></button>`).join('')||'<div class="empty-state">No matching answers.</div>';
}
function cancelSolver() { state.solverRequestId++; state.solverWorker?.terminate(); state.solverWorker=null; }
function refreshSolver() {
  cancelSolver(); hideRecommendationLoading(); renderPossibleAnswers();
  const n=state.candidates.length, turns=6-state.history.length;
  els.candidateCount.textContent=n.toLocaleString();
  els.bestSuggestion.disabled=true; els.bestSuggestion.textContent="—"; els.solverSuggestions.innerHTML="";
  els.applyFeedback.disabled=turns===0||state.history.some(r=>r.key===242);
  if(!n){els.solverMode.textContent="Check feedback";els.suggestionExplanation.textContent="No matching words.";els.forceStatus.textContent="Unknown · invalid feedback";return;}
  if(state.history.some(r=>r.key===242)){els.bestSuggestion.textContent=state.candidates[0].toUpperCase();els.solverMode.textContent="Solved";els.suggestionExplanation.textContent="";els.forceStatus.textContent="Solved";return;}
  if(!turns){els.solverMode.textContent="No turns left";els.suggestionExplanation.textContent="Six guesses used.";els.forceStatus.textContent="No · no guesses left";return;}
  if(n===1){els.bestSuggestion.textContent=state.candidates[0].toUpperCase();els.bestSuggestion.disabled=false;els.solverMode.textContent="One candidate";els.suggestionExplanation.textContent="";els.forceStatus.textContent="Yes · guaranteed in 1 guess";return;}
  requestSolverSuggestions(turns);
}
async function requestSolverSuggestions(turns) {
  const requestId=state.solverRequestId; showRecommendationLoading();
  els.forceStatus.textContent=state.candidates.length<=turns?"Yes · sequential guesses":"Checking…";
  if(state.bundled && state.history.length===0) {
    try {const response=await fetch("initial-solver.json");if(!response.ok)throw new Error();const data=await response.json();if(requestId!==state.solverRequestId)return;if(data.fingerprint!==dictionaryFingerprint(state.words))throw new Error();showSolverSuggestions(data.suggestions,data.force);return;}catch{if(requestId!==state.solverRequestId)return;}
  }
  if(!window.Worker){hideRecommendationLoading();els.suggestionExplanation.textContent="Web Worker support required.";els.forceStatus.textContent="Unknown";return;}
  const worker=state.solverWorker=new Worker("solver-worker.js");
  worker.onmessage=({data})=>{if(data.requestId!==state.solverRequestId)return;showSolverSuggestions(data.suggestions,data.force);worker.terminate();if(state.solverWorker===worker)state.solverWorker=null;};
  worker.onerror=()=>{if(requestId!==state.solverRequestId)return;hideRecommendationLoading();els.suggestionExplanation.textContent="Calculation failed.";els.forceStatus.textContent="Unknown";};
  worker.postMessage({requestId,candidates:state.candidates,allWords:state.words,turns});
}
function showRecommendationLoading() {els.recommendationLoading.classList.remove("hidden");els.recommendationContent.classList.add("hidden");els.solverMode.textContent="Calculating";}
function hideRecommendationLoading() {els.recommendationLoading.classList.add("hidden");els.recommendationContent.classList.remove("hidden");}
function showSolverSuggestions(suggestions,force) {
  hideRecommendationLoading();
  if(!suggestions?.length){els.suggestionExplanation.textContent="No suggestion available.";return;}
  const best=suggestions[0], turns=6-state.history.length;
  els.bestSuggestion.textContent=best.word.toUpperCase();els.bestSuggestion.disabled=false;
  els.solverMode.textContent=force.status==='yes'?'Proven strategy':turns===1?'Final guess':turns===2?'Worst-case split':'Full entropy';
  els.suggestionExplanation.textContent=`${best.entropy.toFixed(3)} bits · max ${best.worst} remaining · ${best.isCandidate?'Answer':'Probe'}`;
  els.forceStatus.textContent=force.status==='yes'?`Yes · ≤${turns} guesses`:force.status==='no'?`No · ${turns} left`:'Unknown · not proven';
  els.solverSuggestions.innerHTML=suggestions.slice(1,6).map(item=>`<button type="button" class="mini-row suggestion-button" data-guess="${item.word}"><strong>${item.word.toUpperCase()}</strong><span>${item.entropy.toFixed(3)} bits · ${item.isCandidate?'possible':'probe'}</span></button>`).join('');
}

function renderFrequencyGrid() {
  const max = Math.max(...Object.values(LETTER_FREQUENCY));
  els.frequencyGrid.innerHTML = Object.entries(LETTER_FREQUENCY).map(([letter, value]) => `
    <div class="frequency-item">
      <span class="frequency-letter">${letter.toUpperCase()}</span>
      <span class="frequency-track"><i style="width:${(value / max) * 100}%"></i></span>
      <span class="frequency-value">${value.toFixed(value < 1 ? 2 : 1)}%</span>
    </div>
  `).join("");
}
