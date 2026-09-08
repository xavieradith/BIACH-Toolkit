# Radiotherapy Physics Calculators

A small static site of client-side dosimetry/QA calculators. No backend, no
data storage, no network calls at runtime beyond loading page fonts.

```
/
├── index.html                      landing page, links to each calculator
├── assets/
│   └── style.css                   shared design system (tokens, layout, components)
├── point-dose-qa/                  Point Dose QA Calculator
│   ├── index.html
│   ├── script.js
│   └── calculations.test.js
├── tdf-gap-correction/             TDF Gap Correction Calculator
│   ├── index.html
│   ├── script.js
│   └── calculations.test.js
└── output-factor/                  Ion Chamber Output Factor Calculator
    ├── index.html
    ├── script.js
    └── calculations.test.js
```

Each calculator is fully self-contained (its own `script.js`) and only
shares `assets/style.css` for a consistent look.

## Calculators

### Point Dose QA Calculator (`/point-dose-qa/`)

Compares a measured point dose against treatment-planning-system (TPS)
reference doses, with temperature/pressure correction.

```
kTP          = (273.15 + T) / (273.15 + T0) * (P0 / P)
measuredDose = M * Ndw * kQ,Q0 * kTP
percentDiff  = (measuredDose - closestTpsDose) / closestTpsDose * 100
```

Unchanged from the original version of this tool.

### TDF Gap Correction Calculator (`/tdf-gap-correction/`)

Built from `gap.py`. Estimates additional fractions needed to compensate
for an unplanned treatment gap, using the Orton–Ellis TDF model:

```
tdfPerFraction = d^doseExponent * X^-xExponent * 1e-3
gapFactor      = (T / (T + G))^gapExponent
totalTdf       = n * tdfPerFraction
treatedTdf     = at * tdfPerFraction
effectiveTdf   = treatedTdf * gapFactor
remainingTdf   = (effectiveTdf - totalTdf) / tdfPerFraction
extraFractions = 0                              if remainingTdf >= 0
               = round_half_up(|remainingTdf|)   otherwise
requiredTotal  = at + extraFractions
```

**Two changes from `gap.py`, both intentional (see comments in `script.js`):**

1. **Deficit-only compensation.** `gap.py` computed `abs(remaining_tdf)` and
   added that to the fraction count unconditionally — even when the
   delivered dose already met or exceeded the prescribed total (i.e. no
   gap penalty was actually owed). This version only adds fractions when
   `remainingTdf < 0` (an actual deficit).
2. **Round-half-up instead of Python's `round()`.** `gap.py`'s tie-break
   attempt (`if p+.5==r`) compared a rounded value against an unrounded
   one and effectively never fired as intended. Python's built-in
   `round()` also uses round-half-to-even (banker's rounding), so
   `round(2.5)` is `2`, not `3`. This version uses a plain round-half-up,
   which is the more common clinical convention for "round up at the
   half-fraction mark."

**One unresolved judgement call, left as an editable "Advanced parameter"
rather than silently picked for you:** `gap.py` uses the same exponent
(0.169) for both the TDF fractions/week term (where 0.169 is the standard
Ellis constant) *and* the gap decay factor `(T/(T+G))^x`. Published
descriptions of the decay/gap correction (Orton) more commonly use 0.11
for that second exponent. This calculator defaults to 0.169 to match the
script it replaces, but exposes both exponents separately so you can set
the gap exponent to 0.11 (or whatever your department's protocol
specifies) without touching the TDF formula's own exponent.

This is one model among several used to compensate for treatment gaps
(others include BED/EQD2-based approaches). Treat its output as a
starting point for discussion with the treating radiation oncologist and
physicist — not a replanning directive on its own.

### Ion Chamber Output Factor Calculator (`/output-factor/`)

Built from `output_code.py`. Derives absorbed dose to water and an output
factor from three sets of paired-voltage ionization chamber readings:

```
mread = (avg(+300V) + avg(+150V) + avg(-300V)) / 3
t     = avg(+300V) / avg(+150V)
ks    = 2.337 - 3.636*t + 2.299*t^2          (two-voltage recombination fit)
kpol  = (avg(+300V) + avg(-300V)) / (2 * avg(+300V))
kTP   = (P0 * (273.2 + T)) / (P * (273.2 + T0))
mq    = mread * kTP * kpol * ks
dw    = mq * kQ * Ndw
f     = dw / (pdd / 100)
```

**Notable interpretations/fixes made when porting `output_code.py`, all
documented inline in `script.js`:**

- `mread = (mread, 4)` in the original script builds a Python tuple, not a
  rounded value — using it downstream (`mq = mread * ktp * ...`) would
  raise a `TypeError` in Python. This is corrected to a plain number.
- The recombination coefficients (`2.337`, `-3.636`, `2.299`) are used as
  written. These are protocol/chamber-specific (see TRS-398 or the TG-51
  addendum's two-voltage tables) — confirm they match your chamber and
  voltage ratio.
- **Reading magnitudes, not signed values.** The `kpol` formula only gives
  a sensible answer (~1, for well-behaved chambers) if all three
  averages are positive magnitudes. This calculator takes `Math.abs()` of
  each average defensively, so entering the −300V set with a minus sign
  doesn't silently produce a near-zero, meaningless `kpol`.
- **Reading units.** `output_code.py` used the raw readings directly as
  coulombs with no scaling. Readings in the tens (typical of a digitizer
  display) are far more commonly nanocoulombs — this calculator defaults
  an editable "reading multiplier" to `1e-9` (nC → C). Set it to `1` if
  your readings are already in coulombs.
- **PDD convention.** `output_code.py` did `f = dw / pdd` with no `/100`
  step, which only gives a normal-sized output factor if PDD was entered
  as a fraction (e.g. `0.953`). This calculator asks for PDD as a
  percentage (e.g. `95.3`) and divides by 100 internally — the more
  common way PDD is recorded on a chart. Change the formula in
  `computeOutputFactor()` if your workflow expects the raw-fraction
  convention instead.

## Validation

Each calculator ships a plain-Node regression test for its calculation
core — run before deploying any change to a formula:

```
node point-dose-qa/calculations.test.js
node tdf-gap-correction/calculations.test.js
node output-factor/calculations.test.js
```

These are regression checks on the arithmetic, not a substitute for
independent verification by a qualified medical physicist against your
institution's protocol.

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
