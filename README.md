<h1 align="center">Sudoku Coach</h1>

<p align="center">Sudoku that teaches you to solve it.</p>

<p align="center"><a href="https://learnsudoku.giovaniohira.com"><img src="docs/hint.jpg" width="100%" alt="A sudoku board with one square in yellow and the strategy that solves it explained on the right"></a></p>

Play it at **[learnsudoku.giovaniohira.com](https://learnsudoku.giovaniohira.com)**.

Most sudoku apps give you the answer when you get stuck. This one solves the board the way a person does, so every hint comes with the strategy behind it.

## Features

- **Square hint:** lights up the 3×3 box that holds the next number
- **Precise hint:** shows the exact square and explains the strategy, step by step
- **17 strategy guides**, from the last empty square to X-wing and alternating chains, each with a position to practise from
- **Six levels**, from easy to extreme, graded by the strategies a puzzle needs
- **One-hand typing:** QWE, ASD and ZXC are 1 to 9, and Shift or Ctrl adds a note

## Run it

There is no build step and nothing to install. Serve the folder and open it:

```bash
python -m http.server 8765
```

## Structure

| File | What it does |
| --- | --- |
| `engine.js` | Solver, grader and the explanation of each step |
| `puzzles.js` | 360 puzzles and one worked example per strategy, generated |
| `app.js`, `style.css` | The interface |
| `tools/generate.js` | Writes `puzzles.js` |
| `tools/test.js` | Follows every hint to the end of every puzzle and checks that no step removes a right answer |
| `tools/video/` | Renders the release video from the real app, one frame at a time |

## Deploy

Every push to `main` runs the tests and then ships the site to a VPS. The deploy key can only run [`deploy/deploy-learnsudoku`](deploy/deploy-learnsudoku), which unpacks the files into a new release and keeps the last five.
