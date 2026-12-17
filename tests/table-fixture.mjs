import assert from "node:assert/strict";
import { initial, step, validGame } from "../js/game.js";
import { card, alcohol } from "../js/duel.js";

export const go = (s, ...ids) => {
  for (const id of ids) {
    assert.ok(step(s, id), id + " @" + s.phase);
    assert.equal(validGame(s), true, "invalid state after " + id + " @" + s.phase);
  }
  return s;
};
export function table({
  seed = 906071,
  level = 1,
  stake = 0,
  phase = "play",
  offer,
  hand,
  you = 0,
  bot = 0,
  rules = [],
  turn = 1,
  progress = 0,
  coins = 0,
  astra = 0,
} = {}) {
  const s = initial(seed);
  s.tier = s.highest = level;
  go(s, "start:" + stake);
  Object.assign(s, { you, bot, rules, turn, progress, coins, astra });
  if (hand) s.hand = hand.map((c) => (typeof c === "string" ? card(c) : c));
  if (offer) s.offer = offer.slice();
  if (phase === "mix") return s;
  go(s, "lock");
  if (offer) {
    s.cups = offer.map((id) => ({ id, value: alcohol(s, id), known: false }));
    s.priority = [0, 1, 2];
  }
  if (phase === "pour") return s;
  return go(s, "ready");
}
export const drink = (s, i = 0) => go(s, "pickup:" + i, "consume");
export const pick = (s, ...ids) => go(s, ...ids.flatMap((x) => ["use:0", "apply:" + x]));
export const opening = (s) => go(s, "start:0", "lock", "ready");
