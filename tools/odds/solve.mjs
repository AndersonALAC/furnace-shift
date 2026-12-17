import {
  TABLE,
  BREWS,
  BLENDS,
  CARDS,
  FAN,
  LAMP,
  COIL,
  simpleCard,
  allowed,
  pairs,
  plan,
  validate,
  policyNames,
  net,
  tipped,
} from "./table.mjs";
const W = 0,
  D = 3,
  L = 6,
  N = 9,
  A = 10,
  BINS = 11;
const v = () => new Float64Array(BINS);
const finish = (i) => {
  const a = v();
  a[i] = 1;
  return a;
};
const WIN = finish(W),
  DRAW = finish(D),
  LOSS = finish(L);
const count = (a, i) => a[i] + a[i + 1] + a[i + 2];
function add(a, b, p = 1, light = false) {
  if (!light) {
    for (let i = 0; i < BINS; i++) a[i] += b[i] * p;
    return;
  }
  for (let i = 0; i < 9; i += 3) {
    a[i + 1] += p * b[i];
    a[i + 2] += p * (b[i + 1] + b[i + 2]);
  }
  a[N] += p * b[N];
  a[A] += p * b[A];
}
export function describe(a, c = TABLE) {
  const win = count(a, W),
    loss = count(a, L),
    draw = count(a, D);
  if (Math.abs(win + loss + draw - 1) > 1e-8) throw Error("Incomplete result");
  const first = 1 - a[0] - a[3] - a[6],
    second = a[2] + a[5] + a[8];
  const gain = win * c.win - loss * c.loss + first * c.tier[0] + second * c.tier[1];
  return {
    win,
    draw,
    loss,
    decisive: win + loss > 0 ? win / (win + loss) : null,
    first,
    second,
    gain,
    turns: a[N],
    plays: a[A],
    joint: Array.from(a.slice(0, 9)),
  };
}
export function distribution(joint, c = TABLE) {
  const m = new Map();
  for (const [i, prob] of joint.entries()) {
    const coins = net(c, ["win", "draw", "loss"][Math.floor(i / 3)], i % 3);
    m.set(coins, (m.get(coins) || 0) + prob);
  }
  return m;
}
export function series(joint, c = TABLE, ns = [1, 5, 10]) {
  const base = distribution(joint, c);
  const gain = Array.from(base).reduce((a, [k, p]) => a + k * p, 0);
  const variance = Array.from(base).reduce((a, [k, p]) => a + (k - gain) ** 2 * p, 0);
  const rows = {};
  let run = new Map([[0, 1]]);
  for (let i = 1; i <= Math.max(...ns); i++) {
    const next = new Map();
    for (const [x, a] of run) for (const [y, b] of base) next.set(x + y, (next.get(x + y) || 0) + a * b);
    run = next;
    if (!ns.includes(i)) continue;
    const sorted = Array.from(run).sort((a, b) => a[0] - b[0]);
    function quantile(q) {
      let cdf = 0;
      for (const [k, p] of sorted) {
        cdf += p;
        if (cdf >= q - 1e-10) return k;
      }
    }
    const up = sorted.filter(([k]) => k > 0).reduce((s, [, p]) => s + p, 0);
    rows[i] = {
      up,
      flat: run.get(0) || 0,
      mean: gain * i,
      sd: Math.sqrt(i * variance),
      p10: quantile(0.1),
      median: quantile(0.5),
      p90: quantile(0.9),
    };
  }
  return rows;
}
const handsByType = (c) =>
  Array.from({ length: 128 }, (_, mask) => {
    const eligible = CARDS.map((_, i) => i).filter((i) => i > 0 && (mask >> i) & 1);
    const all = pairs(eligible, c.cardSlots);
    return all.length ? all : [[]];
  });
// Enumerate a finite-horizon game of imperfect information. States are public
// at the start of a round. Cups and cards are independently redrawn per round.
function oneBrew(c, brew, policy) {
  const { you: Y, bot: B, heat: H, charges: K, rounds: T } = c;
  const simple = policy === "simple",
    greedy = policy === "pace",
    cash = policy === "cash",
    auto = policy === "auto",
    blind = policy === "blind";
  const sets = handsByType(c);
  const offers = [false, true].map((hot) =>
    BLENDS.map((pair) => CARDS.map((_, card) => plan(c, brew, pair, hot, card))),
  );
  const memo = new Map();
  const score = (a, hits) => {
    const gap = count(a, W) - count(a, L);
    if (!cash) return gap;
    let val = count(a, W) * c.win - count(a, L) * c.loss;
    if (hits < 2) {
      val += c.tier[hits] * (a[1] + a[2] + a[4] + a[5] + a[7] + a[8]);
      if (!hits) val += c.tier[1] * (a[2] + a[5] + a[8]);
    }
    return val;
  };
  function play(y, b, h, hot, turn, left, hits) {
    const key = (((((turn * Y + y) * B + b) * H + h) * 2 + hot) * (K + 1) + left) * 3 + hits;
    const prior = memo.get(key);
    if (prior) return prior;
    const a = v();
    memo.set(key, a);
    let mask = 0;
    if (left > 0) for (let j = 1; j <= 6; j++) if (allowed(c, j, y, h)) mask |= 1 << j;
    const hands = sets[!mask ? 0 : c.fresh ? mask : 126];
    const deals = offers[hot];
    const weight = 1 / (hands.length * deals.length);
    const outcome = Array(7),
      rank = Array(7);
    for (const [ix, deal] of deals.entries()) {
      const values = [...BLENDS[ix], brew.n];
      for (let card = 0; card <= 6; card++) {
        if (card > 0 && !(mask & (1 << card))) continue;
        const info = deal[card],
          spent = Number(card !== 0),
          rem = left - spent;
        const baseHeat = card === FAN ? h - 4 : h;
        const subtotal = v();
        let actionScore = 0;
        for (const [spot, choices] of info.entries()) {
          let choice = null,
            choiceScore = -Infinity;
          for (let id = 0; id < choices.length; id++) {
            // A non-strategic user picks any glass. Mark a glass other than their own.
            if (simple && card === LAMP && id !== Number(values[spot] > 4)) continue;
            if ((simple || auto) && card === COIL && id === 0) continue;
            const list = choices[id],
              p = 1 / list.length;
            const cum = v();
            let localScore = 0;
            for (const item of list) {
              const ny = Math.max(0, y + item.you),
                nb = Math.max(0, b + item.bot);
              const nh = item.reset ? 0 : Math.max(0, baseHeat + item.heat);
              const light = tipped(c, card, ny - y, nb - b, item.effect);
              const got = cash ? Math.min(2, hits + Number(light)) : 0;
              let result;
              if (ny >= Y) result = nb >= B ? DRAW : LOSS;
              else if (nb >= B) result = WIN;
              else if (turn >= T) result = DRAW;
              else if (nh >= H) {
                result = play(ny, nb, 0, 0, turn + 1, rem, got);
                if (!simple && !greedy && !auto && !blind) {
                  const over = play(ny, nb, 0, 1, turn + 1, rem, got);
                  if (score(over, got) > score(result, got) + 1e-10) result = over;
                }
              } else result = play(ny, nb, nh, 0, turn + 1, rem, got);
              add(cum, result, p, light);
              if (greedy) {
                const stock = Math.min(rem, Math.ceil(Math.min(Y - ny, B - nb) / 4));
                const edge = (Y - ny - (B - nb) + stock) / 10;
                localScore +=
                  p *
                  (result === WIN
                    ? 1
                    : result === LOSS
                      ? -1
                      : result === DRAW
                        ? 0
                        : Math.min(0.95, Math.max(-0.95, edge)));
              }
            }
            const q = greedy ? localScore : score(cum, hits);
            if (q > choiceScore + 1e-10) {
              choice = cum;
              choiceScore = q;
            }
            if (auto) break;
          }
          add(subtotal, choice, 1 / info.length);
          actionScore += choiceScore / info.length;
        }
        subtotal[A] += spent;
        outcome[card] = subtotal;
        rank[card] = actionScore;
      }
      for (const set of hands) {
        if (simple) {
          const id = simpleCard(
            c,
            values,
            set.filter((i) => mask & (1 << i)),
            y,
            b,
          );
          add(a, outcome[id], weight);
          continue;
        }
        if (auto) {
          const usable = set.filter((i) => mask & (1 << i));
          if (!usable.length) add(a, outcome[0], weight);
          else for (const i of usable) add(a, outcome[i], weight / usable.length);
          continue;
        }
        let best = 0;
        for (const i of set) if (mask & (1 << i) && rank[i] > rank[best] + 1e-10) best = i;
        add(a, outcome[best], weight);
      }
    }
    a[N]++;
    return a;
  }
  const start = play(0, 0, 0, 0, 1, blind ? 0 : K, 0);
  return start;
}
export function solve(settings = {}, policy = "cash") {
  if (!Object.hasOwn(policyNames, policy)) throw Error("Unknown policy");
  const c = validate({ ...TABLE, ...settings });
  const total = v();
  const brews = BREWS.map((beer) => {
    const x = oneBrew(c, beer, policy);
    add(total, x, 1 / BREWS.length);
    return { brew: beer.name, ...describe(x, c) };
  });
  const stats = describe(total, c);
  return { policy, ...stats, brews, series: series(stats.joint, c) };
}
