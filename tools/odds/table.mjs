// Offline wager proposal. No access to the game or its save files.
// Keep this sandbox separate from the released v0.2.0 mod.
import { RULES } from "./v2/balance.js";

export const BREWS = RULES.specials.map(({ id, name, n }) => ({ id, name, n }));
export const BLENDS = RULES.blends;
export const CARDS = ["跳过", "矿灯", "增压线圈", "冷却剂", "旁通阀", "隔热层", "排气扇"];
export const STAKES = Object.freeze([0, 100, 300, 500]);
export const TABLE = Object.freeze({
  you: 15,
  bot: 16,
  rounds: 10,
  heat: 8,
  charges: 3,
  cardSlots: 2,
  fee: 1,
  cap: 9,
  coil: 2,
  shield: 2,
  trigger: 2,
  tier: Object.freeze([40, 30]),
  win: 100,
  loss: 100,
  boost: 1,
  fresh: true,
  effective: true,
  minimum: Object.freeze([0, 0, 0, 1, 0, 0, 0]),
});
export const policyNames = {
  blind: "盲拿",
  auto: "见牌就用",
  simple: "按口诀打牌",
  pace: "看杯值打牌",
  duel: "规划胜负",
  cash: "规划收益",
};
export function validate(c) {
  for (const k of [
    "you",
    "bot",
    "rounds",
    "heat",
    "charges",
    "cardSlots",
    "fee",
    "cap",
    "coil",
    "shield",
    "trigger",
    "win",
    "loss",
    "boost",
  ]) {
    if (!Number.isSafeInteger(c[k]) || c[k] < 0) throw Error("Invalid " + k);
  }
  if (
    !c.you ||
    !c.bot ||
    !c.heat ||
    !c.rounds ||
    c.loss > 100 ||
    ![1, 2].includes(c.cardSlots) ||
    c.tier.length !== 2 ||
    !c.tier.every((n) => Number.isSafeInteger(n) && n >= 0) ||
    c.minimum.length !== 7
  )
    throw Error("Invalid table");
  return c;
}
export const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
export const LAMP = 1,
  COIL = 2,
  DRAIN = 3,
  VALVE = 4,
  SHIELD = 5,
  FAN = 6;
// A human-readable strategy, based only on the public menu and the two scores.
// It always releases pressure, so the values on this menu are unboosted.
export function simpleCard(c, values, hand, y, b) {
  const high = Math.max(...values);
  if (high < 5) return 0;
  if (high - Math.min(...values) >= 4 && hand.includes(LAMP)) return LAMP;
  if (high === 9 && y + high >= c.you && b + high < c.bot && hand.includes(VALVE)) return VALVE;
  return [SHIELD, FAN, DRAIN, COIL].find((i) => hand.includes(i)) || 0;
}
export function pairs(ids, slots) {
  if (slots === 1 || ids.length < 2) return ids.map((i) => [i]);
  return ids.flatMap((i, k) => ids.slice(k + 1).map((j) => [i, j]));
}
export function allowed(c, card, y, h) {
  return y >= c.minimum[card] && (card !== FAN || h >= 4);
}
// The three arguments are original values, before the open round modifier.
// This returns the increment (positive cap including specials) before flooring totals at zero.
export function delta(c, special, hot, card, p, b, f, marked = -1) {
  const add = hot ? c.boost : 0;
  const cup = (n, i) => Math.min(c.cap, n + add + (card === COIL && marked === i ? c.coil : 0));
  let you = cup(p, 0),
    bot = cup(b, 1),
    heat = cup(f, 2),
    reset = false;
  const effect = card === SHIELD ? you >= 5 : card === COIL ? marked === 1 && b + add < c.cap : card !== 0;
  if (card === LAMP) you += c.fee;
  if (card === DRAIN) {
    you -= 1;
    heat += 2;
  }
  if (card === FAN) you -= 1;
  if (card === SHIELD && you >= 5) you -= c.shield;
  if (p === special.n || b === special.n) {
    switch (special.id) {
      case "ember":
        heat += 4;
        break;
      case "frost":
        heat -= 3;
        break;
      case "spark":
        if (p === special.n) bot += 2;
        else you += 2;
        break;
      case "cobalt":
        reset = true;
        break;
      case "rift":
        you -= 2;
        bot -= 2;
        break;
    }
  }
  return { you: Math.min(you, c.cap), bot: Math.min(bot, c.cap), heat, reset, effect };
}
// Each card can be chosen BEFORE the observation. Only the lamp splits a hand
// into three observable cases. Each choice inside a case must work on all hidden permutations.
export function plan(c, special, blend, hot, card) {
  const vals = [...blend, special.n],
    cmp = (n) => Math.min(c.cap, n + (hot ? c.boost : 0));
  const apply = (i, j, k, mark) => delta(c, special, hot, card, vals[i], vals[j], vals[k], mark);
  if (card === LAMP) {
    return [0, 1, 2].map((i) => {
      const other = [0, 1, 2].filter((k) => k !== i);
      const light = 2 * cmp(vals[i]),
        dark = cmp(vals[other[0]]) + cmp(vals[other[1]]);
      const takeOpen = [],
        takeDark = [];
      for (const j of other) {
        const k = 3 - i - j;
        takeOpen.push(apply(i, j, k));
        // Lloyd chooses before the player reveals the swallowed cup.
        if (light <= dark) takeDark.push(apply(j, i, k));
        if (light >= dark) takeDark.push(apply(j, k, i));
      }
      return [takeOpen, takeDark];
    });
  }
  if (card === COIL) {
    // Lloyd treats unobserved cups as exchangeable, including a marked dark cup.
    return [
      [
        ORDERS.map(([i, j, k]) => apply(i, j, k, 0)),
        ORDERS.flatMap(([i, j, k]) => [apply(i, j, k, 1), apply(i, j, k, 2)]),
      ],
    ];
  }
  const orders = card === VALVE ? ORDERS.filter(([, , k]) => vals[k] === Math.max(...vals)) : ORDERS;
  return [[orders.map(([i, j, k]) => apply(i, j, k))]];
}
export function result(c, y, b, turn) {
  if (y >= c.you) return b >= c.bot ? "draw" : "loss";
  if (b >= c.bot) return "win";
  return turn >= c.rounds ? "draw" : "";
}
export function tipped(c, card, dy, db, effect) {
  return card !== 0 && (!c.effective || effect) && db - dy >= c.trigger;
}
// Amounts per 100. An optional tip is awarded once per qualifying round only.
export function net(c, outcome, lights) {
  if (!["win", "loss", "draw"].includes(outcome) || !Number.isInteger(lights) || lights < 0)
    throw Error("Unresolved bet");
  return (
    (outcome === "win" ? c.win : outcome === "loss" ? -c.loss : 0) +
    (lights > 0 ? c.tier[0] : 0) +
    (lights > 1 ? c.tier[1] : 0)
  );
}
export function settle(c, stake, outcome, lights) {
  if (!STAKES.includes(stake)) throw Error("Invalid stake");
  const profit = net(c, outcome, lights) * (stake / 100) || 0;
  if (!Number.isSafeInteger(stake + profit) || stake + profit < 0) throw Error("Invalid payout");
  return { reserved: stake, returned: stake + profit, profit };
}
