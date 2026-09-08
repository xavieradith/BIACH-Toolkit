/**
 * Ion Chamber Output Factor Calculator — calculation core.
 *
 * Workflow: three sets of chamber readings taken at different bias
 * voltages/polarities (nominally +300V, +150V, and -300V) are averaged,
 * then combined with recombination (ks), polarity (kpol), and
 * temperature/pressure (kTP) corrections to get a corrected reading,
 * which is converted to absorbed dose to water and then to an output
 * factor relative to a reference percentage depth dose (PDD).
 *
 *   mread   = (avg(+300) + avg(+150) + avg(-300)) / 3
 *   t       = avg(+300) / avg(+150)
 *   ks      = 2.337 - 3.636*t + 2.299*t^2      (two-voltage recombination fit)
 *   kpol    = (avg(+300) + avg(-300)) / (2 * avg(+300))
 *   kTP     = (P0 * (273.2 + T)) / (P * (273.2 + T0))
 *   mq      = mread * kTP * kpol * ks
 *   dw      = mq * kQ * Ndw
 *   f       = dw / (pdd / 100)
 *
 * Notes on interpreting the source script this was built from:
 * - The ks regression coefficients (2.337, -3.636, 2.299) are taken as
 *   written in the source script. Two-voltage recombination coefficients
 *   are protocol- and chamber-specific (see TRS-398 / TG-51 addendum
 *   tables) — confirm these match the table entry for your chamber and
 *   voltage ratio before trusting ks.
 * - kpol and mread are only physically meaningful if all three reading
 *   averages are positive magnitudes (regardless of the bias polarity
 *   used to take them) — this calculator takes Math.abs() of each
 *   average defensively so a negative "minus 300V" entry doesn't
 *   silently produce a near-zero, meaningless kpol.
 * - The source script applied no unit conversion to the raw chamber
 *   readings before using them as charge (C) in the dose equation. Ion
 *   chamber digitizer readings of this magnitude (tens) are far more
 *   commonly in nanocoulombs than coulombs, so this calculator defaults
 *   the "reading multiplier" (Advanced parameters) to 1e-9 (nC → C).
 *   Set it to 1 if your readings are already in coulombs.
 * - PDD is treated here as a percentage (e.g. enter 95.3, not 0.953) and
 *   divided by 100 internally. The source script divided by the raw PDD
 *   value with no /100 step, which only produces a normal-sized output
 *   factor if PDD was entered as a fraction — confirm which convention
 *   your workflow expects.
 */

function mean(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function computeKs(t) {
  return 2.337 + (-3.636 * t) + (2.299 * (t ** 2));
}

function computeKpol(plusAvg, minusAvg) {
  return (plusAvg + minusAvg) / (2 * plusAvg);
}

function computeKtp(tempC, pressure, t0, p0) {
  return (p0 * (273.2 + tempC)) / (pressure * (273.2 + t0));
}

function computeMQ(mread, ktp, kpol, ks) {
  return mread * ktp * kpol * ks;
}

function computeDW(mq, kQ, ndw) {
  return mq * kQ * ndw;
}

function computeOutputFactor(dw, pddPercent) {
  return dw / (pddPercent / 100);
}

function parseReadingList(text) {
  return text
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => parseFloat(s));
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

function fmtSci(n, digits = 4) {
  if (!isFinite(n)) return '\u2014';
  return n.toExponential(digits);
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
  ['out-aavg', 'out-bavg', 'out-cavg', 'out-mread', 'out-t', 'out-ks', 'out-kpol', 'out-ktp', 'out-mq', 'out-dw', 'out-f'].forEach((id) => {
    document.getElementById(id).textContent = '\u2014';
  });
  verdictBox.hidden = true;
  verdictBox.classList.remove('pass', 'fail', 'info');
}

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearError();

  const aReadings = parseReadingList(document.getElementById('readings-plus300').value);
  const bReadings = parseReadingList(document.getElementById('readings-plus150').value);
  const cReadings = parseReadingList(document.getElementById('readings-minus300').value);

  const temp = fieldValue('temp');
  const pressure = fieldValue('pressure');
  const kQ = fieldValue('kq');
  const pdd = fieldValue('pdd');

  const t0 = fieldValue('t0');
  const p0 = fieldValue('p0');
  const ndw = fieldValue('ndw');
  const multiplier = fieldValue('multiplier');

  if (aReadings.length === 0 || bReadings.length === 0 || cReadings.length === 0 || [...aReadings, ...bReadings, ...cReadings].some((v) => Number.isNaN(v))) {
    showError('Enter at least one numeric reading, comma- or space-separated, in each of the three reading fields.');
    resetReadout();
    return;
  }

  const scalarValues = [temp, pressure, kQ, pdd, t0, p0, ndw, multiplier];
  if (scalarValues.some((v) => Number.isNaN(v))) {
    showError('Enter a numeric value in every field before calculating.');
    resetReadout();
    return;
  }
  if (pressure <= 0) {
    showError('Pressure must be greater than zero.');
    resetReadout();
    return;
  }
  if (pdd <= 0) {
    showError('PDD must be greater than zero.');
    resetReadout();
    return;
  }

  // kpol and mread only give physically sensible results (kpol ~1, mread
  // close in magnitude to each individual reading set) if all three
  // averages are positive magnitudes — which is how most electrometers
  // display readings regardless of bias polarity, and is what the
  // formula below assumes. Math.abs() here makes that assumption
  // explicit instead of silently requiring the person to enter the
  // "minus 300V" set as positive numbers.
  const aavg = Math.abs(mean(aReadings) * multiplier);
  const bavg = Math.abs(mean(bReadings) * multiplier);
  const cavg = Math.abs(mean(cReadings) * multiplier);

  if (aavg === 0 || bavg === 0) {
    showError('The +300V and +150V average readings must be non-zero (used as denominators).');
    resetReadout();
    return;
  }

  const mread = (aavg + bavg + cavg) / 3;
  const t = aavg / bavg;
  const ks = computeKs(t);
  const kpol = computeKpol(aavg, cavg);
  const ktp = computeKtp(temp, pressure, t0, p0);
  const mq = computeMQ(mread, ktp, kpol, ks);
  const dw = computeDW(mq, kQ, ndw);
  const f = computeOutputFactor(dw, pdd);

  document.getElementById('out-aavg').textContent = fmtSci(aavg, 4);
  document.getElementById('out-bavg').textContent = fmtSci(bavg, 4);
  document.getElementById('out-cavg').textContent = fmtSci(cavg, 4);
  document.getElementById('out-mread').textContent = fmtSci(mread, 4);
  document.getElementById('out-t').textContent = fmt(t, 4);
  document.getElementById('out-ks').textContent = fmt(ks, 4);
  document.getElementById('out-kpol').textContent = fmt(kpol, 4);
  document.getElementById('out-ktp').textContent = fmt(ktp, 4);
  document.getElementById('out-mq').textContent = fmtSci(mq, 4);
  document.getElementById('out-dw').textContent = fmt(dw, 4) + ' Gy';
  document.getElementById('out-f').textContent = fmt(f, 4);

  verdictBox.hidden = false;
  verdictBox.classList.add('info');
  verdictBadge.textContent = 'DONE';
  verdictText.textContent = `Corrected reading ${fmtSci(mq, 4)} C \u2192 ${fmt(dw, 4)} Gy absorbed dose to water \u2192 output factor ${fmt(f, 4)}.`;
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
