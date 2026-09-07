const LETTER_FREQUENCY = {
  a: 7.80, b: 2.00, c: 4.00, d: 3.80, e: 11.00, f: 1.40, g: 3.00,
  h: 2.30, i: 8.60, j: 0.25, k: 0.97, l: 5.30, m: 2.70, n: 7.20,
  o: 6.10, p: 2.80, q: 0.19, r: 7.30, s: 8.70, t: 6.70, u: 3.30,
  v: 1.00, w: 0.91, x: 0.27, y: 1.60, z: 0.44
};

const state = {
  words: [],
  wordObjects: [],
  topSingles: [],
  topPairs: [],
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
  bindSolver();
  bindDictionaryUpload();
  renderFrequencyGrid();
  renderDraftTiles();
  initializeWorker();
  loadBundledDictionary();
});

function cacheElements() {
  [
    "dictionaryStatus", "dictionaryUpload", "heroWordCount", "singleResults", "pairResults",
    "wordOne", "wordTwo", "analyzeButton", "compareError", "manualScore", "manualScoreBar",
    "manualUniqueCount", "manualOverlap", "manualLetters", "solverGuess", "draftTiles",
    "applyFeedback", "solverError", "historyRows", "guessCounter", "undoGuess", "resetSolver",
    "bestSuggestion", "suggestionExplanation", "candidateCount", "solverSuggestions",
    "solverMode", "recommendationLoading", "recommendationContent", "frequencyGrid"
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

function bindCompare() {
  [els.wordOne, els.wordTwo].forEach(input => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/[^a-zA-Z]/g, "").slice(0, 5).toUpperCase();
    });
    input.addEventListener("keydown", event => {
      if (event.key === "Enter") analyzeManualWords();
    });
  });
  els.analyzeButton.addEventListener("click", analyzeManualWords);
}

function bindDictionaryUpload() {
  els.dictionaryUpload.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    useDictionaryText(text, file.name);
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

function initializeWorker() {
  if (!window.Worker) return;
  try {
    state.solverWorker = new Worker("solver-worker.js");
    state.solverWorker.addEventListener("message", event => {
      const { requestId, suggestions, mode } = event.data;
      if (requestId !== state.solverRequestId) return;
      showSolverSuggestions(suggestions, mode);
    });
    state.solverWorker.addEventListener("error", () => {
      hideRecommendationLoading();
      els.suggestionExplanation.textContent = "The entropy worker could not start. Try reloading the page.";
    });
  } catch {
    state.solverWorker = null;
  }
}

async function loadBundledDictionary() {
  try {
    const response = await fetch("words.txt", { cache: "no-store" });
    if (!response.ok) throw new Error("Dictionary file not found");
    const text = await response.text();
    useDictionaryText(text, "words.txt");
  } catch (error) {
    setDictionaryStatus("No dictionary loaded", false);
    els.heroWordCount.textContent = "0";
    els.singleResults.innerHTML = '<div class="empty-state">Add a words.txt file next to index.html or load a custom list above.</div>';
    els.pairResults.innerHTML = '<div class="empty-state">Two-word rankings need a dictionary.</div>';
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

function useDictionaryText(text, label) {
  const words = parseDictionary(text);
  state.words = words;
  state.wordObjects = words.map(word => ({
    word,
    mask: wordMask(word),
    score: coverageScore(word)
  }));

  state.wordObjects.sort((a, b) =>
    b.score - a.score || a.word.localeCompare(b.word)
  );

  state.topSingles = state.wordObjects.slice(0, 10);
  state.topPairs = findTopPairs(state.wordObjects, 10);
  state.history = [];
  state.candidates = [...state.words];

  setDictionaryStatus(`${label}: ${words.length.toLocaleString()} valid words`, true);
  els.heroWordCount.textContent = words.length.toLocaleString();
  renderOpenerRankings();
  resetSolver(false);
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

function findTopPairs(words, limit) {
  const top = [];

  const add = (a, b) => {
    const score = a.score + b.score;
    top.push({ first: a.word, second: b.word, score });
    top.sort((x, y) =>
      y.score - x.score ||
      `${x.first}${x.second}`.localeCompare(`${y.first}${y.second}`)
    );
    if (top.length > limit) top.pop();
  };

  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i];

    if (top.length === limit && a.score + words[i + 1].score < top[top.length - 1].score) {
      break;
    }

    for (let j = i + 1; j < words.length; j++) {
      const b = words[j];
      const possibleScore = a.score + b.score;

      if (top.length === limit && possibleScore < top[top.length - 1].score) break;
      if ((a.mask & b.mask) !== 0) continue;
      add(a, b);
    }
  }

  return top;
}

function renderOpenerRankings() {
  if (!state.topSingles.length) {
    els.singleResults.innerHTML = '<div class="empty-state">No valid five-letter words were found.</div>';
    els.pairResults.innerHTML = '<div class="empty-state">No valid combinations were found.</div>';
    return;
  }

  els.singleResults.classList.remove("loading-list");
  els.pairResults.classList.remove("loading-list");

  els.singleResults.innerHTML = state.topSingles.map((item, index) =>
    rankRow(index + 1, item.word.toUpperCase(), item.score, [...new Set(item.word)].sort().join("").toUpperCase())
  ).join("");

  els.pairResults.innerHTML = state.topPairs.map((item, index) => {
    const letters = [...new Set(item.first + item.second)].sort().join("").toUpperCase();
    return rankRow(index + 1, `${item.first.toUpperCase()} + ${item.second.toUpperCase()}`, item.score, letters);
  }).join("") || '<div class="empty-state">No two words with ten unique, non-overlapping letters were found.</div>';

  refreshInitialSolverSuggestion();
}

function rankRow(rank, wordText, score, letters) {
  return `
    <div class="rank-row">
      <span class="rank-number">${String(rank).padStart(2, "0")}</span>
      <div class="rank-word">${wordText}<small>${letters}</small></div>
      <div class="rank-score"><strong>${score.toFixed(2)}%</strong><span>coverage</span></div>
    </div>
  `;
}

function analyzeManualWords() {
  els.compareError.textContent = "";

  const first = els.wordOne.value.trim().toLowerCase();
  const second = els.wordTwo.value.trim().toLowerCase();

  if (!/^[a-z]{5}$/.test(first)) {
    els.compareError.textContent = "Word 1 must contain exactly five letters.";
    return;
  }

  if (second && !/^[a-z]{5}$/.test(second)) {
    els.compareError.textContent = "Word 2 must contain exactly five letters.";
    return;
  }

  const words = second ? [first, second] : [first];
  const combined = words.join("");
  const unique = [...new Set(combined)].sort();
  const score = coverageScore(combined);
  const overlap = second
    ? [...new Set(first)].filter(letter => new Set(second).has(letter)).sort()
    : [];

  els.manualScore.textContent = score.toFixed(2);
  els.manualScoreBar.style.width = `${Math.min(score, 100)}%`;
  els.manualUniqueCount.textContent = unique.length;
  els.manualOverlap.textContent = second ? (overlap.length ? overlap.join("").toUpperCase() : "None") : "—";
  els.manualLetters.classList.remove("empty");
  els.manualLetters.innerHTML = unique.map(letter =>
    `<span class="letter-chip">${letter.toUpperCase()}</span>`
  ).join("");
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

  if (state.candidates.length === 0) {
    showNoCandidates();
  } else if (state.candidates.length === 1) {
    showSolvedCandidate(state.candidates[0]);
  } else {
    requestSolverSuggestions();
  }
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
  state.history.pop();
  filterCandidatesFromHistory();
  renderSolverHistory();

  if (state.history.length === 0) {
    refreshInitialSolverSuggestion();
  } else if (state.candidates.length === 1) {
    showSolvedCandidate(state.candidates[0]);
  } else {
    requestSolverSuggestions();
  }
}

function resetSolver(refresh = true) {
  state.history = [];
  state.candidates = [...state.words];
  state.solverRequestId++;
  els.solverGuess.value = "";
  state.draftPattern = [0, 0, 0, 0, 0];
  els.solverError.textContent = "";
  renderDraftTiles();
  renderSolverHistory();
  els.candidateCount.textContent = state.candidates.length ? state.candidates.length.toLocaleString() : "—";

  if (refresh) refreshInitialSolverSuggestion();
  else refreshInitialSolverSuggestion();
}

function refreshInitialSolverSuggestion() {
  hideRecommendationLoading();

  if (!state.topSingles.length) {
    els.bestSuggestion.textContent = "—";
    els.suggestionExplanation.textContent = "Load a dictionary to generate a suggestion.";
    els.solverSuggestions.innerHTML = '<div class="empty-state">Suggestions appear here after the dictionary loads.</div>';
    els.solverMode.textContent = "Frequency opener";
    return;
  }

  const best = state.topSingles[0];
  els.bestSuggestion.textContent = best.word.toUpperCase();
  els.suggestionExplanation.textContent =
    `${best.score.toFixed(2)}% dictionary-frequency coverage across ${new Set(best.word).size} unique letters. Apply Wordle feedback to switch to entropy-based suggestions.`;
  els.solverMode.textContent = "Frequency opener";
  els.candidateCount.textContent = state.words.length.toLocaleString();

  els.solverSuggestions.innerHTML = state.topSingles.slice(1, 6).map(item => `
    <div class="mini-row">
      <strong>${item.word.toUpperCase()}</strong>
      <span>${item.score.toFixed(2)}% coverage</span>
    </div>
  `).join("");
}

function requestSolverSuggestions() {
  if (!state.solverWorker) {
    els.suggestionExplanation.textContent = "Entropy suggestions require Web Worker support in your browser.";
    return;
  }

  state.solverRequestId++;
  const requestId = state.solverRequestId;
  showRecommendationLoading();

  state.solverWorker.postMessage({
    requestId,
    candidates: state.candidates,
    allWords: state.words
  });
}

function showRecommendationLoading() {
  els.recommendationLoading.classList.remove("hidden");
  els.recommendationContent.classList.add("hidden");
  els.solverMode.textContent = "Entropy";
}

function hideRecommendationLoading() {
  els.recommendationLoading.classList.add("hidden");
  els.recommendationContent.classList.remove("hidden");
}

function showSolverSuggestions(suggestions, mode) {
  hideRecommendationLoading();

  if (!suggestions?.length) {
    els.bestSuggestion.textContent = "—";
    els.suggestionExplanation.textContent = "No suggestion could be calculated.";
    return;
  }

  const best = suggestions[0];
  els.bestSuggestion.textContent = best.word.toUpperCase();
  els.solverMode.textContent = mode === "full" ? "Full entropy" : "Smart entropy";
  els.suggestionExplanation.textContent =
    `${best.entropy.toFixed(3)} bits of expected information. ${best.isCandidate ? "It can also be the answer." : "It is used as an information probe."}`;

  els.solverSuggestions.innerHTML = suggestions.slice(1, 6).map(item => `
    <div class="mini-row">
      <strong>${item.word.toUpperCase()}</strong>
      <span>${item.entropy.toFixed(3)} bits${item.isCandidate ? " · possible" : ""}</span>
    </div>
  `).join("");
}

function showNoCandidates() {
  state.solverRequestId++;
  hideRecommendationLoading();
  els.bestSuggestion.textContent = "NONE";
  els.solverMode.textContent = "Check feedback";
  els.suggestionExplanation.textContent =
    "No dictionary word matches all feedback rows. Check the tile colors, especially repeated letters.";
  els.solverSuggestions.innerHTML = '<div class="empty-state">Undo the last row or reset the solver.</div>';
  els.candidateCount.textContent = "0";
}

function showSolvedCandidate(word) {
  state.solverRequestId++;
  hideRecommendationLoading();
  els.bestSuggestion.textContent = word.toUpperCase();
  els.solverMode.textContent = "One candidate";
  els.suggestionExplanation.textContent = "Only one dictionary candidate remains.";
  els.solverSuggestions.innerHTML = '<div class="empty-state">The remaining candidate is the direct recommendation.</div>';
  els.candidateCount.textContent = "1";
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
