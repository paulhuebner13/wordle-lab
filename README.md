# Wordle Lab

Static browser-only Wordle analysis with four tabs: Best Openers, Word Check, Solver and Method.

## Dictionaries

- `valid-wordle-words.txt`: all 14,855 accepted guesses and potential answers. All candidates have equal weight in the solver.
- `words.txt`: 2,350 preferred answers. Only the separate five possible-solutions suggestions prioritize these words; the solver does not exclude or downweight other valid words. Within each preferred group, suggestions are ordered by letter-frequency coverage (not calibrated answer probability).
- Custom valid lists are parsed locally; the preferred list is intersected with the custom list.

## Solver

Exact Wordle feedback (green first, then yellow, consuming each answer letter once). Every valid word is tested for entropy against all surviving candidates, including the first turn. With two attempts left, minimizing the worst non-winning feedback bucket takes precedence; with one attempt left, only possible answers are considered.

A proven forced win takes precedence over entropy. The guarantee indicator distinguishes yes, no and unknown. Sequential guesses and feedback partitions give constructive proofs; bounded exhaustive recursion is used for candidate sets of up to 85 words, with a time budget. No is shown only when impossibility is established. Unknown means the proof search is inconclusive, not that a win is impossible. The indicator is recalculated at each turn, so following an unproven alternative does not preserve a guarantee. Normal mode (not hard mode).

## Openers

Select 1–6 words using the slider. Optimize distinct letters first, then the original weighted letter frequencies. The score is a sum of the supplied approximate frequency weights, not a probability. Single and pair rankings are exact; larger combinations use a beam search. Bundled precomputed results include five-word combinations with 25 distinct letters and six-word combinations with all 26 letters (both maximum possible letter counts). Custom lists are searched in a Web Worker; larger custom combinations may be suboptimal. Word Check remains available for manual one- or two-word comparison.

The bundled `initial-solver.json` and `opener-results.json` provide instant initial results. A dictionary fingerprint guards against stale caches, and the browser recalculates if the valid list changes.

## Run locally

From the repository root:

```bash
python -m http.server 8000
```

Open http://localhost:8000. Deploy the static files to GitHub Pages from `main` / root. No dependencies or build step are needed.
