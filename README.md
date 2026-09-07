# Wordle Lab

A static, browser-only Wordle analysis site with four tabs:

- **Best Openers** — top 10 one-word and two-word combinations by English dictionary letter-frequency coverage
- **Word Check** — manually compare one or two five-letter words
- **Solver** — apply Wordle feedback and get entropy-based next-guess recommendations
- **Method** — explains the scoring logic and frequency values

## Dictionary

The site loads `words.txt` from the project root.

Only lines matching exactly five ASCII letters are used:

```text
raise
clout
stare
```

Capitalization does not matter. Duplicates are removed automatically.

You can also use **Load custom list** in the website. That file is processed locally in the browser and is not uploaded anywhere.

## Run locally

Because the app loads `words.txt` with `fetch()`, use a local web server instead of double-clicking `index.html`.

### Option A: Python

```bash
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

### Option B: VS Code

Install the "Live Server" extension, right-click `index.html`, and choose **Open with Live Server**.

## GitHub

Create an empty GitHub repository, then run:

```bash
git init
git add .
git commit -m "Initial Wordle Lab website"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/wordle-lab.git
git push -u origin main
```

## Deploy

### GitHub Pages

In the GitHub repository:

1. Open **Settings**
2. Open **Pages**
3. Under **Build and deployment**, choose **Deploy from a branch**
4. Select `main` and `/ (root)`
5. Save

### Vercel

1. Open Vercel
2. Choose **Add New → Project**
3. Import the GitHub repository
4. Framework preset can remain **Other**
5. No build command is required
6. Deploy

## Solver details

The solver uses exact Wordle duplicate-letter feedback:

1. Green matches are assigned first.
2. Remaining answer letters are counted.
3. Yellow matches consume those remaining counts.
4. Candidates producing a different feedback pattern are removed.

For smaller candidate sets, all dictionary guesses are evaluated with full entropy. For larger sets, the solver first creates a high-quality shortlist using the remaining candidates' positional and letter-presence frequencies, then evaluates entropy on that shortlist. This keeps the website responsive with large dictionaries.
