/**
 * Point Dose QA Calculator — calculation core.
 *
 * kTP = (273.2 + T) / (273.2 + T0) * (P0 / P)
 *   T, T0 in degrees Celsius. T0 is the REFERENCE temperature stated on the
 *   chamber's calibration certificate / the protocol in use (commonly 20 C,
 *   sometimes 22 C) — confirm before use, do not assume the default here
 *   is correct for your setup.
 *
 * measuredDose = M * Ndw * kQQ0 * kTP
 *   M is the corrected meter reading (raw reading x 1e-7 in this workflow).
 *
 * percentDiff = (measuredDose - closestTpsDose) / closestTpsDose * 100
 */

function calculateDose(m, ndw, kqq0, ktp) {
  return m * ndw * kqq0 * ktp;
}

function closestDose(sim_doses, calculated_dose) {
  let best = sim_doses[0];
  let bestDiff = Math.abs(sim_doses[0] - calculated_dose);
  for (let i = 1; i < sim_doses.length; i++) {
    const diff = Math.abs(sim_doses[i] - calculated_dose);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = sim_doses[i];
    }
  }
  return best;
}

function percentDifference(calculated_dose, closest_sim_dose) {
  return ((calculated_dose - closest_sim_dose) / closest_sim_dose) * 100;
}

function calcKTP(t0C, tC, p0KPa, pKPa) {
  return ((273.15 + tC) / (273.15 + t0C)) * (p0KPa / pKPa);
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
  document.getElementById('out-ktp').textContent = '\u2014';
  document.getElementById('out-dose').textContent = '\u2014';
  document.getElementById('out-closest').textContent = '\u2014';
  document.getElementById('out-diff').textContent = '\u2014';
  verdictBox.hidden = true;
  verdictBox.classList.remove('pass', 'fail');
}

form.addEventListener('submit', function (e) {
  e.preventDefault();
  clearError();

  const tps = [
    fieldValue('tps-1'),
    fieldValue('tps-2'),
    fieldValue('tps-3'),
    fieldValue('tps-4'),
    fieldValue('tps-5'),
  ];
  const temp = fieldValue('temp');
  const pressure = fieldValue('pressure');
  const meterRaw = fieldValue('meter');
  const ndw = fieldValue('ndw');
  const kqq0 = fieldValue('kqq0');
  const t0 = fieldValue('t0');
  const p0 = fieldValue('p0');
  const tolerance = fieldValue('tolerance');

  const allValues = [...tps, temp, pressure, meterRaw, ndw, kqq0, t0, p0, tolerance];
  if (allValues.some((v) => Number.isNaN(v))) {
    showError('Enter a numeric value in every field before calculating.');
    resetReadout();
    return;
  }
  if (pressure <= 0) {
    showError('Pressure must be greater than zero.');
    resetReadout();
    return;
  }
  if (tps.some((d) => d === 0)) {
    showError('A TPS reference dose of zero cannot be used as a percent-difference base.');
    resetReadout();
    return;
  }

  const meter = meterRaw * 1e-7;
  const ktp = calcKTP(t0, temp, p0, pressure);
  const dose = calculateDose(meter, ndw, kqq0, ktp);
  const closest = closestDose(tps, dose);
  const diff = percentDifference(dose, closest);

  document.getElementById('out-ktp').textContent = fmt(ktp, 5);
  document.getElementById('out-dose').textContent = fmt(dose, 4) + ' Gy';
  document.getElementById('out-closest').textContent = fmt(closest, 4) + ' Gy';
  document.getElementById('out-diff').textContent = (diff >= 0 ? '+' : '') + fmt(diff, 2) + ' %';

  const withinTolerance = Math.abs(diff) <= tolerance;
  verdictBox.hidden = false;
  verdictBox.classList.toggle('pass', withinTolerance);
  verdictBox.classList.toggle('fail', !withinTolerance);
  verdictBadge.textContent = withinTolerance ? 'PASS' : 'FAIL';
  verdictText.textContent = withinTolerance
    ? `Within \u00b1${fmt(tolerance, 1)}% action tolerance.`
    : `Outside \u00b1${fmt(tolerance, 1)}% action tolerance \u2014 review before proceeding.`;
});

document.getElementById('reset-btn').addEventListener('click', function () {
  clearError();
  resetReadout();
});
