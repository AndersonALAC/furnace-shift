// Independent forward simulation of the "看杯值打牌" player. Only the policy's
// preview uses the action enumerator. Generate a new hidden arrangement *after*
// the decision, then resolve it separately from the dynamic program.
import { TABLE as c, BREWS, BLENDS, plan, pairs, allowed } from "./table.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const cases = BREWS.map((brew) =>
  [false, true].map((hot) =>
    BLENDS.map((blend) => [0, 1, 2, 3, 4, 5, 6].map((card) => plan(c, brew, blend, hot, card))),
  ),
);
function pickPolicy(cache, publicId, s, preview, options, last) {
  if (last) publicId += 30;
  const key = ((((publicId * 16 + s.y) * 17 + s.b) * 4 + s.left) * 8 + options[0]) * 8 + options[1];
  if (cache.has(key)) return cache.get(key);
  let best = -Infinity,
    action;
  for (const card of [0, ...options]) {
    const soft = s.left - Number(card !== 0);
    let score = 0;
    const follow = [];
    for (const obs of preview[card]) {
      let v = -Infinity,
        pick;
      for (const [i, list] of obs.entries()) {
        let q = 0;
        for (const d of list) {
          const y = Math.max(0, s.y + d.you),
            b = Math.max(0, s.b + d.bot);
          const a = 15 - y,
            z = 16 - b,
            stock = Math.min(soft, Math.ceil(Math.min(a, z) / 4));
          q +=
            a <= 0 || z <= 0
              ? Number(z <= 0) - Number(a <= 0)
              : last
                ? 0
                : Math.max(-0.95, Math.min(0.95, (a - z + stock) / 10));
        }
        q /= list.length;
        if (q > v + 1e-10) {
          pick = i;
          v = q;
        }
      }
      score += v / preview[card].length;
      follow.push(pick);
    }
    if (score > best + 1e-10) {
      best = score;
      action = { card, follow };
    }
  }
  cache.set(key, action);
  return action;
}
function sample(n, first) {
  let rng = first;
  const index = (size) => {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return Math.floor((rng * size) / 4294967296);
  };
  const cache = new Map();
  const tally = Array(9).fill(0);
  let profit = 0;
  for (let iter = 0; iter < n; iter++) {
    const brewIndex = index(5),
      beer = BREWS[brewIndex],
      s = { y: 0, b: 0, h: 0, left: 3, lights: 0 };
    for (let round = 1; round <= 10; round++) {
      const j = index(6);
      let act = { card: 0 };
      if (s.left) {
        const eligible = [1, 2, 3, 4, 5, 6].filter((card) => allowed(c, card, s.y, s.h));
        const pool = pairs(eligible, 2);
        act = pickPolicy(
          cache,
          brewIndex * 6 + j,
          s,
          cases[brewIndex][0][j],
          pool[index(pool.length)],
          round === 10,
        );
      }
      const { card, follow } = act;
      if (card) s.left--;
      const pool = [...BLENDS[j], beer.n];
      const opened = index(3),
        i = pool.splice(opened, 1)[0],
        k = pool.splice(index(2), 1)[0],
        l = pool[0];
      let p = i,
        b = k,
        f = l,
        qualifies = card !== 0;
      if (card === 1 && follow[opened] === 1) {
        p = k;
        if (2 * i > l + k || (2 * i === l + k && index(2) === 0)) {
          b = l;
          f = i;
        } else {
          b = i;
          f = l;
        }
      }
      if (card === 4) {
        const a = [i, k, l];
        a.splice(a.indexOf(Math.max(...a)), 1);
        f = Math.max(i, k, l);
        p = a[0];
        b = a[1];
      }
      let dy = p,
        db = b,
        heat = f,
        reset = false;
      if (card === 1) dy++;
      if (card === 2) {
        qualifies = false;
        if (!follow[0]) dy = Math.min(9, dy + 2);
        else if (index(2)) {
          qualifies = b < 9;
          db = Math.min(9, db + 2);
        } else heat = Math.min(9, heat + 2);
      }
      if (card === 3) {
        dy--;
        heat += 2;
      }
      if (card === 5) {
        qualifies = dy >= 5;
        if (qualifies) dy -= 2;
      }
      if (card === 6) {
        dy--;
        s.h -= 4;
      }
      if (f !== beer.n) {
        if (beer.id === "ember") heat += 4;
        if (beer.id === "frost") heat -= 3;
        if (beer.id === "cobalt") reset = true;
        if (beer.id === "rift") {
          dy -= 2;
          db -= 2;
        }
        if (beer.id === "spark") {
          if (p === 3) db += 2;
          else dy += 2;
        }
      }
      const y = Math.max(0, s.y + Math.min(9, dy)),
        bot = Math.max(0, s.b + Math.min(9, db));
      if (qualifies && bot - s.b - (y - s.y) >= 2) s.lights = Math.min(2, s.lights + 1);
      s.y = y;
      s.b = bot;
      s.h = Math.max(0, s.h + heat);
      if (reset || s.h >= 8) s.h = 0;
      if (y >= 15 || bot >= 16 || round === 10) break;
    }
    const outcome = Number(s.b >= 16) - Number(s.y >= 15);
    tally[(1 - outcome) * 3 + s.lights]++;
    profit += 100 * outcome + [0, 40, 70][s.lights];
  }
  return { games: n, joint: tally.map((t) => t / n), gain: profit / n };
}
const expected = JSON.parse(readFileSync(new URL("./results.json", import.meta.url), "utf8")).wagers.find(
  (s) => s.policy === "pace",
);
const tested = sample(250000, 0x5eab4891);
for (let i = 0; i < 9; i++) assert.ok(Math.abs(tested.joint[i] - expected.joint[i]) < 0.004, "bin " + i);
assert.ok(Math.abs(tested.gain - expected.gain) < 0.85);
console.log(tested);
