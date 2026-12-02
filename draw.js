// Draw logic: pure functions, shared by the browser UI and the Node tests.
(function (root) {
  'use strict';

  // Unbiased random integer in [0, max) using the crypto RNG.
  function randomInt(max) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let x;
    do {
      root.crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limit);
    return x % max;
  }

  // Fisher–Yates shuffle (returns a new array).
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Order-independent key for an exclusion pair.
  function pairKey(a, b) {
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function blockedSet(exclusions) {
    const set = new Set();
    for (const [a, b] of exclusions) set.add(pairKey(a, b));
    return set;
  }

  // Quick sanity check before drawing; returns { ok, reason }.
  function checkFeasible(people, exclusions) {
    if (people.length < 3) return { ok: false, reason: 'Add at least 3 people to draw names.' };
    const blocked = blockedSet(exclusions);
    for (const p of people) {
      const options = people.filter((q) => q.id !== p.id && !blocked.has(pairKey(p.id, q.id))).length;
      // In one big loop everyone needs a different giver and receiver, so 2+ options.
      if (options < 2) {
        return { ok: false, reason: `${p.name} is excluded from too many people. Everyone needs at least 2 possible matches.` };
      }
    }
    return { ok: true };
  }

  // Turn a loop order [A, B, C] into pairs A→B, B→C, C→A.
  function toPairs(order) {
    return order.map((giver, i) => ({ giver, receiver: order[(i + 1) % order.length] }));
  }

  // Backtracking search for a valid loop; used only when random tries keep failing.
  function searchLoop(ids, allowed, maxSteps) {
    const start = ids[randomInt(ids.length)];
    const path = [start];
    const used = new Set(path);
    let steps = 0;

    function dfs() {
      if (++steps > maxSteps) return false;
      const last = path[path.length - 1];
      if (path.length === ids.length) return allowed(last, start);
      for (const next of shuffle(ids.filter((id) => !used.has(id) && allowed(last, id)))) {
        path.push(next);
        used.add(next);
        if (dfs()) return true;
        path.pop();
        used.delete(next);
      }
      return false;
    }
    return dfs() ? path : null;
  }

  // Draw one gift loop through everyone that respects the exclusion rules.
  // Returns pairs sorted in the original participant order.
  function draw(people, exclusions = [], opts = {}) {
    const feasible = checkFeasible(people, exclusions);
    if (!feasible.ok) throw new Error(feasible.reason);

    const ids = people.map((p) => p.id);
    const blocked = blockedSet(exclusions);
    const allowed = (a, b) => a !== b && !blocked.has(pairKey(a, b));
    const maxAttempts = opts.maxAttempts ?? 2000;

    let order = null;
    // A random shuffle read as a loop is a uniformly random single loop.
    for (let i = 0; i < maxAttempts && !order; i++) {
      const candidate = shuffle(ids);
      if (candidate.every((g, k) => allowed(g, candidate[(k + 1) % candidate.length]))) order = candidate;
    }
    if (!order) order = searchLoop(ids, allowed, opts.maxSteps ?? 200000);
    if (!order) throw new Error("Couldn't find a draw that fits all the rules. Try removing a rule.");

    const position = new Map(ids.map((id, i) => [id, i]));
    return toPairs(order).sort((x, y) => position.get(x.giver) - position.get(y.giver));
  }

  // Email wording; keep in sync with apps-script.gs.
  function buildEmail({ giverName, receiverName, eventName }) {
    const event = eventName || 'Gift Exchange';
    return {
      subject: `${event}: your secret gift match 🎁`,
      text:
        `Hi ${giverName},\n\n` +
        `The names have been drawn for ${event}! You'll be giving a present to:\n\n` +
        `    ${receiverName}\n\n` +
        `Keep it a secret. They don't know it's you. 🤫\n\n` +
        `Happy gifting!`,
    };
  }

  const api = { draw, checkFeasible, buildEmail, shuffle, pairKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GiftDraw = api;
})(typeof window !== 'undefined' ? window : globalThis);
