// Standalone analysis for a four-coaster design. No engine, wallet, UI or save access.
// Run with node tools/coasters/study.mjs from furnace/.
import assert from "node:assert/strict";

const LIGHT = 0,
  ICE = 1,
  FORTIFY = 2,
  DARE = 3,
  KEEP = -1;
const DECK = [LIGHT, ICE, FORTIFY, DARE];
const BREWS = [4, 5, 6];
const YOU = 17,
  LLOYD = 27;
const WIN = 100,
  LOSS = 40;
const MENUS = [
  [1, 9],
  [2, 8],
  [3, 7],
  [4, 6],
];
const policies = [
  { name: "首轮后不再用牌", mild: true, skip: true },
  { name: "先用牌再挑淡杯", mild: true },
  { name: "只看本轮" },
  { name: "矿灯＋加冰", prefer: [LIGHT, ICE] },
  { name: "加料＋激将", prefer: [FORTIFY, DARE] },
  { name: "加冰＋激将", prefer: [ICE, DARE] },
  { name: "矿灯＋激将", prefer: [LIGHT, DARE] },
  { name: "矿灯＋加料", prefer: [LIGHT, FORTIFY] },
  { name: "加冰＋加料", prefer: [ICE, FORTIFY] },
  { name: "规划整局收益", optimal: true },
];

function mix(a, b, p = 1) {
  for (let i = 0; i < a.length; i++) a[i] += b[i] * p;
  return a;
}
// win, draw, loss, average rounds, average number of holds
const zero = () => [0, 0, 0, 0, 0];
const won = [1, 0, 0, 0, 0],
  drawn = [0, 1, 0, 0, 0],
  lost = [0, 0, 1, 0, 0];
const net = (v) => WIN * v[0] - LOSS * v[2];

// Both drinks are resolved at once. If both go over, the larger excess loses.
function end(y, b) {
  if (y > 0 && b > 0) return null;
  return y > b ? won : y < b ? lost : drawn;
}
function permutations(items) {
  if (!items.length) return [[]];
  return items.flatMap((i) => permutations(items.filter((j) => j !== i)).map((tail) => [i, ...tail]));
}
function drinks(actual, p, active) {
  const others = [(p + 1) % 3, (p + 2) % 3].map((i) => actual[i]);
  let y = actual[p];
  if (active === KEEP) y = Math.max(0, y - 1); // retaining a card reduces the player's drink by one
  if (active === ICE) y = Math.min(y, 4);
  let values = others;
  if (active === LIGHT) values = [Math.min(...others)];
  if (active === DARE) values = [Math.max(...others)];
  return values.map((b) => [y, active === FORTIFY ? Math.max(b, 6) : b]);
}
// Hold or play first. Only playing a card opens the slot for the chosen coaster.
// Without light, both hidden permutations are evaluated INSIDE one decision.
function menusFor(brew, hand) {
  const rows = [];
  for (const [low, high] of MENUS) {
    const hidden = [
      [brew, low, high],
      [brew, high, low],
    ];
    for (const under of permutations(DECK.filter((i) => i !== hand))) {
      const choices = (card, arrangements) =>
        [0, 1, 2].map((p) => ({
          next: card === KEEP ? hand : under[p],
          outcomes: arrangements.flatMap((v) => drinks(v, p, card)),
        }));
      rows.push({
        keep: choices(KEEP, hidden),
        use: hand === LIGHT ? hidden.map((v) => choices(LIGHT, [v])) : [choices(hand, hidden)],
      });
    }
  }
  return rows;
}
function evaluate(brew, policy, { bias = 1.01, you = YOU, bot = LLOYD } = {}) {
  const rows = DECK.map((hand) => menusFor(brew, hand));
  const cache = new Array(you * bot * 4);
  // Comparing the score for THIS round is intentionally independent of hidden cup positions.
  // Ties go to the public brew, then the first dark cup. All coaster orders are equally likely.
  function pick(choices, y, b) {
    let high = -Infinity,
      best;
    for (const { next, outcomes } of choices) {
      const v = zero(),
        w = 1 / outcomes.length;
      let score = 0;
      for (const [dy, db] of outcomes) {
        const finish = end(y - dy, b - db);
        mix(v, finish ?? solve(y - dy, b - db, next), w);
        if (policy.mild) score -= dy * w;
        else if (!policy.optimal) {
          const advantage = finish === won ? 1 : finish === lost ? -1 : 0;
          const target = !finish && policy.prefer?.includes(next) ? bias : 0;
          score += w * (100 * advantage + db - dy + target);
        }
      }
      if (policy.optimal) score = net(v);
      if (score > high + 1e-10) {
        best = v;
        high = score;
      }
    }
    return best;
  }
  function solve(y, b, hand) {
    const key = ((y - 1) * bot + b - 1) * 4 + hand;
    if (cache[key]) return cache[key];
    const v = zero(),
      all = rows[hand];
    // Lloyd always drinks at least one point per round. No artificial turn limit.
    for (const { keep, use } of all) {
      let play = zero();
      for (const observed of use) mix(play, pick(observed, y, b), 1 / use.length);
      // The first round is already lit when the player arrives; the other three cards are under the cups.
      const opening = y === you && b === bot;
      if (policy.skip && !opening) {
        play = pick(keep, y, b);
        play[4]++;
      } else if (policy.optimal && !opening) {
        // Choose whether to use light BEFORE learning the dark cup arrangement.
        const skip = pick(keep, y, b);
        if (net(skip) > net(play) + 1e-10) {
          play = skip;
          play[4]++;
        }
      }
      mix(v, play, 1 / all.length);
    }
    v[3]++;
    cache[key] = v;
    return v;
  }
  const v = solve(you, bot, LIGHT);
  assert(Math.abs(v[0] + v[1] + v[2] - 1) < 1e-9);
  return v;
}

function profitChance([win, draw, loss], n = 5) {
  let m = new Map([[0, 1]]);
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const [balance, p] of m)
      for (const [gain, w] of [
        [WIN, win],
        [0, draw],
        [-LOSS, loss],
      ]) {
        next.set(balance + gain, (next.get(balance + gain) || 0) + p * w);
      }
    m = next;
  }
  return Array.from(m).reduce((s, [k, p]) => (k > 0 ? s + p : s), 0);
}
// Two-round puzzle. You have 9 left and Lloyd has 7. Take the dark cup over dare
// with ice, then drink the open 4 with dare. Check both placements and both replies.
function verifyLine() {
  let tested = 0;
  for (const cups of [
    [4, 1, 9],
    [4, 9, 1],
  ]) {
    for (const [dy, db] of drinks(cups, 1, ICE)) {
      const first = end(9 - dy, 7 - db);
      for (const [lo, hi] of MENUS) {
        for (const [left, right] of [
          [lo, hi],
          [hi, lo],
        ]) {
          const [[a, b]] = drinks([4, left, right], 0, DARE);
          assert.equal(first ?? end(9 - dy - a, 7 - db - b), won);
          tested++;
        }
      }
    }
  }
  assert.equal(tested, 32);
}
const pct = (p) => (100 * p).toFixed(1) + "%";
function report(policy) {
  const perBrew = BREWS.map((b) => evaluate(b, policy));
  const total = perBrew.reduce((v, r) => mix(v, r, 1 / BREWS.length), zero());
  return {
    name: policy.name,
    byBrew: perBrew.map((v) => pct(v[0])).join(" / "),
    win: pct(total[0]),
    draw: pct(total[1]),
    loss: pct(total[2]),
    decisive: pct(total[0] / (total[0] + total[2])),
    gain: net(total).toFixed(2),
    rounds: total[3].toFixed(2),
    profit5: pct(profitChance(total)),
  };
}
function sampledMild(brew, n, seed) {
  // Independent check. Draw the actual values and shuffle the three individual
  // coasters here, without accessing menusFor, drinks or the policy solver.
  let z = seed;
  function pickNumber(size) {
    z = (Math.imul(z, 1664525) + 1013904223) >>> 0;
    return Math.floor((size * z) / 4294967296);
  }
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    let y = 17,
      b = 27,
      card = 0;
    while (y > 0 && b > 0) {
      const small = 1 + pickNumber(4);
      const dark = pickNumber(2) ? small : 10 - small;
      const cups = [brew, dark, 10 - dark];
      const ice = (w) => (card === 1 ? Math.min(4, w) : w);
      const next = [0, 1, 2, 3].filter((k) => k !== card);
      for (let k = 2; k > 0; k--) {
        const j = pickNumber(k + 1);
        [next[k], next[j]] = [next[j], next[k]];
      }
      // Only the lamp reveals which dark cup is the small one.
      const p =
        card === 0 ? cups.indexOf(Math.min(...cups)) : ice(brew) * 2 <= ice(small) + ice(10 - small) ? 0 : 1;
      const [mine] = cups.splice(p, 1);
      const other = card === 0 ? Math.min(...cups) : card === 3 ? Math.max(...cups) : cups[pickNumber(2)];
      y -= ice(mine);
      b -= card === 2 ? Math.max(6, other) : other;
      card = next[p];
      counts[3]++;
    }
    counts[y > b ? 0 : y < b ? 2 : 1]++;
  }
  return counts.map((x) => x / n);
}
verifyLine();
assert.equal(end(0, 1), lost);
assert.equal(end(-2, -3), won);
assert.equal(end(-4, -4), drawn);
assert.deepEqual(drinks([4, 1, 9], 0, LIGHT), [[4, 1]]);
assert.deepEqual(drinks([4, 1, 9], 0, FORTIFY), [
  [4, 6],
  [4, 9],
]);
assert.deepEqual(drinks([4, 1, 9], 0, KEEP), [
  [3, 1],
  [3, 9],
]);
assert.equal(
  MENUS.every(([a, b]) => a + b === 10 && a < b),
  true,
);
assert.equal(permutations([1, 2, 3]).length, 6);
assert.equal(profitChance([0, 1, 0]), 0);
assert.equal(profitChance([1, 0, 0]), 1);
console.table(policies.map(report));
if (process.argv.includes("--check")) {
  for (const brew of BREWS) {
    const mc = sampledMild(brew, 300000, 0xda69c564 + brew),
      exact = evaluate(brew, policies[1]);
    for (let i = 0; i < 4; i++) assert(Math.abs(mc[i] - exact[i]) < (i === 3 ? 0.015 : 0.004));
    console.log("Special", brew, "sampled win / exact win", mc[0].toFixed(6), exact[0].toFixed(6));
  }
  for (const bias of [0.01, 0.51, 1, 1.01, 1.51, 2.01]) {
    const rate = (b, p) => evaluate(b, p, { bias })[0];
    assert(rate(4, policies[4]) > rate(4, policies[3]));
    assert(rate(6, policies[3]) > rate(6, policies[4]));
  }
}
