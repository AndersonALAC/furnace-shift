import test from "node:test";
import assert from "node:assert/strict";
import { barWeight, arrivals, floorChat, onFloor, orderEvents, barService } from "../js/service.js";

const bar = { X: 2312.588, Y: -693.617, Z: -599.519 };
const point = (dx, dy, z = 35) => ({ X: bar.X + dx, Y: bar.Y + dy, Z: bar.Z + z });
test("the room includes the jukebox wall and dance floor from every direction, with a smooth outer falloff", () => {
  for (const y of [0, 150, 528, 738, 895, 1054]) assert.equal(barWeight(bar, point(0, y)), 1);
  for (const d of [-1, 1]) {
    let last = 1;
    for (let i = 335; i <= 580; i++) {
      const a = barWeight(bar, point(i * d, 190));
      assert.ok(a <= last && a >= 0 && last - a <= 0.0062);
      last = a;
    }
    assert.equal(last, 0);
  }
  assert.equal(barWeight(bar, point(-750, 500)), 0);
  assert.equal(barWeight(bar, point(20, 555, 295)), 0);
  assert.equal(barWeight(bar, point(-457.5, 190)), 0.5);
  for (let i = 0; i < 64; i++) {
    const t = (Math.PI * i) / 32;
    assert.equal(barWeight(bar, point(38 + 480 * Math.cos(t), 829 + 480 * Math.sin(t))), 1);
  }
  assert.ok(barWeight(bar, point(580, 1170)) < barWeight(bar, point(580, 1040)));
  assert.equal(barWeight(bar, point(38, 1580)), 0);
});
test("a menu emits exactly one greeting and one outcome, including two notifications in a single tick", () => {
  const e = orderEvents();
  const feed = (...events) => events.forEach((id, i) => e.receive(id, 100 + i));
  const next = (t = 140) => e.take(t);
  feed("sold", "cancel", "close");
  assert.equal(next(), "");
  feed("show", "show", "sold", "close", "cancel", "sold");
  assert.equal(next(), "talk");
  assert.equal(next(), "serve");
  assert.equal(next(999), "");
  feed("show", "cancel", "close", "sold");
  assert.equal(next(), "talk");
  assert.equal(next(), "cancel");
  assert.equal(next(999), "");
  feed("show", "close");
  assert.equal(next(), "talk");
  assert.equal(next(560), "");
  e.receive("sold", 570);
  assert.equal(next(580), "serve");
  assert.equal(next(950), "");
  feed("show", "close");
  assert.equal(next(), "talk");
  assert.equal(next(750), "cancel");
  feed("show", "close", "show");
  assert.deepEqual([next(), next(), next()], ["talk", "cancel", "talk"]);
  e.reset();
  assert.equal(next(9999), "");
});
test("dance floor chat waits for stillness, ignores head turns, tracks the cooldown, and never plays on a menu", () => {
  const a = point(0, 520),
    b = point(120, 720),
    late = point(122, 725, 38);
  assert.ok(onFloor(bar, a) && onFloor(bar, b) && onFloor(bar, point(-30, 845)));
  for (const p of [point(0, 195), point(0, 920), point(-275, 530), point(240, 856), point(0, 620, 147)])
    assert.equal(onFloor(bar, p), false);
  for (const [roll, first, repeat] of [
    [0, 40000, 75000],
    [0.5, 57500, 105000],
    [1, 75000, 135000],
  ]) {
    const chat = floorChat(() => roll);
    const poll = (t, pos = b, no = false) => chat.sample(bar, pos, t, no);
    assert.equal(poll(0, a), "");
    assert.equal(poll(35000, b), "");
    let at = 35000 + first;
    assert.equal(poll(at - 1, late), "");
    assert.equal(poll(at), "floor");
    assert.equal(poll(at + 1, late, true), "");
    assert.equal(poll(at + 2, b), "");
    assert.equal(poll(at + repeat - 1), "");
    at += repeat;
    assert.equal(poll(at), "floor");
    assert.equal(poll(at + repeat), "floor");
    assert.equal(poll(at + 2 * repeat, b, true), "");
    assert.equal(poll(at + 2 * repeat + first), "");
    assert.equal(poll(at + 2 * repeat + first * 2 - 1, point(-366, 500)), "");
    assert.equal(poll(at + 4 * repeat), "");
  }
});
function rig({ loaded = true, root = true } = {}) {
  const menuCallbacks = new Map(),
    cues = new Map(),
    log = [],
    pins = [];
  const particle = {
    GetName: () => "P_Bartender_Pour",
    AddToRoot() {
      if (!root) throw Error("no pin");
      pins.push(this);
    },
    RemoveFromRoot() {
      assert.equal(pins.pop(), this);
    },
  };
  const notify = { PSTemplate: particle };
  const room = { pos: bar, pc: {}, near: true, meta: {}, orders: { Usable: true } };
  const objects = {
    valid: (o) => !!o && !o.dead,
    prop: (o, k) => o?.[k],
    set: (o, k, x) => {
      o[k] = x;
    },
    find(path) {
      if (path.endsWith(":AnimNotify_PlayParticleEffect_0")) return loaded ? notify : null;
      assert.match(path, /^\/Game\/Audio\/SFX\/(LloydTalk\/Lloyd|UI\/Menu\/BarMenu\/BarMenu_Beer_Pour)/);
      if (!cues.has(path)) cues.set(path, { VolumeMultiplier: cues.size / 10 + 0.4 });
      return cues.get(path);
    },
    subscribe(path, cb) {
      assert.ok(!menuCallbacks.has(path));
      menuCallbacks.set(path, cb);
      return [path, cb];
    },
    unsubscribe([p, cb]) {
      assert.equal(menuCallbacks.get(p), cb);
      menuCallbacks.delete(p);
    },
    log: (x) => log.push(x),
  };
  const fire = (suffix) => {
    const f = [...menuCallbacks].find(([p]) => p.endsWith(":" + suffix));
    assert.ok(f);
    f[1]();
  };
  const service = barService(room, objects);
  return {
    service,
    room,
    notify,
    cues,
    log,
    pins,
    particle,
    menuCallbacks,
    fire,
    load() {
      loaded = true;
    },
  };
}
test("only the dedicated cues are muted, the exact original particle survives GC until restoration", () => {
  const { service: s, room: r, notify, cues, pins, particle, menuCallbacks, fire } = rig();
  s.start(100);
  s.start(110);
  assert.equal(menuCallbacks.size, 6);
  assert.equal(cues.size, 11);
  assert.ok([...cues.values()].every((x) => x.VolumeMultiplier === 0));
  assert.equal(notify.PSTemplate, null);
  assert.deepEqual(pins, [particle]);
  fire("OnShown");
  fire("OnDrinksPurchased_Event");
  fire("OnClosed");
  fire("ReceiveBeginSpawningDrinkables");
  assert.equal(s.poll(120), "talk");
  assert.equal(s.poll(160), "serve");
  r.busy = true;
  assert.equal(s.poll(590), "");
  r.busy = false;
  s.poll(600);
  r.locked = true;
  fire("OnShown");
  fire("Cancel Order");
  assert.equal(s.poll(730), "");
  r.locked = false;
  r.meta.booking = true;
  fire("OnShown");
  assert.equal(s.poll(740), "");
  r.meta.booking = false;
  fire("OnShown");
  assert.equal(s.poll(850), "talk");
  fire("Cancel Order");
  assert.equal(s.poll(865), "cancel");
  s.stop();
  s.stop();
  assert.equal(notify.PSTemplate, particle);
  assert.equal(pins.length, 0);
  assert.equal(menuCallbacks.size, 0);
  [...cues.values()].forEach((c, i) => assert.equal(c.VolumeMultiplier, i / 10 + 0.4));
  s.start(900);
  fire("OnShown");
  r.near = false;
  assert.equal(s.poll(980), "");
  r.near = true;
  assert.equal(s.poll(1100), "");
  s.stop();
  assert.equal(menuCallbacks.size, 0);
});
test("deferred particle load retries safely and other changes are respected on removal", () => {
  const rig1 = rig({ loaded: false }),
    { service: s, notify, cues, pins } = rig1;
  s.start(0);
  rig1.load();
  s.poll(100);
  assert.ok(notify.PSTemplate);
  s.poll(2300);
  assert.equal(notify.PSTemplate, null);
  const external = {},
    cue = [...cues.values()][0];
  notify.PSTemplate = external;
  cue.VolumeMultiplier = 0.67;
  s.stop();
  assert.equal(pins.length, 0);
  assert.equal(notify.PSTemplate, external);
  assert.equal(cue.VolumeMultiplier, 0.67);
  const rig2 = rig({ root: false });
  rig2.service.start(0);
  assert.equal(rig2.notify.PSTemplate, rig2.particle);
  rig2.service.stop();
});

test("one 85% roll per arrival covers both venues, including direct entry from the back", () => {
  const outside = point(800, 555),
    rail = point(-150, 72),
    floor = point(41, 1210);
  let rolls = [0.8499, 0.85, 0.22];
  const gate = arrivals(() => rolls.shift());
  const at = (ms, where, busy = false) => gate.sample(bar, where, ms, busy);
  assert.equal(at(0, outside), "");
  assert.equal(at(180, floor), "greet");
  assert.equal(at(8020, rail), "");
  at(10010, outside);
  assert.equal(at(18000, rail), "", "the cooldown also covers a short visit to a terminal");
  at(55000, outside);
  assert.equal(at(55900, floor), "");
  at(60000, outside);
  assert.equal(at(67000, rail), "", "a failed roll cannot retry while inside");
  assert.equal(at(130000, floor), "");
  at(130100, outside);
  assert.equal(at(134000, rail, true), "");
  assert.equal(at(135000, rail), "", "do not greet after closing an order menu");
  at(136000, outside);
  assert.equal(at(140000, rail), "greet");
  assert.deepEqual(rolls, []);
});
