// Exercise the production table without the renderer or a DRG wallet.
// The player may remember the offer, see checked cups and use actual hand
// entries. The hidden permutation, rival priority and RNG seed are never
// inputs to a decision. This is a reproducible smoke test, not player odds.
import assert from "node:assert/strict";
import { BEERS, TIERS, ACTIVE_CARDS, RULES } from "../../js/balance.js";
import { initial, step, open, canPlay, canRefresh, validGame, shell, label } from "../../js/game.js";
import { factor, alcohol } from "../../js/duel.js";
const fights = Number(process.argv.slice(2).find((n) => n !== "--verify") ?? 100);
assert.ok(Number.isInteger(fights) && fights > 0);
const verify = process.argv.includes("--verify");
const seen = new Set(),
  encountered = new Set(),
  phases = new Set();
const price = {
  check: 5,
  two: 1,
  calm: 8,
  bless: 7,
  flip: 3,
  kiss: 6,
  bell: 6,
  break: 8,
  dope: 6,
  reset: 4,
  liver: 5,
  drunk: -1,
};
const findMin = (items, score) => items.reduce((a, b) => (score(a) <= score(b) ? a : b));
function visibleChoices(s) {
  // Remove publicly revealed drinks from the multiset of all three bottles.
  const rest = s.offer.slice();
  for (const c of s.cups)
    if (c.known) {
      const i = rest.indexOf(c.id);
      if (i >= 0) rest.splice(i, 1);
    }
  const average = rest.reduce((a, b) => a + alcohol(s, b), 0) / Math.max(1, rest.length);
  return s.cups
    .map((c, i) => ({
      i,
      value: c.known ? c.value : average,
      known: c.known,
      skill: c.known ? BEERS[c.id].card : "",
    }))
    .filter((c) => !s.taken.includes(c.i));
}
function decide(s) {
  switch (s.phase) {
    case "mix": {
      const special = s.offer.filter((k) => BEERS[k].card);
      const hazards = s.offer.filter((k) => alcohol(s, k) >= 5);
      if (s.changes === 0 && (!special.length || hazards.length === 3)) return "order";
      return "lock";
    }
    case "proposal":
      if (
        s.proposal.some((k) => ["astra", "decree", "last", "favor", "fog", "blind", "sudden"].includes(k)) &&
        canRefresh(s, "force")
      )
        return "force";
      return "accept";
    case "discard":
      return (
        "discard:" +
        findMin(
          s.hand.map((_, i) => i),
          (i) => price[s.hand[i].id],
        )
      );
    case "play":
      break;
    default:
      return {
        accepted: "serve",
        pour: "ready",
        draw: "collect",
        coin: "land",
        reveal: "next",
        second: "again",
        held: "consume",
      }[s.phase];
  }
  const views = visibleChoices(s);
  const lowest = findMin(views, (c) => c.value * factor(s) - (price[c.skill] ?? 0) * 0.22);
  const highest = findMin(views, (c) => -c.value);
  const unknown = views.filter((c) => !c.known);
  if (s.target >= 0) {
    const id = s.hand[s.target].id;
    const choice =
      id === "check"
        ? unknown[0]
        : id === "bless"
          ? highest
          : id === "break"
            ? lowest
            : unknown[0] || highest;
    return "apply:" + choice.i;
  }
  const used = (id) => s.hand.findIndex((c, i) => !c.hidden && c.id === id && canPlay(s, i));
  const wish = [];
  if (unknown.length >= 2 || (unknown.length && s.hand.length >= 4)) wish.push("check");
  if (highest.value >= 4 && s.you + lowest.value < s.cap) wish.push("bless");
  if (s.you + lowest.value * factor(s) >= s.cap - 2) wish.push("kiss", "calm", "break", "flip");
  if (s.you >= 12 && s.hand.length >= 3) wish.push("calm");
  wish.push("dope", "bell");
  if (lowest.value >= 3) wish.push("break", "flip");
  if (s.hand.length >= 3 && s.hand.some((c) => !c.hidden && c.id === "two")) wish.push("reset");
  for (const id of wish) {
    const i = used(id);
    if (i >= 0) return "use:" + i;
  }
  return "pickup:" + lowest.i;
}
function coverage(s) {
  if (s.phase !== "play")
    return {
      mix: "lock",
      proposal: "accept",
      accepted: "serve",
      pour: "ready",
      draw: "collect",
      discard: "discard:0",
      coin: "land",
      reveal: "next",
      second: "again",
      held: "consume",
    }[s.phase];
  if (s.target >= 0)
    return (
      "apply:" +
      s.cups.findIndex((cup, k) => !s.taken.includes(k) && (s.hand[s.target].id !== "check" || !cup.known))
    );
  const f = s.hand.findIndex((_, i) => canPlay(s, i));
  return f !== -1 ? "use:" + f : "pickup:" + s.cups.findIndex((_, i) => !s.taken.includes(i));
}
let actions = 0,
  turns = 0;
function act(s, id) {
  if (!step(s, id)) throw Error("rejected " + id + " at " + s.phase);
  if (verify) assert.ok(validGame(s), id + " produced an invalid " + s.phase);
  phases.add(s.phase);
  actions++;
  if (s.phase === "mix") {
    turns++;
    s.rules.forEach((k) => encountered.add(k));
    assert.equal(s.cups.length, 0);
  }
  if (s.phase === "pour")
    for (let i = 0; i < 3; i++) {
      assert.equal(shell(s, i), "unknown");
      assert.equal(label(s, i), "?");
    }
  if (s.lastCard) seen.add(s.lastCard);
}
function campaign(level, policy, amount) {
  const s = initial(234334 * level);
  let wins = 0,
    retries = 0,
    net = 0;
  const start = turns;
  for (let i = 0; i < amount; i++) {
    Object.assign(s, initial(s.seed), { tier: level, highest: level });
    act(s, "start:100");
    for (let k = 0; open(s) && k < 3000; k++) act(s, policy(s));
    assert.ok(!open(s), "stuck at stage " + level);
    wins += Number(s.outcome === "win");
    retries += s.draws;
    net += s.paid - 100;
  }
  return {
    level,
    cap: TIERS[level - 1].player,
    limit: TIERS[level - 1].limit,
    percent: +((wins / amount) * 100).toFixed(1),
    turns: +((turns - start) / amount).toFixed(2),
    retries,
    net: +(net / amount).toFixed(1),
  };
}
for (let i = 1; i <= 99; i++) campaign(i, coverage, 10);
assert.equal(encountered.size, Object.keys(RULES).length);
assert.equal(seen.size, ACTIVE_CARDS.length);
console.log({
  fights: 990,
  actions,
  turns,
  rules: encountered.size,
  cards: seen.size,
  phases: [...phases].length,
});
const levels = [1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 85, 99];
console.table(levels.map((i) => campaign(i, decide, fights)));
