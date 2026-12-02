// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { draw, checkFeasible, buildEmail } = require('../draw.js');

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, email: `p${i}@x.com` }));

// Valid = everyone gives once, receives once, never themselves, and it forms one loop.
function assertValid(ps, pairs, exclusions = []) {
  assert.strictEqual(pairs.length, ps.length);
  const givers = new Set(pairs.map((p) => p.giver));
  const receivers = new Set(pairs.map((p) => p.receiver));
  assert.strictEqual(givers.size, ps.length);
  assert.strictEqual(receivers.size, ps.length);
  const next = new Map(pairs.map((p) => [p.giver, p.receiver]));
  for (const { giver, receiver } of pairs) {
    assert.notStrictEqual(giver, receiver);
    for (const [a, b] of exclusions) assert.ok(!((giver === a && receiver === b) || (giver === b && receiver === a)));
  }
  let cur = ps[0].id;
  for (let i = 0; i < ps.length; i++) cur = next.get(cur);
  assert.strictEqual(cur, ps[0].id);
  const seen = new Set();
  cur = ps[0].id;
  do { seen.add(cur); cur = next.get(cur); } while (cur !== ps[0].id);
  assert.strictEqual(seen.size, ps.length, 'should be one single loop');
}

test('valid draws for many sizes', () => {
  for (let n = 3; n <= 40; n++) for (let t = 0; t < 100; t++) assertValid(people(n), draw(people(n)));
});

test('respects exclusion rules', () => {
  const ps = people(8);
  const ex = [['p0', 'p1'], ['p2', 'p3'], ['p4', 'p5'], ['p0', 'p2']];
  for (let t = 0; t < 2000; t++) assertValid(ps, draw(ps, ex), ex);
});

test('falls back to search when rules are tight', () => {
  const ps = people(6);
  // p0 may only be next to p1 and p2 in the loop.
  const ex = [['p0', 'p3'], ['p0', 'p4'], ['p0', 'p5']];
  for (let t = 0; t < 200; t++) assertValid(ps, draw(ps, ex, { maxAttempts: 0 }), ex);
});

test('reports impossible setups', () => {
  assert.strictEqual(checkFeasible(people(2), []).ok, false);
  const ps = people(4);
  assert.match(checkFeasible(ps, [['p0', 'p1'], ['p0', 'p2']]).reason, /P0/);
  // Everyone has 2 options but no loop exists (two separate pairs).
  const impossible = [['p0', 'p2'], ['p1', 'p3']];
  assert.throws(() => draw(ps, [...impossible, ['p0', 'p3']]));
});

test('every possible receiver shows up (rough fairness)', () => {
  const ps = people(5);
  const counts = {};
  for (let t = 0; t < 20000; t++) {
    const r = draw(ps).find((p) => p.giver === 'p0').receiver;
    counts[r] = (counts[r] || 0) + 1;
  }
  assert.deepStrictEqual(Object.keys(counts).sort(), ['p1', 'p2', 'p3', 'p4']);
  for (const c of Object.values(counts)) assert.ok(Math.abs(c - 5000) < 400, `skewed: ${JSON.stringify(counts)}`);
});

test('email names the receiver only', () => {
  const mail = buildEmail({ giverName: 'Ana', receiverName: 'Budi', eventName: 'Xmas' });
  assert.match(mail.subject, /Xmas/);
  assert.match(mail.text, /Hi Ana/);
  assert.match(mail.text, /Budi/);
});
