# Wordle Lab

Static browser-only Wordle analysis with four tabs: Best Openers, Word Check, Solver and Method.

## Dictionaries

- `valid-wordle-words.txt`: all 14,855 accepted guesses and potential answers. All candidates have equal weight in the solver.
- `words.txt`: 2,350 preferred answers. The opener search is restricted to this list, and the separate five possible-solutions suggestions prioritize these words; the solver does not exclude or downweight other valid words. Within each preferred group, suggestions are ordered by letter-frequency coverage (not calibrated answer probability).
- Custom valid lists are parsed locally; the preferred list is intersected with the custom list.

## Solver

Exact Wordle feedback (green first, then yellow, consuming each answer letter once). Every valid word is tested for entropy against all surviving candidates, including the first turn. With two attempts left, minimizing the worst non-winning feedback bucket takes precedence; with one attempt left, only possible answers are considered.

A proven forced win takes precedence over entropy. The guarantee indicator distinguishes yes, no and unknown. Sequential guesses and feedback partitions give constructive proofs; bounded exhaustive recursion is used for candidate sets of up to 85 words, with a time budget. No is shown only when impossibility is established. Unknown means the proof search is inconclusive, not that a win is impossible. The indicator is recalculated at each turn, so following an unproven alternative does not preserve a guarantee. Normal mode (not hard mode).

## Openers

Select 1–6 words using the slider. Enter optional required words separated by spaces or commas. Every result includes them, and all words must be from the solution list (`words.txt`, intersected with the valid list). The slider cannot select fewer words than required. The search ranks distinct letters first and original weighted letter frequencies second. The score is a sum of approximate frequency weights, not a probability. Up to two free words are ranked exhaustively; larger combinations use a diversified beam search. The bundled results cover all 26 letters with six solution words. Word Check accepts any number of five-letter words separated by whitespace, commas or semicolons and updates automatically. Overlap counts letters occurring in at least two entered words.

The bundled `initial-solver.json` and `opener-results.json` provide instant initial results. Dictionary fingerprints guard against stale caches; required-word combinations are calculated in a Web Worker.

## Run locally

From the repository root:

```bash
python -m http.server 8000
```

Open http://localhost:8000. Deploy the static files to GitHub Pages from `main` / root. No dependencies or build step are needed.
