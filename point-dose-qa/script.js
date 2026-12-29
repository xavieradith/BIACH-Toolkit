/**
 * Point Dose QA Calculator — calculation core.
 *
 * Compares a measured ion-chamber point dose against 5 TPS reference
 * doses, applying ambient temperature/pressure correction (kTP).
 *
 *   kTP          = ((273.15 + T) / (273.15 + T0)) * (P0 / P)
 *   M            = meterReading * 1e-7                  (raw × 10^-7 C)
 *   measuredDose = M * Ndw * kQ,Q0 * kTP                (Gy)
 *   closestTps   = TPS value minimizing |measuredDose - tps|
 *   percentDiff  = ((measuredDose - closestTps) / closestTps) * 100
 */

function computeKtp(tempC, pressure, t0, p0) {
  return ((273.15 + tempC) / (273.15 + t0)) * (p0 / pressure);
}

function computeMeasuredDose(meterRaw, ndw, kqq0, ktp) {
  const chargeC = meterRaw * 1e-7;
  return chargeC * ndw * kqq0 * ktp;
}

function findClosestTps(measuredDose, tpsValues) {
  return tpsValues.reduce((closest, val) =>
    Math.abs(val - measuredDose) < Math.abs(closest - measuredDose) ? val : closest
  );
}

function computePercentDiff(measuredDose, closestTps) {
  return ((measuredDose - closestTps) / closestTps) * 100;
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

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = false;
}

function clearError() {
  errorBox.hidden = true;
  errorBox.textContent = '';
}

function resetReadout() {
  ['out-ktp', 'out-dose', 'out-closest', 'out-diff'].forEach((id) => {
    document.getElementById(id).textContent = '\u2014';
  });
  verdictBox.hidden = true;
  verdictBox.classList.remove('pass', 'fail', 'info');
}

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearError();

  const tpsValues = [
    fieldValue('tps-1'),
    fieldValue('tps-2'),
    fieldValue('tps-3'),
    fieldValue('tps-4'),
    fieldValue('tps-5'),
  ];
  const temp = fieldValue('temp');
  const pressure = fieldValue('pressure');
  const meter = fieldValue('meter');
  const ndw = fieldValue('ndw');
  const kqq0 = fieldValue('kqq0');
  const t0 = fieldValue('t0');
  const p0 = fieldValue('p0');
  const tolerance = fieldValue('tolerance');

  const allValues = [...tpsValues, temp, pressure, meter, ndw, kqq0, t0, p0, tolerance];
  if (allValues.some((v) => !Number.isFinite(v))) {
    showError('Enter a valid numeric value in every field before calculating.');
    resetReadout();
    return;
  }
  if (pressure <= 0 || p0 <= 0) {
    showError('Measured and reference pressures must be greater than zero.');
    resetReadout();
    return;
  }
  if (temp <= -273.15 || t0 <= -273.15) {
    showError('Measured and reference temperatures must be above absolute zero (-273.15 \u00B0C).');
    resetReadout();
    return;
  }
  if (ndw <= 0 || kqq0 <= 0) {
    showError('ND,w and kQ,Q0 must be greater than zero.');
    resetReadout();
    return;
  }
  if (tolerance < 0) {
    showError('Action tolerance cannot be negative.');
    resetReadout();
    return;
  }

  const ktp = computeKtp(temp, pressure, t0, p0);
  const measuredDose = computeMeasuredDose(meter, ndw, kqq0, ktp);
  const closestTps = findClosestTps(measuredDose, tpsValues);

  if (closestTps === 0) {
    showError('The closest TPS reference dose is zero, so percentage difference cannot be calculated.');
    resetReadout();
    return;
  }

  const percentDiff = computePercentDiff(measuredDose, closestTps);
  const sign = percentDiff > 0 ? '+' : '';
  const passed = Math.abs(percentDiff) <= tolerance;

  document.getElementById('out-ktp').textContent = fmt(ktp, 4);
  document.getElementById('out-dose').textContent = `${fmt(measuredDose, 4)} Gy`;
  document.getElementById('out-closest').textContent = `${fmt(closestTps, 4)} Gy`;
  document.getElementById('out-diff').textContent = `${sign}${fmt(percentDiff, 2)}%`;

  verdictBox.classList.remove('pass', 'fail', 'info');
  verdictBox.hidden = false;

  if (passed) {
    verdictBox.classList.add('pass');
    verdictBadge.textContent = 'PASS';
    verdictText.textContent = `Measured dose is within the \u00B1${fmt(tolerance, 2)}% action tolerance of the closest TPS reference dose (${fmt(closestTps, 4)} Gy).`;
  } else {
    verdictBox.classList.add('fail');
    verdictBadge.textContent = 'FAIL';
    verdictText.textContent = `Difference (${sign}${fmt(percentDiff, 2)}%) exceeds the \u00B1${fmt(tolerance, 2)}% action tolerance. Review setup, calibration factors, and chamber readings.`;
  }
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
