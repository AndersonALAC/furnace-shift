// A benchmark of the shipped v0.2 game. A strategy may read the board and labels,
// never the RNG, hidden values or special identity of an unmarked glass.
import { initial, step, value, why, cost } from "./v2/game.js";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";

const slots = [0, 1, 2];
function press(s, id) {
  if (!step(s, id)) throw Error(s.phase + " rejected " + id);
}
function publicRank(s) {
  const pool = s.mix.slice();
  const base = slots.map((i) => {
    if (!s.known[i]) return undefined;
    const n = value(s, i) / s.mult - s.mods[i];
    pool.splice(pool.indexOf(n), 1);
    return n;
  });
  const mean = pool.reduce((t, v) => t + v, 0) / Math.max(1, pool.length);
  const scores = base.map((v, i) => ((v ?? mean) + s.mods[i]) * s.mult);
  return slots.slice().sort((a, b) => scores[a] - scores[b]);
}
function use(s, id, i) {
  const j = s.hand.indexOf(id);
  if (j < 0 || why(s, j)) return false;
  press(s, "card:" + j);
  if (s.target >= 0) press(s, "cup:" + i);
  return true;
}
function choose(s, profile) {
  if (profile === "blind") return 0; // exchangeability of the shuffled cups
  const one = profile === "one";
  if (profile === "lamp" || one) {
    if (
      use(
        s,
        "scan",
        s.known.findIndex((b) => !b),
      )
    )
      return publicRank(s)[0];
    if (profile === "lamp") return publicRank(s)[0];
    const [p, , b] = publicRank(s);
    use(s, "shield") || use(s, "drain") || use(s, "coil", b) || use(s, "vent");
    return p;
  }
  // Activate protection before cooling to respect the drunk threshold.
  use(s, "shield");
  while (use(s, "vent")) {}
  while (
    s.known.filter(Boolean).length < 2 &&
    use(
      s,
      "scan",
      s.known.findIndex((b) => !b),
    )
  ) {}
  const [p, f, b] = publicRank(s);
  use(s, "valve", f);
  while (use(s, "coil", b)) {}
  while (use(s, "drain")) {}
  return p;
}
export function seedAt(n) {
  let x = (n + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0 || 1;
}
export function benchmark(profile, count, first = 0) {
  const totals = { profile, count, win: 0, draw: 0, loss: 0, turns: 0, rerolls: 0 };
  for (let n = 0; n < count; n++) {
    const s = initial(seedAt(first + n), 0, profile === "hard");
    press(s, "start");
    while (!s.outcome) {
      if (s.turn > 500) throw Error("Unexpected long game");
      if (profile === "search") {
        while (s.coins >= cost(s) && s.changes < 5) {
          const scout = s.lit || s.hand.includes("scan") || s.hand.includes("vent");
          if (scout ? s.mix[2] - s.mix[0] >= 6 : s.mix[2] <= 5) break;
          press(s, "reroll");
          totals.rerolls++;
        }
      }
      press(s, "lock");
      press(s, "ready");
      const take = choose(s, profile);
      press(s, "pickup:" + take);
      press(s, "consume");
      press(s, "next");
      if (s.phase === "steam") press(s, "cool");
    }
    totals[s.outcome]++;
    totals.turns += s.turn;
  }
  return {
    ...totals,
    decisive: totals.win / (totals.win + totals.loss),
    evenNet: (totals.win - totals.loss) / count,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = Number(process.argv[2] || 100000);
  const out = [];
  for (const name of ["blind", "lamp", "one", "chain", "search", "hard"]) {
    const row = benchmark(name, n);
    console.log(JSON.stringify(row));
    out.push(row);
  }
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(out, null, 2) + "\n");
}
