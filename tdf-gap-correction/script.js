/**
 * TDF Gap Correction Calculator — calculation core.
 *
 * Based on the Orton–Ellis time-dose-fractionation (TDF) model:
 *
 *   tdfPerFraction = d^doseExponent * X^-xExponent * 1e-3
 *     d = dose per fraction in cGy.
 *     doseExponent = 1.538 and xExponent = 0.169 are the standard Ellis TDF constants.
 *     X = average number of days between fractions (e.g., 5 fx/week => 7 / 5 = 1.4).
 *
 *   gapFactor = (T / (T + G))^gapExponent
 *     T = treatment days elapsed before the gap, G = gap length in days.
 *     Defaults to 0.169 to match the source script; published Orton decay-factor
 *     work commonly cites 0.11. Confirm your department's protocol before relying
 *     on the output and adjust in Advanced parameters if needed.
 *
 * Gap-compensation logic:
 *   remainingTdf = Math.max(0, totalTdf - effectiveTdf)
 *   fractionsToDeliver = roundHalfUp(remainingTdf / tdfPerFraction)
 *   requiredTotal = at + fractionsToDeliver
 *   extraFractions = Math.max(0, requiredTotal - n)
 */

function gapFactor(T, G, gapExponent) {
  if (G === 0) return 1;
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

function remainingTDF(effectiveTdf, totalTdf) {
  return Math.max(0, totalTdf - effectiveTdf);
}

function roundHalfUp(x) {
  return Math.floor(x + 0.5);
}

function remainingFractionsNeeded(remainingTdf, tdfFrac) {
  if (remainingTdf <= 0) return 0;
  return roundHalfUp(remainingTdf / tdfFrac);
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
  [
    'out-df',
    'out-tdf-frac',
    'out-total-tdf',
    'out-treated-tdf',
    'out-effective-tdf',
    'out-remaining-tdf',
    'out-extra',
    'out-required',
  ].forEach((id) => {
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
  if (G < 0 || (at > 0 && T <= 0) || (at === 0 && T < 0)) {
    showError('Treatment time before the gap (T) must be greater than zero once fractions are delivered, and gap length (G) cannot be negative.');
    resetReadout();
    return;
  }
  if (d <= 0 || n <= 0 || at < 0 || X <= 0) {
    showError('Dose per fraction, planned fractions, and average days between fractions (X) must be greater than zero; fractions delivered cannot be negative.');
    resetReadout();
    return;
  }
  if (at > n) {
    showError('Fractions delivered so far cannot exceed the planned total number of fractions.');
    resetReadout();
    return;
  }
  if (gapExponent < 0 || doseExponent <= 0 || xExponent < 0) {
    showError('Exponents must be non-negative, and the dose exponent must be greater than zero.');
    resetReadout();
    return;
  }

  const df = at === 0 ? 1 : gapFactor(T, G, gapExponent);
  const tdfFrac = tdfPerFraction(d, X, doseExponent, xExponent);
  const totalTdf = totalTDF(n, tdfFrac);
  const treatedTdf = treatedTDF(at, tdfFrac);
  const effectiveTdf = effectiveTDF(treatedTdf, df);
  const remTdf = remainingTDF(effectiveTdf, totalTdf);

  const toDeliver = remainingFractionsNeeded(remTdf, tdfFrac);
  const required = at + toDeliver;
  const extra = Math.max(0, required - n);
  const plannedRemaining = n - at;

  document.getElementById('out-df').textContent = fmt(df, 4);
  document.getElementById('out-tdf-frac').textContent = fmt(tdfFrac, 4);
  document.getElementById('out-total-tdf').textContent = fmt(totalTdf, 3);
  document.getElementById('out-treated-tdf').textContent = fmt(treatedTdf, 3);
  document.getElementById('out-effective-tdf').textContent = fmt(effectiveTdf, 3);
  document.getElementById('out-remaining-tdf').textContent = fmt(remTdf, 3);
  document.getElementById('out-extra').textContent = extra.toString();
  document.getElementById('out-required').textContent = required.toString();

  verdictBox.classList.remove('pass', 'fail', 'info');
  verdictBox.hidden = false;

  if (extra === 0) {
    verdictBox.classList.add('pass');
    verdictBadge.textContent = 'NO CHANGE';
    verdictText.textContent =
      toDeliver === 0
        ? 'The effective dose already meets the prescribed total \u2014 no additional fractions needed.'
        : `No extra fractions needed for this gap. Deliver the remaining ${toDeliver} planned fraction${toDeliver === 1 ? '' : 's'} (${required} total).`;
  } else {
    verdictBox.classList.add('info');
    verdictBadge.textContent = `+${extra} FRACTION${extra === 1 ? '' : 'S'}`;
    verdictText.textContent = `Deliver ${toDeliver} more fraction${toDeliver === 1 ? '' : 's'} (${plannedRemaining} planned remaining + ${extra} to compensate for the gap) for ${required} total.`;
  }
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
