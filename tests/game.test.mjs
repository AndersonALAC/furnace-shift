import test from "node:test";
import assert from "node:assert/strict";
import {
  BEERS,
  DECK,
  PLAYER,
  STAKES,
  TIERS,
  HAND_LIMIT,
  INITIAL_HAND,
  ACTIVE_CARDS,
  CARD_BEER,
  COIN_SPEED,
  SPECIAL_CHANCE,
} from "../js/balance.js";
import {
  initial,
  step,
  canRefresh,
  canPlay,
  visible,
  label,
  shell,
  physical,
  result,
  snapshot,
  validGame,
  returnsFor,
  current,
} from "../js/game.js";
import {
  bonus,
  mix,
  alcohol,
  baseCard,
  cardLevel,
  threshold,
  card,
  mixtureCost,
  ruleCost,
  compatible,
  activate,
  mask,
} from "../js/duel.js";
import { go, table, drink, pick } from "./table-fixture.mjs";
const offer = ["weak", "strong", "weak"];
const ids = (s) => s.hand.map((c) => c.id);
const hidden = (s) => {
  assert.deepEqual(
    [0, 1, 2].map((i) => label(s, i)),
    ["?", "?", "?"],
  );
  assert.deepEqual(
    [0, 1, 2].map((i) => shell(s, i)),
    Array(3).fill("unknown"),
  );
  assert.ok(s.cups.every((_, i) => !visible(s, i) && physical(s, i)));
};
const reject = (s, ...actions) => {
  for (const a of actions) {
    const before = structuredClone(s);
    assert.equal(step(s, a), false, a);
    assert.deepEqual(s, before);
  }
};
test("seven different stock special glasses map bijectively to the seven exclusive cards", () => {
  assert.equal(DECK.length, 7);
  assert.equal(Object.keys(BEERS).length, 13);
  for (const k of ["glass", "held", "icon"]) {
    assert.equal(BEERS.unknown[k], BEERS.astra[k]);
    assert.match(BEERS.unknown[k], /RandoWeisser/);
    assert.equal(new Set(Object.values(BEERS).map((b) => b[k])).size, 12);
    assert.equal(new Set(DECK.map((id) => BEERS[id][k])).size, 7);
  }
  assert.deepEqual(DECK.map((id) => BEERS[id].card).sort(), ACTIVE_CARDS.slice(3).sort());
  assert.deepEqual(DECK.map((id) => BEERS[id].abv).sort(), [1, 1, 1, 5, 5, 5, 5]);
  for (const id of DECK) {
    const b = BEERS[id];
    assert.equal(CARD_BEER[b.card], id);
    assert.match(b.icon, /^\/Game\/GameElements\/Bar\/Assets\/Icons_\w+_Label$/);
    assert.match(b.glass, /^BP_BarGlass_\w+$/);
    assert.doesNotMatch(b.glass, /Generic|Leaflover/);
    assert.match(b.held, /^ITM_BarGlass_Item_\w+$/);
    const s = table({ offer: [id, "weak", "weak"], hand: ["check"], you: 1 });
    hidden(s);
    pick(s, 0);
    assert.equal(shell(s, 0), id);
    assert.deepEqual(ids(s), []);
    drink(s);
    assert.deepEqual(ids(s), []);
    go(s, "next");
    assert.deepEqual(ids(s), [b.card]);
    assert.deepEqual(s.drawn, [b.card]);
    go(s, "collect");
    assert.equal(s.phase, "mix");
    assert.deepEqual(ids(s), [b.card]);
  }
});
test("an offer is mandatory even on turn one, only lock pays the preview and neither order nor lock leaks a cup", () => {
  const s = table({ phase: "mix", coins: 16 });
  assert.equal(s.cups.length, 0);
  assert.equal(s.offer.length, 3);
  assert.deepEqual(s.priority, []);
  reject(s, "ready", "consume", "use:0", "pickup:1", "force", "order:0", "lock:0", "start:0");
  assert.equal(mixtureCost(s), 0);
  const seed = s.seed;
  go(s, "order");
  assert.notEqual(s.seed, seed);
  assert.equal(s.coins, 16);
  assert.equal(mixtureCost(s), 5);
  go(s, "order", "order");
  assert.equal(s.coins, 1);
  assert.equal(mixtureCost(s), 15);
  assert.equal(canRefresh(s, "order"), false);
  reject(s, "order");
  s.offer = ["strong", "weak", "strong"];
  assert.deepEqual(bonus(s), { base: 11, multiplier: 1.5, special: 0, raw: 16, total: 16 });
  go(s, "lock");
  assert.equal(s.coins, 17);
  hidden(s);
  reject(s, "lock", "order", "pickup:0");
  go(s, "ready");
  hidden(s);
  assert.deepEqual(ids(s), INITIAL_HAND);
  reject(s, "lock", "order", "use:0", "use:2", "use:3", "apply:0");
  const i = s.cups.findIndex((c) => c.id === "weak");
  go(s, "pickup:" + i);
  assert.equal(snapshot(s).phase, "play");
  assert.equal(s.phase, "held");
  reject(s, "use:0", "pickup:0");
  go(s, "putback");
  hidden(s);
  drink(s, i);
  assert.equal(s.phase, "reveal");
  assert.deepEqual(ids(s), INITIAL_HAND);
  go(s, "next");
  assert.equal(s.phase, "draw");
  assert.equal(s.drawn.length, 1);
  go(s, "collect");
  assert.equal(s.phase, "mix");
  assert.equal(s.changes, 0);
  assert.equal(s.cups.length, 0);
  reject(s, "ready", "pickup:1");
  go(s, "lock", "ready");
  hidden(s);
  assert.equal(s.turn, 2);
});
test("every cup can move to every position and rule-free deals follow the 45/45/5/5 recipe", () => {
  const s = initial(984723);
  const counts = [0, 0, 0, 0];
  let exclusive = 0;
  for (let j = 0; j < 40000; j++) {
    mix(s);
    counts[s.offer.filter((id) => alcohol(s, id) === 5).length]++;
    exclusive += s.offer.filter((id) => BEERS[id].card).length;
    assert.ok(s.offer.every((k) => ["strong", "weak", ...DECK].includes(k)));
  }
  counts.forEach((n, i) => assert.ok(Math.abs(n / 40000 - [0.05, 0.45, 0.45, 0.05][i]) < 0.01));
  assert.ok(Math.abs(exclusive / 120000 - SPECIAL_CHANCE) < 0.01);
  const permutations = new Set();
  for (let seed = 1; seed <= 100; seed++)
    permutations.add(
      go(table({ seed, phase: "mix", offer: ["weak", "worm", "ice"] }), "lock")
        .cups.map((c) => c.id)
        .join(),
    );
  assert.equal(permutations.size, 6);
});
test("unseen checks never change priority or ABV, a second inspection cannot spend a card on a known glass", () => {
  const s = table({ offer, hand: ["check", "check"], you: 1 });
  const a = structuredClone(s);
  go(s, "use:0");
  assert.equal(s.hand.length, 2);
  reject(s, "pickup:0", "apply:3");
  go(s, "cancel");
  hidden(s);
  pick(s, 1);
  assert.deepEqual(
    s.cups.map((c) => c.known),
    [false, true, false],
  );
  assert.equal(label(s, 1), "5");
  go(s, "use:0");
  reject(s, "apply:1");
  go(s, "cancel");
  assert.equal(s.you, 1);
  drink(a);
  drink(s);
  assert.deepEqual(s.report, a.report);
  assert.equal(s.bot, a.bot);
  const high = table({ level: 50, you: 40, hand: ["check"], offer });
  high.seed = 1;
  pick(high, 1);
  assert.equal(high.cups.filter((c) => c.known).length, 2);
});
test("each ordinary cup independently draws 70/20/10 and existing two or calm cards reduce duplicates", () => {
  const s = initial(151234);
  function sample(hand) {
    s.hand = hand.map((id) => card(id));
    const c = { check: 0, two: 0, calm: 0 };
    for (let i = 0; i < 50000; i++) c[baseCard(s)]++;
    return Object.values(c).map((n) => n / 50000);
  }
  const empty = sample([]);
  empty.forEach((n, i) => assert.ok(Math.abs(n - [0.7, 0.2, 0.1][i]) < 0.01));
  const held = sample(["two", "calm"]);
  assert.ok(held[1] < 0.165 && held[2] < 0.084);
  assert.ok(sample(["two", "two"])[1] < held[1]);
});
test("all 40 level gates are evaluated at play, including moving kiss and fog thresholds", () => {
  const s = table({ level: 50 });
  const base = {
    check: 1,
    two: 2,
    calm: 2,
    bless: 10,
    bell: 10,
    break: 2,
    dope: 1,
    flip: 2,
    kiss: s.cap - 4,
    reset: 2,
  };
  for (const id of ACTIVE_CARDS)
    for (let n = 1; n <= 4; n++) {
      const v = base[id] + (n - 1) * (id === "kiss" ? 1 : 12);
      s.rules = [];
      s.you = v;
      assert.equal(threshold(s, id, n), v);
      assert.equal(cardLevel(s, id), n);
      s.you--;
      assert.equal(cardLevel(s, id), n - 1);
      s.rules = ["fog"];
      assert.equal(threshold(s, id, n), v + 20);
    }
  const c = table({ hand: ["calm", "check", "kiss"], you: 14 });
  assert.equal(cardLevel(c, "check"), 2);
  go(c, "use:0");
  assert.deepEqual([c.you, c.cap, c.cooldowns], [6, 15, 1]);
  assert.equal(cardLevel(c, "check"), 1);
  assert.equal(threshold(c, "kiss"), 11);
});
test("all four last cards end play, double requires two distinct physical drinks and keeps the third for the opponent", () => {
  const s = table({ level: 50, offer: ["worm", "giant", "ice"], hand: ["two", "check"], you: 5 });
  go(s, "use:0");
  reject(s, "use:0");
  drink(s);
  assert.equal(s.phase, "second");
  reject(s, "use:0", "pickup:0", "consume");
  go(s, "again");
  reject(s, "pickup:0", "use:0");
  drink(s, 1);
  assert.deepEqual(s.report.own, [0, 1]);
  assert.deepEqual(s.report.rival, [2]);
  assert.equal(s.you, 11);
  assert.equal(s.bot, 1);
  go(s, "next");
  assert.deepEqual(ids(s), ["check", "flip", "dope"]);
  const half = table({ level: 50, offer, hand: ["two"], you: 38 });
  half.seed = 1;
  go(half, "use:0");
  drink(half);
  go(half, "again");
  drink(half, 1);
  assert.equal(half.you, 41);
  for (const ok of [true, false]) {
    const b = table({ level: 60, offer, hand: ["bell", "calm"], you: ok ? 46 : 10 });
    b.seed = 12345;
    go(b, "use:0");
    reject(b, "use:0");
    drink(b);
    assert.equal(b.both, ok);
    assert.equal(b.progress, ok ? 2 : 1);
    assert.deepEqual(b.report.rival, ok ? [1, 2] : [1]);
  }
});
test("a broken cup cannot be selected by either player and check rewards wait until draw", () => {
  for (const [you, n] of [
    [2, 0],
    [14, 1],
    [26, 1],
    [38, 2],
  ]) {
    const s = table({ level: 50, you, offer, hand: ["break", "calm"] });
    s.seed = 1;
    pick(s, 0);
    assert.equal(s.phase, "reveal");
    assert.deepEqual(s.report.own, []);
    assert.deepEqual(s.report.rival, [1]);
    assert.equal(s.you, you);
    assert.equal(s.bot, 5);
    assert.equal(s.broken, 0);
    assert.equal(physical(s, 0), false);
    assert.deepEqual(ids(s), ["calm"]);
    reject(s, "pickup:0", "use:0");
    go(s, "next");
    assert.deepEqual(s.drawn, Array(n).fill("check"));
  }
});
test("kiss copies only this turn's increase to the opponent, then clears after drawing and leaves 0…3 checks", () => {
  for (let n = 0; n < 4; n++) {
    const s = table({
      level: 16,
      you: TIERS[15].player - 4 + n,
      offer: ["flint", "weak", "ice"],
      hand: ["kiss", "check"],
    });
    go(s, "use:0");
    reject(s, "use:0");
    drink(s);
    assert.deepEqual(s.report.delta, [0, 6]);
    assert.deepEqual(ids(s), ["check"]);
    go(s, "next");
    assert.deepEqual(ids(s), Array(n).fill("check"));
  }
});
test("bless stacks to 99, flipping creates known water or spirit and a MAX reset owes a check", () => {
  const s = table({ level: 60, you: 46, offer, hand: ["check", "bless", "bless", "bless"] });
  pick(s, 1, 1);
  assert.equal(label(s, 1), "25");
  pick(s, 1, 1);
  assert.equal(label(s, 1), "99");
  assert.equal(s.you, 46);
  assert.deepEqual(COIN_SPEED, [1, 0.5, 0.25, 0.1]);
  for (let side = 0; side < 2; side++) {
    const c = table({ offer, hand: ["flip"], you: 5 });
    pick(c, 0);
    assert.equal(c.phase, "coin");
    reject(c, "use:0", "pickup:0");
    go(c, "stop:" + side);
    assert.equal(label(c, 0), side ? "9" : "-3");
    assert.equal(shell(c, 0), side ? "spirit" : "water");
    drink(c);
    assert.equal(c.you, side ? 14 : 2);
  }
  const d = table({ level: 50, you: 39, offer, hand: ["reset", "check", "calm"] });
  go(d, "use:0");
  assert.equal(d.hand.length, 2);
  assert.ok(ids(d).every((id) => ACTIVE_CARDS.includes(id)));
  drink(d);
  go(d, "next");
  assert.equal(d.drawn[1], "check");
});
test("dope creates one passive per drunk glass with rank fixed on use and two complete turns of protection", () => {
  const s = table({ level: 50, you: 13, offer: ["worm", "ice", "weak"], hand: ["dope", "two"] });
  go(s, "use:0", "use:0");
  drink(s);
  go(s, "again");
  drink(s, 1);
  go(s, "next");
  assert.deepEqual(ids(s), ["flip", "bell", "liver", "liver"]);
  assert.deepEqual(s.hand[2], card("liver", 2));
  go(s, "collect");
  for (let n = 1; n >= 0; n--) {
    s.offer = ["strong", "strong", "strong"];
    go(s, "lock", "ready");
    const i = ids(s).indexOf("liver");
    assert.ok(!canPlay(s, i));
    drink(s);
    assert.equal(s.report.delta[0], 1);
    go(s, "next");
    assert.equal(ids(s).filter((id) => id === "liver").length, n ? 2 : 0);
    if (n === 1) {
      go(s, "collect", "discard:0");
      assert.equal(s.phase, "mix");
    }
  }
  const d = table({ level: 50, you: 2, offer, hand: [card("drunk", 3)] });
  drink(d);
  assert.equal(d.you, 6);
});
test("draw before compulsory discard before proposal, a paid change is distinct, then accept and return to mixing", () => {
  const s = table({ level: 12, progress: 2, hand: ["check", "check", "two", "calm"], offer, coins: 80 });
  drink(s);
  go(s, "next");
  assert.equal(s.hand.length, HAND_LIMIT + 1);
  assert.deepEqual(s.proposal, []);
  go(s, "collect");
  assert.equal(s.phase, "discard");
  reject(s, "pickup:0", "use:0", "accept", "order", "discard:6");
  const paid = s.coins;
  go(s, "discard:1");
  assert.equal(s.coins, paid + 3);
  assert.equal(s.hand.length, 4);
  assert.equal(s.phase, "proposal");
  assert.equal(s.proposal.length, 1);
  assert.equal(s.progress, 0);
  const old = s.proposal.slice(),
    cost = ruleCost(s);
  go(s, "force");
  assert.equal(s.coins, paid + 3 - cost);
  assert.notDeepEqual(old, s.proposal);
  const agreed = s.proposal.slice();
  go(s, "accept");
  assert.deepEqual(s.rules, agreed);
  reject(s, "order", "lock", "force");
  go(s, "serve");
  assert.equal(s.phase, "mix");
  assert.equal(s.cups.length, 0);
  go(s, "lock", "ready");
  hidden(s);
});
test("rule progress counts glasses and all coin changes respect double/triple", () => {
  for (const [rule, f] of [
    ["double", 2],
    ["triple", 3],
  ]) {
    const s = table({
      level: 60,
      hand: ["bell", "check"],
      rules: [rule, "tax"],
      phase: "mix",
      you: 46,
      offer,
      coins: 200,
    });
    go(s, "order", "order");
    assert.equal(s.coins, 200 - 5 * f);
    s.offer = offer.slice();
    go(s, "lock", "ready");
    hidden(s);
    const amount = s.coins;
    go(s, "use:0");
    assert.equal(s.coins, amount - 3 * f);
    const i = s.cups.findIndex((c) => c.id === "weak");
    drink(s, i);
    assert.equal(s.report.advance, 2 * f);
    assert.equal(s.bot, 6 * f);
    assert.ok(s.report.offerRule);
  }
  const t = table({ rules: ["triple"], level: 15, offer });
  hidden(t);
  drink(t);
  go(t, "next", "collect");
  assert.equal(t.phase, "proposal");
  const s = table({ rules: ["double"], offer, level: 22, hand: ["check"], you: 2 });
  pick(s, 1);
  assert.equal(label(s, 1), "10");
  drink(s);
  go(s, "next", "collect");
  assert.deepEqual(s.rules, []);
  assert.equal(s.progress, 2);
  assert.equal(s.phase, "mix");
});
test("rule changes transform only the eligible pool, never the concealed glass", () => {
  const s = table({ level: 70, phase: "mix", bot: 37 });
  for (const r of ["water", "spirit", "sins", "astra", "end", "sudden"]) {
    s.proposal = [r];
    activate(s);
    const seen = new Set();
    let n = 0;
    for (let i = 0; i < 1500; i++) {
      mix(s);
      s.offer.forEach((id) => {
        seen.add(id);
        if (BEERS[id].card) n++;
      });
    }
    if (r === "sins") assert.ok(Math.abs(n / 4500 - 2 * SPECIAL_CHANCE) < 0.03);
    if (r === "end") assert.deepEqual([...seen].sort(), ["spirit", "water"]);
    if (r === "sudden") assert.ok([...seen].every((id) => alcohol(s, id) >= 5));
    if (r === "astra") assert.deepEqual([s.bot, s.astra], [18, 18]);
    if (["water", "spirit", "astra"].includes(r)) assert.ok(seen.has(r));
  }
});
test("chaos, ban, limit, blind and hangover preserve the distinction between passive cards and real actions", () => {
  for (const id of ["chaos", "ban", "limit", "blind", "hangover"]) {
    const s = table({ level: 55, you: 21, hand: ["check", "two", "kiss", card("liver", 2)] });
    s.proposal = [id];
    activate(s);
    mask(s);
    assert.deepEqual(s.hand[3], card("liver", 2));
    assert.equal(s.hand.length, 4);
    if (id === "ban") assert.equal(s.hand.filter((c) => c.banned).length, 2);
    if (id === "limit") assert.ok(s.allowed && s.hand.every((c, i) => !canPlay(s, i) || c.id === s.allowed));
    if (id === "blind") assert.equal(s.hand.filter((c) => c.hidden).length, 2);
    if (id === "hangover") assert.ok(ids(s).includes("drunk"));
    if (id === "chaos")
      assert.ok(
        ids(s)
          .slice(0, 3)
          .every((id) => ACTIVE_CARDS.includes(id)),
      );
  }
});
test("simultaneous bust awards the fight bonus and restarts round one with the lowered cap and original deposit", () => {
  const s = table({ offer: ["strong", "strong", "weak"], you: 14, bot: 1, hand: ["calm"], stake: 100 });
  go(s, "use:0");
  assert.equal(s.cap, 15);
  s.you = 10;
  const coins = s.coins;
  drink(s);
  assert.equal(s.outcome, "draw");
  assert.equal(s.paid, 0);
  assert.equal(s.coins, coins + s.report.reward);
  assert.ok(s.report.reward > 0);
  assert.equal(s.draws, 1);
  go(s, "next");
  assert.deepEqual(
    [s.turn, s.you, s.bot, s.cap, s.stake, s.roundId, s.tier, s.phase],
    [1, 0, 0, 15, 100, 1, 1, "mix"],
  );
  assert.deepEqual(ids(s), INITIAL_HAND);
  assert.equal(s.progress, 0);
  assert.equal(s.cups.length, 0);
});
test("exact cap busts, only +10 overkills, decree, last and favor apply before the verdict", () => {
  assert.equal(result(16, 6, 6), "win");
  assert.equal(result(17, 5, 6), "loss");
  assert.equal(result(17, 6, 6), "draw");
  const d = table({ level: 16, bot: 9, offer, rules: ["decree", "favor"] });
  drink(d);
  assert.equal(d.bot, 4);
  assert.equal(d.cap, TIERS[15].player - 10);
  const l = table({ level: 15, offer, rules: ["last"], hand: ["bless"], you: 22 });
  const limit = current(l).limit;
  for (const n of [0, 9, 10]) {
    const s = structuredClone(l);
    s.bot = limit + n - 15;
    pick(s, 1);
    assert.equal(s.cups[1].value, 15);
    drink(s);
    assert.equal(s.report.overkill, n === 10);
    assert.equal(s.bot, n === 10 ? limit + 10 : limit - 6);
    assert.equal(s.outcome, n === 10 ? "win" : "");
  }
  const z = table({ offer, you: 16, stake: 100 });
  drink(z);
  go(z, "next");
  assert.equal(z.outcome, "loss");
  assert.equal(z.tier, 1);
  assert.equal(z.paid, 60);
});
test("99 consecutive victories advance exactly once at settlement and wipe the hand on the next duel", () => {
  const s = initial(9124);
  let last = 0;
  for (let i = 1; i <= 99; i++) {
    go(s, "start:0");
    const limit = current(s).limit;
    assert.ok(limit > last);
    last = limit;
    assert.equal(s.level, i);
    assert.deepEqual(ids(s), INITIAL_HAND);
    assert.equal(s.turn, 1);
    s.offer = ["weak", "weak", "weak"];
    s.bot = limit - 1;
    go(s, "lock", "ready");
    hidden(s);
    drink(s);
    assert.equal(s.outcome, "win");
    assert.equal(s.paid, 0);
    go(s, "next");
    assert.equal(s.phase, "result");
    assert.equal(s.streak, i);
    assert.equal(s.tier, i === 99 ? 1 : i + 1);
    reject(s, "next", "consume", "collect");
  }
  assert.equal(s.clears, 1);
  assert.equal(s.highest, 99);
  assert.equal(last, 258);
  assert.equal(TIERS[98].player, 144);
  assert.equal(TIERS[0].limit, 6);
  assert.equal(PLAYER, 17);
  assert.equal(TIERS.length, 99);
});
test("skip is a coin sink, never a credit transfer or a win", () => {
  const s = initial(23);
  reject(s, "skip:5", "start:50");
  s.coins = 1200;
  go(s, "skip:5", "skip:10");
  assert.deepEqual([s.coins, s.tier, s.roundId, s.streak], [0, 16, 0, 0]);
  s.coins = 10000;
  s.tier = s.highest = 94;
  reject(s, "skip:10", "skip:1");
  go(s, "skip:5");
  reject(s, "skip:5");
  for (const stake of STAKES) {
    const d = table({ level: 99, stake });
    assert.deepEqual(
      ["win", "draw", "loss"].map((k) => returnsFor(d, k)),
      [3 * stake, 0, 0.6 * stake],
    );
  }
});
test("late-game rule pairs are compatible and receive the combined price", () => {
  const s = table({ level: 25, progress: 2, offer, coins: 10000 });
  drink(s);
  go(s, "next", "collect");
  for (let i = 0; i < 100; i++) {
    const [a, b] = s.proposal;
    assert.ok(a && b && compatible(a, b));
    assert.equal(ruleCost(s), Math.round(0.7 * (ruleCost(s, [a]) + ruleCost(s, [b]))));
    go(s, "force");
    assert.ok(!s.proposal.includes(a) && !s.proposal.includes(b));
  }
});
test("a saved offer cannot restore phantom cards, open glass data, a phantom target or a bogus draw", () => {
  const s = table({ phase: "mix" });
  const mutations = [
    (p) => p.hand.push({ id: "missing" }),
    (p) => p.hand.push({ id: ["check"] }),
    (p) => (p.hand[0].hidden = true),
    (p) => (p.lastCard = "check"),
    (p) => (p.played = 1),
    (p) => (p.priority = [1, 2, 0]),
    (p) => (p.cups = [{ id: "ice", value: 1, known: true }]),
    (p) => (p.drawn = ["bell"]),
    (p) => (p.coin = { i: 1, rank: 1, side: 0 }),
    (p) => (p.selected = 1),
    (p) => (p.target = 1),
    (p) => (p.final = { id: "two", rank: 3 }),
  ];
  for (const f of mutations) {
    const q = structuredClone(s);
    f(q);
    assert.equal(validGame(q), false, String(f));
  }
  go(s, "lock", "ready");
  const malicious = structuredClone(s);
  malicious.cups[1].known = true;
  assert.equal(validGame(malicious), false);
  drink(s);
  go(s, "next");
  s.drawn = ["drunk"];
  assert.equal(validGame(s), false);
});

test("vodka and water use the 9 and -3 rig models; an unidentified sip settles privately", () => {
  const spec = {
    water: [-3, "LeafloversSpecial", "LeafloversSpecial"],
    spirit: [9, "BlackoutStout", "BlackOutStout"],
    flint: [5, "FlintlockLager", "FlintlockesDelight"],
  };
  for (const [id, [value, glass, held]] of Object.entries(spec)) {
    const beer = BEERS[id];
    assert.equal(beer.abv, value);
    assert.equal(beer.glass, "BP_BarGlass_" + glass);
    assert.equal(beer.held, "ITM_BarGlass_Item_" + held);
    const s = table({ level: 30, turn: 3, you: 6, bot: 0, offer: [id, id, id], hand: [] });
    hidden(s);
    go(s, "pickup:1", "consume");
    assert.equal(s.phase, "reveal");
    assert.equal(s.you, 6 + value);
    assert.deepEqual(s.report.amounts, [value, value]);
    for (const i of [0, 1, 2]) {
      assert.equal(label(s, i), "?");
      assert.equal(visible(s, i), false);
      assert.equal(shell(s, i), "unknown");
    }
    go(s, "next");
    assert.equal(s.phase, "draw");
    if (id === "flint") assert.deepEqual(s.drawn, ["break"]);
    else assert.ok(["two", "check", "calm"].includes(s.drawn[0]));
  }
});
