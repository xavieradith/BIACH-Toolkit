/**
 * TDF Gap Correction Calculator — calculation core.
 *
 * Based on the Orton–Ellis time-dose-fractionation (TDF) model.
 *
 *   tdfPerFraction = d^doseExponent * X^-xExponent * 1e-3
 *     d in cGy per fraction. doseExponent = 1.538 and xExponent = 0.169
 *     are the standard Ellis TDF constants; X is the average number of
 *     fractions delivered per week (5 fx/week is conventionally X≈1.4).
 *
 *   gapFactor = (T / (T + G))^gapExponent
 *     T = treatment days elapsed before the gap, G = gap length in days.
 *     This calculator defaults gapExponent to 0.169 to match the source
 *     script it was built from. Published decay-factor work (Orton) more
 *     commonly cites an exponent of 0.11 for this specific correction —
 *     the two 0.169/0.11 values are for DIFFERENT parts of the model, and
 *     the source script reuses 0.169 for both. Treat the default here as
 *     "faithful to the script it replaces," not as a verified constant —
 *     confirm which exponent your department's protocol actually uses
 *     before relying on the output, and change it in Advanced parameters
 *     if needed.
 *
 * Fraction-deficit logic (deviates from the original script — see README):
 *   remainingTdf = (effectiveTdf - totalTdf) / tdfPerFraction
 *   extraFractionsNeeded:
 *     - 0 when remainingTdf >= 0 (delivered/effective dose already meets
 *       or exceeds the prescribed total — no compensation needed)
 *     - otherwise the deficit rounded to the nearest whole fraction, with
 *       ties (x.5) rounding up
 *   The original script computed extraFractions from abs(remainingTdf)
 *   unconditionally (even when there was no deficit) and had a rounding
 *   comparison that could not evaluate as intended due to comparing a
 *   rounded and an unrounded value. Both are corrected here.
 */

function gapFactor(T, G, gapExponent) {
  return Math.pow(T / (T + G), gapExponent);
}

function tdfPerFraction(d, X, doseExponent, xExponent) {
  return Math.pow(d, doseExponent) * Math.pow(X, -xExponent) * 1e-3;
}

function totalTDF(n, tdfFrac) {
  return n * tdfFrac;
}

function treatedTDF(at, tdfFrac) {
  return at * tdfFrac;
}

function effectiveTDF(treatedTdf, df) {
  return treatedTdf * df;
}

function remainingTDF(effectiveTdf, totalTdf, tdfFrac) {
  return (effectiveTdf - totalTdf) / tdfFrac;
}

function roundHalfUp(x) {
  return Math.floor(x + 0.5);
}

function extraFractionsNeeded(remainingTdf) {
  if (remainingTdf >= 0) return 0;
  return roundHalfUp(Math.abs(remainingTdf));
}

/* ---------------------------------------------------------
   Form wiring
--------------------------------------------------------- */

const form = document.getElementById('calc-form');
const errorBox = document.getElementById('form-error');
const verdictBox = document.getElementById('verdict');
const verdictBadge = document.getElementById('verdict-badge');
const verdictText = document.getElementById('verdict-text');

function fieldValue(id) {
  const el = document.getElementById(id);
  return el.value.trim() === '' ? NaN : parseFloat(el.value);
}

function fmt(n, digits = 4) {
  if (!isFinite(n)) return '\u2014';
  return n.toFixed(digits);
}

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.hidden = true;
  errorBox.textContent = '';
}

function resetReadout() {
  ['out-df', 'out-tdf-frac', 'out-total-tdf', 'out-treated-tdf', 'out-effective-tdf', 'out-remaining-tdf', 'out-extra', 'out-required'].forEach((id) => {
    document.getElementById(id).textContent = '\u2014';
  });
  verdictBox.hidden = true;
  verdictBox.classList.remove('pass', 'fail', 'info');
}

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearError();

  const T = fieldValue('T');
  const G = fieldValue('G');
  const d = fieldValue('d');
  const n = fieldValue('n');
  const at = fieldValue('at');
  const X = fieldValue('X');
  const gapExponent = fieldValue('gap-exponent');
  const doseExponent = fieldValue('dose-exponent');
  const xExponent = fieldValue('x-exponent');

  const allValues = [T, G, d, n, at, X, gapExponent, doseExponent, xExponent];
  if (allValues.some((v) => Number.isNaN(v))) {
    showError('Enter a numeric value in every field before calculating.');
    resetReadout();
    return;
  }
  if (T <= 0 || G < 0) {
    showError('Treatment time before the gap (T) must be greater than zero, and gap length (G) cannot be negative.');
    resetReadout();
    return;
  }
  if (d <= 0 || n <= 0 || at < 0 || X <= 0) {
    showError('Dose per fraction, planned fractions, and fractions-per-week must be greater than zero; fractions delivered cannot be negative.');
    resetReadout();
    return;
  }
  if (at > n) {
    showError('Fractions delivered so far cannot exceed the planned total number of fractions.');
    resetReadout();
    return;
  }

  const df = gapFactor(T, G, gapExponent);
  const tdfFrac = tdfPerFraction(d, X, doseExponent, xExponent);
  const totalTdf = totalTDF(n, tdfFrac);
  const treatedTdf = treatedTDF(at, tdfFrac);
  const effectiveTdf = effectiveTDF(treatedTdf, df);
  const remaining = remainingTDF(effectiveTdf, totalTdf, tdfFrac);
  const extra = extraFractionsNeeded(remaining);
  const required = at + extra;

  document.getElementById('out-df').textContent = fmt(df, 4);
  document.getElementById('out-tdf-frac').textContent = fmt(tdfFrac, 4);
  document.getElementById('out-total-tdf').textContent = fmt(totalTdf, 3);
  document.getElementById('out-treated-tdf').textContent = fmt(treatedTdf, 3);
  document.getElementById('out-effective-tdf').textContent = fmt(effectiveTdf, 3);
  document.getElementById('out-remaining-tdf').textContent = fmt(remaining, 3);
  document.getElementById('out-extra').textContent = extra.toString();
  document.getElementById('out-required').textContent = required.toString();

  verdictBox.hidden = false;
  if (extra === 0) {
    verdictBox.classList.add('pass');
    verdictBadge.textContent = 'NO CHANGE';
    verdictText.textContent = 'The effective dose already meets the prescribed total \u2014 no extra fractions needed for this gap.';
  } else {
    verdictBox.classList.add('info');
    verdictBadge.textContent = `+${extra} FRACTION${extra === 1 ? '' : 'S'}`;
    verdictText.textContent = `Deliver ${required} fractions in total (${at} already given + ${extra} to compensate for the gap) to reach the prescribed biological effect.`;
  }
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
