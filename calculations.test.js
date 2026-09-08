/**
 * Plain-Node sanity tests for the calculation core in script.js.
 * Run with: node calculations.test.js
 * No test framework/dependency required — this exists to catch a formula
 * regression before it reaches the deployed page, not to be exhaustive.
 */

const fs = require('fs');
const vm = require('vm');

// Load script.js in a sandbox that stubs the DOM calls at the bottom of the
// file, so we can pull out the pure calculation functions without a browser.
const src = fs.readFileSync(__dirname + '/script.js', 'utf8');
const domFreePart = src.split('/* ---------------------------------------------------------\n   Form wiring')[0];

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(domFreePart, sandbox);

const { calcKTP, calculateDose, closestDose, percentDifference } = sandbox;

let failures = 0;

function assertClose(actual, expected, tol, label) {
  if (Math.abs(actual - expected) > tol) {
    console.error(`FAIL: ${label} — expected ${expected}, got ${actual}`);
    failures++;
  } else {
    console.log(`ok   ${label}`);
  }
}

// --- kTP: at reference conditions (T = T0, P = P0), kTP must be exactly 1 ---
assertClose(calcKTP(20.0, 20.0, 101.3, 101.3), 1.0, 1e-9, 'kTP at reference conditions == 1');

// --- kTP: hand-computed case, T=22C, T0=20C, P0=101.3, P=100.6 ---
// kTP = (273.15+22)/(273.15+20) * (101.3/100.6)
const expectedKtp = (295.15 / 293.15) * (101.3 / 100.6);
assertClose(calcKTP(20.0, 22.0, 101.3, 100.6), expectedKtp, 1e-9, 'kTP hand-computed case');

// --- calculateDose: simple multiplication, no surprises ---
assertClose(calculateDose(2e-7, 4.77e7, 0.994, 1.0), 2e-7 * 4.77e7 * 0.994 * 1.0, 1e-9, 'calculateDose multiplies all four terms');

// --- closestDose: picks nearest value, not first/last ---
assertClose(closestDose([1.8, 1.95, 2.1, 2.3, 2.5], 2.0), 1.95, 1e-9, 'closestDose picks 1.95 as nearest to 2.0');
assertClose(closestDose([1.8, 1.95, 2.1, 2.3, 2.5], 2.05), 2.1, 1e-9, 'closestDose picks 2.1 as nearest to 2.05');

// --- percentDifference: regression test for the operator-precedence bug ---
// Old buggy code computed (calculated - closest/closest) * 100 = (calculated - 1) * 100.
// Correct formula: (calculated - closest) / closest * 100.
assertClose(percentDifference(2.05, 2.00), 2.5, 1e-9, 'percentDifference(2.05, 2.00) == +2.5%');
assertClose(percentDifference(1.94, 2.00), -3.0, 1e-9, 'percentDifference(1.94, 2.00) == -3.0%');

if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exit(1);
} else {
  console.log('\nAll tests passed.');
}
