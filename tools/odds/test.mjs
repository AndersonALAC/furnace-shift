import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TABLE as t,
  STAKES,
  BREWS,
  BLENDS,
  CARDS,
  LAMP,
  COIL,
  DRAIN,
  VALVE,
  SHIELD,
  FAN,
  policyNames,
  simpleCard,
  allowed,
  pairs,
  delta,
  plan,
  result,
  tipped,
  net,
  settle,
} from "./table.mjs";
import { solve, series } from "./solve.mjs";

const brew = (id) => BREWS.find((b) => b.id === id);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " != " + b);
const report = JSON.parse(readFileSync(new URL("./results.json", import.meta.url)));

test("All nine outcomes settle the original stake only once, even when tips cap", () => {
  const expected = { win: [100, 140, 170], draw: [0, 40, 70], loss: [-100, -60, -30] };
  for (const stake of STAKES)
    for (const [event, line] of Object.entries(expected))
      for (const [lights, amount] of line.entries()) {
        const profit = (amount * stake) / 100 || 0;
        assert.deepEqual(settle(t, stake, event, lights), {
          reserved: stake,
          returned: stake + profit,
          profit,
        });
        assert.equal(net(t, event, 3), line[2]);
      }
  for (const value of [50, 200, -100, "100", Infinity, NaN, 1000])
    assert.throws(() => settle(t, value, "win", 0));
  assert.throws(() => settle(t, 100, "in progress", 0));
  assert.throws(() => settle(t, 100, "draw", -1));
});

test("A simultaneous bust or reaching the turn limit settles a draw", () => {
  assert.equal(result(t, 14, 15, 9), "");
  assert.equal(result(t, 15, 16, 9), "draw");
  assert.equal(result(t, 14, 15, 10), "draw");
  assert.equal(result(t, 15, 14, 10), "loss");
  assert.equal(result(t, 14, 16, 10), "win");
});

test("Reveals and fixed targets respect the three positions of the hidden glasses", () => {
  const beer = brew("ember"),
    blend = [1, 9];
  assert.deepEqual(
    plan(t, beer, blend, false, 0).map((g) => g.map((a) => a.length)),
    [[6]],
  );
  const obs = plan(t, beer, blend, false, LAMP);
  assert.equal(obs.length, 3);
  assert.ok(obs[0][0].every((x) => x.you === 2)); // picked the revealed 1, including the lamp fee
  assert.ok(obs[0][1].every((x) => x.bot === 1)); // Lloyd takes the known low cup
  assert.ok(obs[1][1].every((x) => x.bot !== 9)); // Lloyd avoids the known high cup
  const boiler = plan(t, beer, blend, false, VALVE)[0][0];
  assert.equal(boiler.length, 2);
  assert.ok(boiler.every((x) => x.heat === 13 && x.you < 9 && x.bot < 9));
  const coil = plan(t, beer, blend, false, COIL)[0];
  assert.deepEqual(
    coil.map((a) => a.length),
    [6, 12],
  );
  assert.ok(coil[0].every((x) => !x.effect));
});

test("The same 1/4/9 menu can justify saving the valve or diverting the 9", () => {
  const menu = [1, 4, 9],
    hand = [VALVE, SHIELD];
  assert.equal(simpleCard(t, menu, hand, 6, 0), VALVE);
  assert.equal(simpleCard(t, menu, hand, 0, 7), SHIELD);
  assert.equal(simpleCard(t, menu, [LAMP, VALVE], 6, 0), LAMP);
  assert.equal(simpleCard(t, [1, 1, 4], [LAMP, SHIELD], 6, 0), 0);
});

test("Only useful plays can light a lamp, the cap includes extra effects", () => {
  const spark = brew("spark");
  const d = delta(t, spark, true, COIL, 3, 9, 1, 1);
  assert.equal(d.bot, 9);
  assert.equal(d.effect, false);
  assert.equal(tipped(t, COIL, d.you, d.bot, d.effect), false);
  assert.equal(tipped(t, 0, 1, 9, true), false);
  assert.equal(tipped(t, LAMP, 3, 5, true), true);
  assert.equal(tipped(t, SHIELD, 1, 5, false), false);
  assert.equal(tipped(t, COIL, 4, 5, true), false);
  assert.equal(tipped(t, DRAIN, -1, 1, true), true);
  assert.equal(delta(t, brew("cobalt"), false, 0, 1, 9, 2).reset, false);
  assert.equal(delta(t, brew("cobalt"), false, 0, 2, 1, 9).reset, true);
  for (const special of BREWS)
    for (const blend of BLENDS)
      for (const hot of [false, true])
        for (const card of CARDS.keys()) {
          for (const d of plan(t, special, blend, hot, card).flat(2))
            assert.ok(d.bot <= t.cap && d.you <= t.cap);
        }
});

test("Offers contain distinct playable cards and no free restock", () => {
  assert.equal(allowed(t, FAN, 0, 3), false);
  assert.equal(allowed(t, FAN, 0, 4), true);
  assert.equal(allowed(t, DRAIN, 0, 4), false);
  assert.equal(allowed(t, DRAIN, 1, 0), true);
  assert.deepEqual(pairs([1, 2, 3], 2), [
    [1, 2],
    [1, 3],
    [2, 3],
  ]);
  for (const policy of Object.keys(policyNames)) {
    const r = solve({ rounds: 1, charges: 0 }, policy);
    near(r.draw, 1);
    near(r.gain, 0);
    near(r.plays, 0);
    near(r.turns, 1);
  }
});

test("Multi-game profits exclude exact break-even; deterministic bounds hold", () => {
  const half = [0.5, 0, 0, 0, 0, 0, 0.5, 0, 0];
  const d = series(half, t, [2])[2];
  near(d.up, 0.25);
  near(d.flat, 0.5);
  near(d.mean, 0);
  assert.equal(d.p10, -200);
  assert.equal(d.p90, 200);
  assert.equal(d.median, 0);
});

test("Stored figures agree with the rules, payout matrix and independent-game sums", () => {
  assert.deepEqual(report.table, t);
  assert.deepEqual(
    report.wagers.map((a) => a.policy),
    Object.keys(policyNames),
  );
  for (const r of report.wagers) {
    near(r.win + r.loss + r.draw, 1);
    near(r.series[1].mean, r.gain);
    near(r.series[1].up, r.win + r.joint[4] + r.joint[5]);
    near(r.series[5].mean, r.gain * 5);
    assert.ok(r.plays <= t.charges + 1e-9 && r.turns <= t.rounds + 1e-9);
    assert.deepEqual(r.series, series(r.joint));
  }
  const pace = report.wagers.find((r) => r.policy === "pace");
  assert.ok(Math.abs(report.payOnly[1].mean - pace.gain) < 0.01);
  assert.ok(report.payOnly[1].up < pace.series[1].up);
});
