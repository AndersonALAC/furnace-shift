import assert from "node:assert/strict";
import test from "node:test";
import { initial, label, shell, validGame, physical } from "../js/game.js";
import { bonus, credit } from "../js/duel.js";
import { padCenters } from "../js/controls.js";
import { cards, clicks, freeze, intent, panel, resume, timer, transition } from "../js/session.js";
import { shufflePose, shuffleMs, surfaceHeight } from "../js/shuffle.js";
import { tip } from "../js/screen.js";

test("3D shuffling conceals before crossing, separates all lanes and lands exactly on the three pads", () => {
  assert.equal(surfaceHeight(0), -25);
  assert.ok(Math.abs(surfaceHeight(520)) < 1e-8);
  for (const reverse of [true, false]) {
    for (let ms = 0; ms <= shuffleMs; ms += 5) {
      const p = padCenters.map((_, i) => shufflePose(i, ms, reverse));
      for (const [i, pose] of p.entries()) {
        assert.ok(pose.z >= -1e-8 && pose.z <= 42);
        assert.equal(pose.concealed, p[0].concealed);
        if (!pose.concealed) assert.equal(pose.x, padCenters[i]);
        if (ms === shuffleMs || ms === 0) {
          assert.equal(pose.x, padCenters[i]);
          assert.ok(Math.hypot(pose.y, pose.z, pose.roll) < 1e-8);
          assert.equal(Math.abs((pose.yaw + 90) % 360), 0);
        }
        for (const b of p.slice(i + 1))
          assert.ok(Math.hypot(pose.x - b.x, pose.y - b.y) >= 25, "no cup overlap at " + ms);
      }
    }
  }
});
test("a suspended preview keeps the offer and a suspended shuffle keeps its original bonus and blind roll", () => {
  const s = initial(108),
    m = panel();
  assert.ok(transition(s, m, "start:0", 100));
  s.offer = ["spirit", "water", "giant"];
  s.coins = 1000;
  assert.deepEqual(
    [0, 1, 2].map((i) => label(s, i)),
    ["9", "-3", "5"],
  );
  assert.deepEqual(
    [0, 1, 2].map((i) => shell(s, i)),
    s.offer,
  );
  assert.ok([0, 1, 2].every((i) => physical(s, i)));
  assert.deepEqual(s.cups, []);
  assert.ok(validGame(s));
  const offer = structuredClone(s);
  assert.ok(freeze(s, m, 2100));
  assert.ok(resume(s, m, 3400));
  assert.deepEqual(s, offer);
  const award = bonus(s).total;
  assert.ok(transition(s, m, "lock", 4000));
  const dealt = structuredClone(s);
  assert.equal(s.coins, 1000 + award);
  assert.ok(freeze(s, m, 5200));
  assert.ok(resume(s, m, 7300));
  assert.equal(timer(s, m, 7300 + shuffleMs - 1), "");
  assert.equal(timer(s, m, 7300 + shuffleMs), "ready");
  assert.equal(transition(s, m, "lock", 7400), false);
  assert.deepEqual(s, dealt);
  assert.ok(transition(s, m, "ready", 7300 + shuffleMs));
  for (const i of [0, 1, 2]) {
    assert.equal(shell(s, i), "unknown");
    assert.equal(label(s, i), "?");
  }
  s.coins = 99999999;
  assert.ok(credit(s, 15));
  assert.equal(s.coins, 100000014);
  assert.ok(validGame(s));
});

test("a single card click is harmless, a second confirms or retargets and a click off the fan clears it", () => {
  const s = initial(89),
    m = panel();
  const act = (id) => assert.ok(transition(s, m, id, 500), id);
  const fire = (focus) => clicks(s, m, focus, cards(s, m)).forEach(act);
  act("start:0");
  act("lock");
  act("ready");
  s.you = 6;
  const before = structuredClone(s);
  fire("card:0");
  assert.equal(m.armed, 0);
  assert.deepEqual(before, s);
  assert.equal(intent(s, m, "card:0", cards(s, m)), null);
  assert.equal(intent(s, m, "cup:0", cards(s, m)), null);
  fire("card:1");
  assert.equal(m.armed, 1);
  fire("");
  assert.equal(m.armed, -1);
  assert.deepEqual(before, s);
  fire("card:1");
  fire("cup:2");
  assert.equal(s.cups[2].known, true);
  assert.equal(s.played, 1);
  assert.equal(s.target, -1);
  assert.equal(m.armed, -1);
  fire("card:1");
  assert.equal(s.final, null);
  freeze(s, m, 1500);
  assert.equal(m.armed, -1);
  resume(s, m, 1750);
  fire("card:1");
  fire("card:1");
  assert.equal(s.final.id, "two");
  assert.equal(s.played, 2);
  assert.equal(intent(s, m, "cup:2", cards(s, m))[0], "pickup:2");
});

test("a face-down card cannot be identified by probing a glass before the second click", () => {
  const s = initial(89),
    m = panel();
  const act = (id) => assert.ok(transition(s, m, id, 500), id);
  const fire = (focus) => clicks(s, m, focus, cards(s, m)).forEach(act);
  act("start:0");
  act("lock");
  act("ready");
  s.you = 6;
  s.rules = ["blind"];
  s.hand = [
    { id: "check", hidden: true },
    { id: "two", hidden: true },
  ];
  m.focus = "cup:1";
  for (const key of ["card:0", "card:1"]) {
    fire(key);
    assert.deepEqual(tip(s, m, cards(s, m)), []);
    fire("cup:1");
    assert.equal(s.played, 0);
    assert.equal(s.target, -1);
    fire("");
  }
  fire("card:0");
  fire("card:0");
  assert.equal(s.target, 0);
  fire("cup:1");
  assert.equal(s.played, 1);
  assert.ok(s.cups[1].known);
});
