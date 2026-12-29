/**
 * Ion Chamber Output Factor Calculator — calculation core.
 *
 * Workflow: three sets of chamber readings taken at different bias
 * voltages/polarities (nominally +300V, +150V, and -300V) are averaged,
 * then combined with recombination (ks), polarity (kpol), and
 * temperature/pressure (kTP) corrections to get a corrected reading,
 * which is converted to absorbed dose to water (Dw) and scaled by PDD
 * to get dose at d_max (equivalent to cGy/MU for a 100 MU delivery).
 *
 *   mread   = avg(+300)                        (normal operating voltage/polarity)
 *   t       = avg(+300) / avg(+150)
 *   ks      = 2.337 - 3.636*t + 2.299*t^2      (TRS-398 pulsed-beam fit, V1/V2 = 2)
 *   kpol    = (avg(+300) + avg(-300)) / (2 * avg(+300))
 *   kTP     = (P0 * (273.2 + T)) / (P * (273.2 + T0))
 *   mq      = mread * kTP * kpol * ks
 *   dw      = mq * kQ * Ndw
 *   f       = dw / (pdd / 100)                 (Dw at d_max in Gy; = cGy/MU at 100 MU)
 *
 * Notes:
 * - The ks regression coefficients (2.337, -3.636, 2.299) are the TRS-398
 *   pulsed-beam constants for V1/V2 = 2 and are valid for 1.00 <= t <= 1.05.
 *   Confirm these match your protocol, chamber, and voltage ratio.
 * - Math.abs() is applied to each reading set average so negative-polarity
 *   entries (-300V) are treated as magnitudes in kpol and t.
 * - The reading multiplier defaults to 1e-9 (nC -> C). Set to 1 if readings
 *   are already in coulombs.
 * - PDD is entered as a percentage (e.g. 95.3) and divided by 100 internally.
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
    .map((s) => Number(s));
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
  const raw = document.getElementById(id).value.trim();
  return raw === '' ? NaN : Number(raw);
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
  [
    'out-aavg',
    'out-bavg',
    'out-cavg',
    'out-mread',
    'out-t',
    'out-ks',
    'out-kpol',
    'out-ktp',
    'out-mq',
    'out-dw',
    'out-f',
  ].forEach((id) => {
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

  if (
    aReadings.length === 0 ||
    bReadings.length === 0 ||
    cReadings.length === 0 ||
    [...aReadings, ...bReadings, ...cReadings].some((v) => !Number.isFinite(v))
  ) {
    showError('Enter at least one valid numeric reading, comma- or space-separated, in each of the three reading fields.');
    resetReadout();
    return;
  }

  const scalarValues = [temp, pressure, kQ, pdd, t0, p0, ndw, multiplier];
  if (scalarValues.some((v) => !Number.isFinite(v))) {
    showError('Enter a valid numeric value in every field before calculating.');
    resetReadout();
    return;
  }
  if (pressure <= 0 || p0 <= 0) {
    showError('Measured and reference pressures must be greater than zero.');
    resetReadout();
    return;
  }
  if (temp <= -273.2 || t0 <= -273.2) {
    showError('Measured and reference temperatures must be above absolute zero (-273.2 \u00B0C).');
    resetReadout();
    return;
  }
  if (kQ <= 0 || ndw <= 0 || multiplier <= 0) {
    showError('kQ, Nd,w, and reading multiplier must be greater than zero.');
    resetReadout();
    return;
  }
  if (pdd <= 0) {
    showError('PDD must be greater than zero.');
    resetReadout();
    return;
  }

  // Use positive magnitudes for all three reading sets so negative-polarity
  // entries (-300V) don't cancel out in kpol.
  const aavg = Math.abs(mean(aReadings) * multiplier);
  const bavg = Math.abs(mean(bReadings) * multiplier);
  const cavg = Math.abs(mean(cReadings) * multiplier);

  if (aavg === 0 || bavg === 0) {
    showError('The +300V and +150V average readings must be non-zero (used as denominators).');
    resetReadout();
    return;
  }

  // Per TRS-398 / TG-51, M_raw is the reading at normal operating voltage (+300V)
  // only; kpol and ks correct this reading for polarity and recombination.
  const mread = aavg;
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

  verdictBox.classList.remove('pass', 'fail', 'info');
  verdictBox.hidden = false;

  if (t < 1.0 || t > 1.05) {
    verdictBox.classList.add('fail');
    verdictBadge.textContent = 'CHECK RATIO';
    verdictText.textContent = `Voltage ratio t = ${fmt(t, 4)} is outside the valid TRS-398 fit range (1.00\u20131.05). Verify +300V and +150V readings were not swapped. Result: ${fmt(dw, 4)} Gy \u2192 ${fmt(f, 4)} Gy at d_max.`;
  } else {
    verdictBox.classList.add('info');
    verdictBadge.textContent = 'DONE';
    verdictText.textContent = `Corrected reading ${fmtSci(mq, 4)} C \u2192 ${fmt(dw, 4)} Gy absorbed dose to water \u2192 ${fmt(f, 4)} Gy at d_max (cGy/MU for 100 MU).`;
  }
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
