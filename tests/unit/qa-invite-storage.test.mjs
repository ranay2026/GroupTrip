// QA re-test: N14 stored invite code behaviour (public/js/auth.js). Fake storages, fake code only.
import test from 'node:test';
import assert from 'node:assert/strict';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
globalThis.sessionStorage = fakeStorage();
globalThis.localStorage = fakeStorage();
const auth = await import('../../public/js/auth.js');

test('N14: a pending invite is found within the hour and expires after it', () => {
  const t0 = 1_000_000;
  auth.savePendingInvite('ABCD2345', t0);
  assert.equal(auth.peekPendingInvite(t0 + 59 * 60 * 1000), 'ABCD2345');
  assert.equal(auth.peekPendingInvite(t0 + 60 * 60 * 1000), null, 'exactly one hour is expired');
  auth.clearPendingInvite();
});

test('N14: the link opened in a new tab still finds the code through localStorage; clearing removes both copies', () => {
  auth.savePendingInvite('ABCD2345', Date.now());
  sessionStorage._m.clear(); // a new tab has an empty sessionStorage
  assert.equal(auth.peekPendingInvite(), 'ABCD2345');
  auth.clearPendingInvite();
  assert.equal(auth.peekPendingInvite(), null);
  assert.equal(localStorage._m.size + sessionStorage._m.size, 0);
});

test('N14: saveReturnTo keeps the code in storage but never in the return path; garbage is ignored', () => {
  auth.saveReturnTo('#/join/ABCD2345');
  assert.equal(auth.peekPendingInvite(), 'ABCD2345');
  assert.equal(auth.signInUrl('#/join/ABCD2345').includes('ABCD2345'), false);
  auth.clearPendingInvite();
  localStorage.setItem('gt.pendingInvite', '{not json');
  assert.equal(auth.peekPendingInvite(), null);
  localStorage.setItem('gt.pendingInvite', JSON.stringify({ code: 42, at: Date.now() }));
  assert.equal(auth.peekPendingInvite(), null, 'a non-string code is ignored');
  auth.clearPendingInvite();
});

test('N14: blocked storage does not throw', () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  const s1 = globalThis.sessionStorage, s2 = globalThis.localStorage;
  globalThis.sessionStorage = bad; globalThis.localStorage = bad;
  try {
    assert.doesNotThrow(() => { auth.savePendingInvite('ABCD2345'); auth.peekPendingInvite(); auth.clearPendingInvite(); });
  } finally { globalThis.sessionStorage = s1; globalThis.localStorage = s2; }
});
