// Independent seven-beer proposal. Pure simulation: no game, wallet or save I/O.
import assert from "node:assert/strict";
// Drink names follow the design note. Cards stay physical and unique.
const HOLD = -1,
  NONE = 7,
  S = 0,
  I = 1,
  F = 2,
  K = 3,
  L = 4,
  W = 5,
  G = 6; // smart ice fire blackout leaf wormhole grow
let seed;
function pick(n) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return Math.floor((n * seed) / 4294967296);
}
const cache = new Map(),
  cup = (mid, lo, flip, i) => (!i ? mid : i === flip + 1 ? lo : 10 - lo);
function reply(p, a, f, first, mid, lo, flip) {
  const j = (p + 1) % 3,
    k = 3 - p - j;
  const v = cup(mid, lo, flip, j),
    w = cup(mid, lo, flip, k);
  if (v === w) return -1;
  if (a === K) return v > w ? j : k;
  if (f === S || first) return v < w ? j : k;
  return -1;
}
// Swap raw cup values first. Lloyd's modifiers precede the player's.
function effects(x, z, a, f) {
  if (a === W || f === W) [x, z] = [z, x];
  if (f === G) {
    x += 2;
    z += 2;
  }
  if (f === I) z = Math.min(4, z);
  if (f === F) x = Math.max(6, x);
  if (f === L) z = Math.max(1, z - 2);
  if (a === G) {
    x += 2;
    z += 2;
  }
  if (a === I) x = Math.min(4, x);
  if (a === F) z = Math.max(6, z);
  if (a === L) x = Math.max(1, x - 2);
  if (a === HOLD) x = Math.max(0, x - 1);
  return 16 * x + z;
}
// The heuristic uses only public data. The low dark cup can be identified
// after activating Smart Stout, or when Blackout Stout blocks it.
// mode 0 always plays a card, then minimizes the player's expected drink.
// mode 1 also considers keeping and compares immediate result plus point gap.
function choice(y, b, hand, f, mid, lo, first, mode) {
  const key = ((((((y * 48 + b) * 8 + hand) * 9 + f) * 7 + mid) * 5 + lo) * 2 + first) * 4 + mode;
  const prev = cache.get(key);
  if (prev) return prev;
  let top = null;
  const skip = mode >= 1 && !first;
  for (const a of skip ? [hand, HOLD] : [hand]) {
    const know = a === S || f === K || first;
    let moves = [],
      q = 0;
    for (let obs = 0; obs <= (know ? 1 : 0); obs++) {
      let high = -1e5,
        id;
      for (let p = 0; p < 3; p++) {
        if (f === K && p === obs + 1) continue;
        let score = 0;
        for (let flip = know ? obs : 0; flip <= (know ? obs : 1); flip++) {
          const rival = reply(p, a, f, first, mid, lo, flip);
          for (let t = 1; t <= 2; t++) {
            const bot = rival < 0 ? (p + t) % 3 : rival;
            const c = effects(cup(mid, lo, flip, p), cup(mid, lo, flip, bot), a, f);
            const dx = c >> 4,
              db = c % 16,
              u = y - dx,
              r = b - db;
            const win = u <= 0 || r <= 0 ? Math.sign(u - r) : 0;
            score += (mode === 0 ? -dx : win * 20 + db - dx) / (know ? 2 : 4);
          }
        }
        if (score > high) {
          high = score;
          id = p;
        }
      }
      q += high / (know ? 2 : 1);
      moves.push(id);
    }
    if (!top || q > top.q) top = { q, a, moves };
  }
  cache.set(key, top);
  return top;
}
function run(B, mode, n, rule, X, Y = 17, period = 2, cost = 10) {
  seed = 0xac34ab42;
  let win = 0,
    loss = 0,
    reroll = 0,
    bill = 0,
    rounds = 0,
    forced = 0;
  const hist = new Map();
  for (let i = 0; i < n; i++) {
    const m = 4 + pick(3);
    let y = Y,
      b = B,
      h = S,
      f = NONE,
      spent = 0;
    for (let turn = 1; ; turn++) {
      const first = turn === 1;
      let lo = 1 + pick(4),
        tags,
        deck;
      function deal() {
        deck = [0, 1, 2, 3, 4, 5, 6].filter((t) => t !== h && t !== f);
        tags = [];
        for (let j = 0; j < 3; j++) tags.push(deck.splice(pick(deck.length), 1)[0]);
      }
      deal();
      if (f !== NONE) forced++;
      let { a, moves, q } = choice(y, b, h, f, m, lo, +first, mode);
      if (!spent && !first && rule !== "no") {
        let change = 0;
        if (rule === "tactics" && q < 0) change = f !== NONE && [I, F, K, L, S].includes(f) ? 1 : 2;
        if (rule === "auto" && turn === 2) change = 2;
        if (change) {
          spent = cost;
          reroll++;
          if (change === 1) f = deck[pick(deck.length)];
          else {
            lo = 1 + ((lo + pick(3)) % 4);
            deal();
          }
          ({ a, moves, q } = choice(y, b, h, f, m, lo, +first, mode));
        }
      }
      const flip = pick(2);
      const p = moves.length === 1 ? moves[0] : moves[flip];
      if (f === K && p === flip + 1) throw Error("A blocked cup was selected");
      let bot = reply(p, a, f, first, m, lo, flip);
      if (bot < 0) bot = (p + 1 + pick(2)) % 3;
      const code = effects(cup(m, lo, flip, p), cup(m, lo, flip, bot), a, f);
      y -= code >> 4;
      b -= code % 16;
      if (y <= 0 || b <= 0) {
        if (y > b) win++;
        else if (y < b) loss++;
        const outcome = Math.sign(y - b);
        const profit = net(spent, X, outcome);
        const bin = 3 * spent + outcome + 1;
        hist.set(bin, (hist.get(bin) || 0) + 1);
        bill += profit;
        rounds += turn;
        break;
      }
      if (a !== HOLD) h = tags[p];
      f = turn % period === 0 ? tags[bot] : NONE;
    }
  }
  return {
    win: win / n,
    draw: (n - win - loss) / n,
    loss: loss / n,
    mean: bill / n,
    rounds: rounds / n,
    forced: forced / n,
    refresh: reroll / n,
    hist: [...hist].map(([bin, count]) => {
      const outcome = (bin % 3) - 1;
      return [net(Math.floor(bin / 3), X, outcome), count / n, outcome];
    }),
  };
}
function net(spent, mult, result) {
  const percent = result > 0 ? Math.round(100 * mult) : result < 0 ? 60 : 100;
  const amount = ((100 - spent) * percent) / 100;
  assert(Number.isInteger(amount));
  return amount - 100;
}
// This ladder keeps original winnings. Tier changes only after settlement.
// A draw after a refresh costs credits but still leaves the tier unchanged.
function sequence(stats, games = 5) {
  let rows = new Map([[0, 1]]);
  for (let i = 0; i < games; i++) {
    const next = new Map();
    for (const [code, pr] of rows) {
      const tier = ((code % 10) + 10) % 10;
      const total = (code - tier) / 10;
      for (const [amount, p, delta] of stats[tier].hist) {
        const nt = Math.max(0, Math.min(stats.length - 1, tier + delta));
        const key = (total + amount) * 10 + nt;
        next.set(key, (next.get(key) || 0) + pr * p);
      }
    }
    rows = next;
  }
  let up = 0,
    mean = 0,
    mass = 0;
  for (const [code, p] of rows) {
    const profit = Math.floor(code / 10);
    if (profit > 0) up += p;
    mean += p * profit;
    mass += p;
  }
  assert(Math.abs(mass - 1) < 1e-8);
  return { up, mean };
}
export { choice, run };
if (import.meta.main) {
  const levels = [
    [23, 1.8],
    [24, 2],
    [25, 2.2],
    [26, 2.5],
    [27, 3],
  ];
  const bets = Number(process.argv[2] ?? 160000);
  assert(Number.isSafeInteger(bets) && bets > 0);
  const pct = (n) => (100 * n).toFixed(2) + "%";
  assert.equal(net(10, 2.2, 1), 98);
  assert.equal(net(10, 2.2, 0), -10);
  assert.equal(net(10, 2.2, -1), -46);
  assert.equal(effects(9, 4, W, K), 4 * 16 + 9);
  assert.equal(effects(9, 4, I, F), 4 * 16 + 4);
  assert.equal(effects(4, 2, F, I), 4 * 16 + 6);
  assert.equal(effects(1, 2, HOLD, G), 2 * 16 + 4);
  assert.equal(sequence([{ hist: [[0, 1, 0]] }]).up, 0);
  assert.equal(sequence([{ hist: [[-46, 1, -1]] }]).mean, -230);
  assert.equal(sequence([{ hist: [[-10, 1, 0]] }, { hist: [[100, 1, 1]] }], 2).mean, -20);
  assert.equal(sequence([{ hist: [[80, 1, 1]] }, { hist: [[-40, 1, -1]] }], 3).mean, 120);
  assert.equal(reply(0, K, S, false, 4, 1, 0), 2);
  assert.equal(reply(0, HOLD, S, false, 4, 1, 0), 1);
  for (const [name, type, mode] of [
    ["mild", "no", 0],
    ["hold", "no", 1],
    ["immediate", "auto", 1],
    ["situational", "tactics", 1],
  ]) {
    const stats = levels.map(([b, m]) => run(b, mode, bets, type, m));
    const seq = sequence(stats);
    console.log(name, "five tables from first tier", pct(seq.up), seq.mean.toFixed(2));
    console.table(
      stats.map((r, i) => ({
        bar: levels[i][0],
        mult: levels[i][1],
        win: pct(r.win),
        draw: pct(r.draw),
        net: r.mean.toFixed(2),
        cups: r.rounds.toFixed(2),
        forced: r.forced.toFixed(2),
        refresh: pct(r.refresh),
      })),
    );
  }
}
