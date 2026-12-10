// assertNoCeilings(body, ceilings): fails if any ceiling value appears in a digit format in `body`
// (a string or any JSON-serializable value). Formats checked: 2400, 2,400, 2 400, 2.400, 2400.00, $2.4k, 2.4 k.
import assert from 'node:assert/strict';

export function ceilingPatterns(n) {
  const plain = String(n);
  const grouped = plain.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const spaced = plain.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const dotted = plain.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const out = [plain, grouped, spaced, dotted, `${plain}.00`];
  if (n % 100 === 0) { const k = n / 1000; out.push(`${k}k`, `${k} k`, `${k}K`); }
  return [...new Set(out)];
}

export function assertNoCeilings(body, ceilings, label = 'response') {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  for (const n of ceilings) {
    for (const p of ceilingPatterns(Number(n))) {
      const re = new RegExp(`(?<![\\d.,])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`);
      assert.ok(!re.test(text), `${label} leaks a ceiling in the form "${p}"`);
    }
  }
}

export const assertNoSecrets = (text, secrets) => {
  for (const s of secrets) assert.ok(!String(text).includes(s), 'secret value found in output');
};
