function patternKeyFromGuess(guess, answer) {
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

  return result[0] + result[1] * 3 + result[2] * 9 + result[3] * 27 + result[4] * 81;
}

function buildHeuristicScores(candidates, allWords) {
  const n = candidates.length;
  const positionCounts = Array.from({ length: 5 }, () => Object.create(null));
  const presenceCounts = Object.create(null);
  const candidateSet = new Set(candidates);

  for (const word of candidates) {
    const seen = new Set();
    for (let i = 0; i < 5; i++) {
      const letter = word[i];
      positionCounts[i][letter] = (positionCounts[i][letter] || 0) + 1;
      if (!seen.has(letter)) {
        presenceCounts[letter] = (presenceCounts[letter] || 0) + 1;
        seen.add(letter);
      }
    }
  }

  const scored = allWords.map(word => {
    let score = 0;
    const seen = new Set();

    for (let i = 0; i < 5; i++) {
      const letter = word[i];
      score += (positionCounts[i][letter] || 0) / n * 0.65;

      if (!seen.has(letter)) {
        score += (presenceCounts[letter] || 0) / n;
        seen.add(letter);
      } else {
        score -= 0.08;
      }
    }

    if (candidateSet.has(word)) score += 0.04;

    return { word, score };
  });

  scored.sort((a, b) => b.score - a.score || a.word.localeCompare(b.word));
  return scored;
}

function chooseGuessPool(candidates, allWords) {
  if (candidates.length <= 260 && allWords.length <= 30000) {
    return { pool: allWords, mode: "full" };
  }

  const heuristic = buildHeuristicScores(candidates, allWords);

  let limit;
  if (candidates.length > 2500) limit = 700;
  else if (candidates.length > 1000) limit = 950;
  else if (candidates.length > 500) limit = 1400;
  else limit = Math.min(5000, allWords.length);

  const pool = heuristic.slice(0, limit).map(item => item.word);

  // Make sure strong candidate answers are represented in the guess pool.
  if (candidates.length <= 1500) {
    const present = new Set(pool);
    for (const candidate of candidates) {
      if (!present.has(candidate) && pool.length < limit + 500) {
        pool.push(candidate);
        present.add(candidate);
      }
    }
  }

  return { pool, mode: "smart" };
}

function entropyForGuess(guess, candidates) {
  const buckets = new Uint32Array(243);

  for (const answer of candidates) {
    buckets[patternKeyFromGuess(guess, answer)]++;
  }

  const total = candidates.length;
  let entropy = 0;
  let expectedRemaining = 0;

  for (const count of buckets) {
    if (!count) continue;
    const p = count / total;
    entropy -= p * Math.log2(p);
    expectedRemaining += count * count / total;
  }

  return { entropy, expectedRemaining };
}

self.addEventListener("message", event => {
  const { requestId, candidates, allWords } = event.data;

  if (!Array.isArray(candidates) || candidates.length === 0) {
    self.postMessage({ requestId, suggestions: [], mode: "full" });
    return;
  }

  const candidateSet = new Set(candidates);
  const { pool, mode } = chooseGuessPool(candidates, allWords);
  const top = [];

  for (const guess of pool) {
    const { entropy, expectedRemaining } = entropyForGuess(guess, candidates);
    const item = {
      word: guess,
      entropy,
      expectedRemaining,
      isCandidate: candidateSet.has(guess)
    };

    top.push(item);
    top.sort((a, b) =>
      b.entropy - a.entropy ||
      a.expectedRemaining - b.expectedRemaining ||
      Number(b.isCandidate) - Number(a.isCandidate) ||
      a.word.localeCompare(b.word)
    );

    if (top.length > 8) top.pop();
  }

  self.postMessage({ requestId, suggestions: top, mode });
});
