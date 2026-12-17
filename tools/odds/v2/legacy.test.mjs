import test from "node:test";
import assert from "node:assert/strict";
import { initial, step, value, label, why } from "./game.js";
const play = (s, ...args) => args.forEach((a) => assert.ok(step(s, a), s.phase + " " + a));
function setup() {
  const s = initial(42);
  play(s, "start", "lock", "ready");
  return s;
}
test("shuffle hides values, reveal follows the chosen mug and a coil doesn't reveal it", () => {
  const s = setup();
  assert.equal(label(s, 0), "?");
  play(s, "card:0", "cup:2");
  assert.notEqual(label(s, 2), "?");
  assert.equal(step(s, "card:0"), false);
  s.you = 3;
  play(s, "card:0", "cup:1");
  assert.equal(label(s, 1), "?");
  assert.equal(value(s, 1), s.cups[1] + 4);
  play(s, "pickup:2", "consume");
  assert.equal(s.report.p, 2);
  assert.equal(new Set([s.report.p, s.report.b, s.report.f]).size, 3);
});
test("free reroll followed by paid choices and spend guard", () => {
  const s = initial(18);
  play(s, "start");
  const first = s.mix.join();
  play(s, "reroll");
  assert.notEqual(s.mix.join(), first);
  assert.equal(s.coins, 4);
  play(s, "reroll", "reroll");
  assert.equal(s.coins, 0);
  assert.equal(step(s, "reroll"), false);
});
test("threshold equality, ties, overflow, rematch and personal best", () => {
  for (const [y, b, o] of [
    [10, 10, "draw"],
    [10, 1, "loss"],
    [1, 10, "win"],
  ]) {
    const s = setup();
    s.cups = [5, 5, 5];
    s.bot = b;
    s.you = y;
    s.hand.push("scan");
    play(s, "pickup:0", "consume");
    assert.equal(s.outcome, o);
    assert.equal(s.hand.length, 4);
    assert.match(s.report.gain, /已满/);
    const best = s.score,
      beer = s.special.id;
    play(s, "next", "again");
    assert.equal(s.best, best);
    assert.equal(s.phase, "order");
    assert.notEqual(s.special.id, beer);
    assert.equal(s.score, 0);
  }
});
test("valve, shield, cooling, vent and both pressure responses", () => {
  for (const kind of ["cool", "turbo"]) {
    const s = setup();
    s.cups = [5, 1, 9];
    s.hand = ["valve", "shield", "vent", "drain"];
    s.you = 9;
    play(s, "card:0", "cup:2");
    assert.equal(step(s, "pickup:2"), false);
    play(s, "card:0", "card:1", "card:0");
    assert.equal(s.pressure, 0);
    play(s, "pickup:0", "consume");
    assert.equal(s.report.f, 2);
    assert.equal(s.report.b, 1);
    assert.equal(s.report.delta[0], 0);
    play(s, "next", kind);
    assert.equal(s.mult, kind === "cool" ? 1 : 2);
    assert.equal(s.pressure, 0);
  }
});
test("single duels cover every brew and end without a carry-over", () => {
  const brews = new Set(),
    end = new Set();
  for (let n = 1; n <= 1000; n++) {
    const s = initial(n * 68717);
    if (n % 2) play(s, "mode");
    play(s, "start");
    let k = 0;
    brews.add(s.special.id);
    while (s.phase !== "result" && k++ < 200) {
      if (s.phase === "pour") play(s, "ready");
      else if (s.phase === "play") {
        const scan = s.hand.indexOf("scan");
        if (scan !== -1 && !why(s, scan) && n % 4 !== 0)
          play(s, "card:" + scan, "cup:" + s.known.indexOf(null));
        const i = s.known.findIndex((b, i) => b && value(s, i) <= 1);
        play(s, "pickup:" + (i >= 0 ? i : n % 3), "consume");
      } else if (s.phase === "steam") play(s, n % 2 ? "cool" : "turbo");
      else play(s, s.phase === "order" ? "lock" : "next");
    }
    assert.equal(s.phase, "result");
    end.add(s.outcome);
    const best = s.score;
    play(s, "again");
    assert.equal(s.best, best);
    assert.equal(s.turn, 1);
    assert.equal(s.report, null);
    assert.equal(s.you + s.bot + s.pressure + s.score, 0);
    assert.equal(s.hand.length, 3);
    assert.equal(s.coins, 4);
  }
  assert.equal(brews.size, 5);
  assert.equal(end.size, 3);
});
test("special effects resolve once per drink and never trigger from boiler alone", () => {
  const s = setup();
  s.cups = [3, 1, 1];
  s.special = { n: 3, id: "spark" };
  play(s, "pickup:0", "consume");
  assert.equal(s.bot, 3);
  const t = setup();
  t.special = { n: 4, id: "ember" };
  t.cups = [1, 1, 4];
  t.forced = 2;
  play(t, "pickup:0", "consume");
  assert.equal(t.pressure, 4);
});
test("spurious clicks, fresh table and best-only state", () => {
  const s = initial(17, 332);
  assert.equal(step(s, "next"), false);
  play(s, "start", "lock");
  assert.equal(step(s, "cup:1"), false);
  play(s, "reset");
  assert.equal(s.phase, "dock");
  assert.equal(s.best, 332);
  assert.equal(s.special, null);
});
