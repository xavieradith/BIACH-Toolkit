# Point Dose QA Calculator

Static, client-side-only calculator for comparing a measured point dose
against treatment-planning-system (TPS) reference doses, with temperature/
pressure correction. No backend, no data storage, no network calls at
runtime beyond loading the page fonts.

## Files

- `index.html` — page structure and form
- `style.css` — styling
- `script.js` — calculation logic and form handling
- `calculations.test.js` — plain-Node regression tests for the calculation core

## Formulas used

```
kTP = (273.15 + T) / (273.15 + T0) * (P0 / P)
measuredDose = M * Ndw * kQ,Q0 * kTP
percentDiff = (measuredDose - closestTpsDose) / closestTpsDose * 100
```

`T0` and `P0` are the reference temperature/pressure your chamber was
calibrated at — confirm these against your calibration certificate and the
protocol you follow (TG-51, TRS-398, or local equivalent) before trusting
the defaults shown in the form. The action tolerance (default ±3%) is also
a placeholder — set it to your institution's actual QA action level.

## Validation

Run `node calculations.test.js` before deploying any change to the
calculation logic. It checks:

- kTP = 1 at reference conditions
- kTP against a hand-computed case
- the closest-match selection logic
- percent-difference math specifically (this is where the original script
  had an operator-precedence bug — the test guards against reintroducing it)

This is a regression check on the arithmetic, not a substitute for
independent verification by a qualified medical physicist against your
institution's QA protocol.

## Running locally

No build step. Either open `index.html` directly in a browser, or serve
the folder locally, e.g.:

```
python3 -m http.server 8000
```

then visit `http://localhost:8000`.

## Deploying to GitHub Pages

1. Push this folder to a GitHub repository (files at the repo root, or in
   a `/docs` folder — either works).
2. In the repo, go to **Settings → Pages**.
3. Under **Source**, select the branch and folder containing these files.
4. Save. The site will be live at `https://<username>.github.io/<repo>/`
   within a few minutes.

No CI/CD configuration is required since there's no build step.
