import { test, expect } from '@playwright/test';
import { evalFormula } from '../src/client/state.js';

test('formulas: ROUND with digits, DAYS, TODAY', () => {
  const v: Record<string, number> = { Income: 1000, Expenses: 333, Created: Math.floor(Date.parse('2026-01-01T00:00:00Z') / 864e5) };
  expect(evalFormula('ROUND((({Income} - {Expenses}) / {Income}) * 100, 0)', t => v[t])).toBe(67);
  expect(evalFormula('ROUND({Expenses} / 7, 2)', t => v[t])).toBe(47.57);
  const age = evalFormula('ROUND(DAYS(TODAY(),{Created}),0)', t => v[t])!;
  expect(age).toBeGreaterThan(300);
});
