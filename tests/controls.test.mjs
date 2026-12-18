import test from "node:test";
import assert from "node:assert/strict";
import { menu } from "../js/menu.js";
import { initial, label, snapshot } from "../js/game.js";
import {
  sight,
  padCenters,
  boardCenter,
  tillBase,
  jarCenter,
  inPlayArea,
  tableView,
  handPlane,
  handPoses,
  animateFan,
  castPose,
  castMs,
  cardHeight,
  cardWidth,
  tipWidth,
  tipHeight,
  tipPose,
  menuPose,
  cupTipPose,
  componentPose,
} from "../js/controls.js";
import {
  panel,
  active,
  transition,
  intent,
  clicks,
  cards,
  cupCue,
  freeze,
  resume,
  timer,
} from "../js/session.js";
import { display, tag, marker, face, tip } from "../js/screen.js";
import { models, fixture, screens } from "../art/models.mjs";

function table() {
  const s = initial(17),
    m = panel();
  const act = (id, time = 500) => transition(s, m, id, time);
  const aim = (focus) => intent(s, m, focus, cards(s, m), menu(s, m).links)?.[0];
  const click = (focus) => {
    const actions = clicks(s, m, focus, cards(s, m));
    for (const action of actions) assert.ok(act(action), action);
    return actions;
  };
  return { s, m, act, aim, click };
}
const center = { X: 2312.59, Y: -693.62, Z: -599.52 };
const eye = { X: 2322, Y: -569, Z: -553 };
function aimAt(x, y, z, visible = [], origin = eye, poses, prior, layout) {
  const dx = center.X + x - origin.X,
    dy = center.Y - y - origin.Y,
    dz = center.Z + z - origin.Z;
  return sight(
    center,
    origin,
    {
      Yaw: (Math.atan2(dy, dx) * 180) / Math.PI,
      Pitch: (Math.atan2(dz, Math.hypot(dx, dy)) * 180) / Math.PI,
    },
    visible,
    poses,
    prior,
    layout,
  );
}
test("the physical fan, small board and cup targets agree from different seats", () => {
  const visible = Array.from({ length: 6 }, (_, i) => ({ role: i === 3 ? "self" : "preview", beer: "ice" }));
  for (const pos of [
    [0, 155, 46],
    [10, 112, 46],
    [-70, 130, 43],
    [104, 149, 50],
    [0, 245, 53],
  ]) {
    const origin = { X: center.X + pos[0], Y: center.Y + pos[1], Z: center.Z + pos[2] };
    for (const list of [
      visible,
      visible.slice(0, 3),
      [null, visible[1], visible[2]],
      [...visible.slice(0, 4), null, visible[5]],
    ]) {
      const plane = handPlane(center, origin),
        poses = handPoses(plane, list);
      for (const entry of poses.filter(Boolean)) {
        const { center: xyz, i } = entry;
        assert.equal(aimAt(...xyz, list, origin).focus, "card:" + i, "centre " + pos + " / " + i);
        assert.equal(aimAt(...xyz, [], origin).focus, "");
        assert.ok(xyz[1] < -48, "in front of the counter");
        const lifts = Array.from({ length: 6 }, (_, j) => Number(i === j));
        const raised = handPoses(plane, list, lifts);
        const hover = raised[i];
        assert.ok(hover.scale > entry.scale && hover.center[2] > xyz[2]);
        for (const point of [
          xyz,
          hover.center,
          hover.center.map((v, k) => v + hover.up[k] * cardHeight * 0.43 * hover.scale),
        ]) {
          assert.equal(
            aimAt(...point, list, origin, raised, "card:" + i).focus,
            "card:" + i,
            "keep raised " + i + " " + pos,
          );
        }
        for (const next of poses.filter(Boolean)) {
          assert.equal(
            aimAt(...next.center, list, origin, raised, "card:" + i).focus,
            "card:" + next.i,
            "switch " + i + " to " + next.i + " " + pos,
          );
        }
        const tr = componentPose(hover);
        assert.deepEqual(tr.location, { X: hover.center[1], Y: hover.center[0], Z: hover.center[2] });
        assert.equal(tr.rotation.Roll, -hover.roll);
        const label = tipPose(plane, hover, { Pitch: -27, Yaw: -88 });
        assert.equal(label.pitch, 27);
        assert.equal(label.yaw, 2);
        assert.ok(label.scale < plane.scale);
        const x =
          label.center.reduce((r, n, k) => r + (n - plane.origin[k]) * plane.right[k], 0) / plane.scale;
        assert.ok(
          Math.abs(x) >= (list.filter(Boolean).length - 1) * 5.95 + tipWidth * 0.46 + cardWidth * 0.5,
        );
      }
    }
    for (let i = 0; i < 3; i++)
      for (const z of [6, 19, 38])
        assert.equal(aimAt(padCenters[i], 0, z, visible, origin).focus, "cup:" + i);
    assert.equal(aimAt(...boardCenter, visible, origin).focus, "board");
  }
  for (const x of [-50, 0, 9.5]) assert.equal(aimAt(x, 0, 16, visible).focus, "");
  assert.deepEqual(sight(center, eye, { Yaw: 90, Pitch: 0 }, visible), { near: true, focus: "" });
  for (const y of [-300, 380])
    assert.equal(aimAt(0, 0, 15, visible, { ...eye, Y: center.Y + y }).near, false);
});
test("a focused card eases up, lowers on exit and never raises its neighbour", () => {
  const raw = [];
  const a = animateFan(raw, "card:2", 35);
  const b = animateFan(raw, "card:2", 40);
  assert.ok(a[2] > 0 && a[2] < b[2] && b[2] < 1);
  assert.deepEqual(animateFan(raw, "card:2", 200), [0, 0, 1, 0, 0, 0]);
  const mixed = animateFan(raw, "card:3", 45);
  assert.ok(mixed[2] < 1 && mixed[3] > 0);
  assert.deepEqual(animateFan(raw, "", 220), [0, 0, 0, 0, 0, 0]);
});
test("an armed card stays raised and retains a first click on its lower edge", () => {
  const plane = handPlane(center, eye);
  for (const n of [1, 4, 6]) {
    const hand = Array.from({ length: n }, () => ({}));
    const rest = handPoses(plane, hand);
    for (const p of rest) {
      const chosen = hand.map((_, i) => ({ chosen: i === p.i, aside: i !== p.i }));
      const pose = handPoses(plane, chosen)[p.i];
      assert.ok(pose.y > p.y + 5 && pose.scale > p.scale);
      const edge = p.center.map((v, k) => v - p.up[k] * cardHeight * p.scale * 0.46);
      const id = "card:" + p.i;
      assert.equal(aimAt(...edge, hand).focus, id);
      const raised = handPoses(
        plane,
        chosen,
        hand.map((_, i) => Number(i === p.i)),
      );
      assert.equal(aimAt(...edge, chosen, eye, raised, id).focus, id);
      assert.notEqual(aimAt(...edge, chosen).focus, id, "leaving the card releases its original footprint");
      for (const other of rest) {
        assert.equal(aimAt(...other.center, chosen, eye, raised, id).focus, "card:" + other.i);
      }
    }
  }
});
test("only a spent card flies, starting at its actual lift and ending on the applied cup or table", () => {
  const plane = handPlane(center, eye);
  const from = handPoses(plane, [{}, { chosen: true }], [0, 0.55])[1];
  for (const target of [-1, 0, 1, 2]) {
    const cast = { from, at: 850, target };
    const start = castPose(plane, cast, 850);
    assert.deepEqual(start.center, from.center);
    assert.equal(start.scale, from.scale);
    const mid = castPose(plane, cast, 850 + castMs / 2);
    const end = castPose(plane, cast, 850 + castMs);
    assert.ok(end.scale < mid.scale && mid.scale < start.scale);
    assert.ok(mid.center[2] > (start.center[2] + end.center[2]) / 2);
    const goal = target < 0 ? plane.point(0, 26, -14) : [padCenters[target], 0, 15];
    assert.ok(end.center.every((v, k) => Math.abs(v - goal[k]) < 1e-6));
  }
});
test("the cooked layout has a dark board, six portrait cards and a single independent tip", () => {
  assert.deepEqual(Object.keys(models), ["Board", "Till", "Card"]);
  assert.deepEqual(Object.keys(fixture), [
    "Board",
    "Till",
    "Card0",
    "Card1",
    "Card2",
    "Card3",
    "Card4",
    "Card5",
  ]);
  for (let i = 0; i < 6; i++) assert.deepEqual(screens["CardFace" + i], [0, -0.23, 0, 16, 28.3]);
  for (let i = 0; i < 3; i++) assert.equal(screens["Tag" + i][0], padCenters[i]);
  assert.equal(Object.keys(screens).length, 14);
  assert.equal(screens.Shout[2], 96);
  assert.deepEqual(fixture.Till, tillBase);
  assert.equal(aimAt(...jarCenter).focus, "jar");
  assert.equal(aimAt(tillBase[0], tillBase[1], 7).focus, "till");
  assert.deepEqual(screens.DuelMenu.slice(3, 5), [94, 41]);
  assert.ok(screens.Tip[3] === tipWidth && screens.Tip[4] === tipHeight);
  assert.ok(models.Board.some((t) => t[0].startsWith("!")));
  const area = ([, x, y, z, u, v, w, p, q, r]) =>
    Math.hypot(
      (v - y) * (r - z) - (w - z) * (q - y),
      (w - z) * (p - x) - (u - x) * (r - z),
      (u - x) * (q - y) - (v - y) * (p - x),
    ) / 2;
  const surface = (tris) => tris.reduce((sum, t) => sum + area(t), 0);
  const lit = models.Board.filter((t) => t[0].startsWith("!"));
  assert.ok(surface(lit) / surface(models.Board) < 0.01, "glass endcaps cover less than 1% of the housing");
  assert.ok(models.Card.every((t) => !t[0].startsWith("!")));
});
const words = (rows) => rows.map((r) => r.text || "").join(" ");
test("the board opens a deal directly, the till keeps settings separate, no credit menu", () => {
  const { s, m, act, aim } = table();
  assert.equal(aim("jar"), undefined);
  assert.equal(aim("till"), "book");
  assert.ok(act(aim("till")));
  m.credits = 500;
  assert.equal(aim("menu:quote:100"), undefined);
  assert.equal(act("start:100"), false);
  assert.equal(act("quote:100"), false);
  assert.equal(aim("menu:theme"), "theme");
  assert.ok(act("back"));
  assert.equal(aim("board"), "start:0");
  assert.ok(act(aim("board")));
  assert.equal(s.phase, "mix");
  assert.equal(s.stake, 0);
  assert.equal(aim("jar"), "deposit");
  assert.deepEqual(cards(s, m), []);
  assert.deepEqual(
    menu(s, m).links.map(({ id }) => id),
    ["order", "lock"],
  );
  assert.match(words(menu(s, m).rows), /重抽.*免费.*决定/);
  assert.ok(act("order"));
  assert.equal(aim("menu:order"), undefined);
  assert.equal(aim("menu:lock"), "lock");
});
test("receipts distinguish the completed fight from the next table, including a fresh series after 99", () => {
  const { s, m, aim } = table();
  Object.assign(m, { booking: true, recap: true });
  Object.assign(s, { phase: "result", level: 1, tier: 2, outcome: "win" });
  const sheet = () => words(menu(s, m).rows);
  assert.match(sheet(), /下一场\s+02\s*\/\s*99.*本场胜利.*第 1 场.*继续连战/);
  Object.assign(s, { level: 99, tier: 1 });
  assert.match(sheet(), /下一场\s+01\s*\/\s*99.*99 连战通关.*第 99 场.*新一轮连战/);
  assert.equal(aim("menu:start:0"), "start:0");
  Object.assign(s, { tier: 99, outcome: "loss" });
  assert.match(sheet(), /本场落败.*重试本场/);
  assert.doesNotMatch(sheet(), /下一场|新一轮连战/);
});
test("booking, reroll and lock have their own ray targets from both sides of the counter", () => {
  const { s, m, act } = table();
  m.credits = 1500;
  act("book");
  for (const stage of ["book", "mix"]) {
    if (stage === "mix") act("start:0");
    const page = menu(s, m);
    assert.ok(page.links.length >= 2);
    for (const origin of [eye, { ...eye, X: eye.X - 65 }, { ...eye, X: eye.X + 64 }]) {
      const plane = handPlane(center, origin),
        pose = menuPose(plane, page.strip);
      for (const { id, x, y, w, h } of page.links) {
        const p = pose.center.map(
          (k, i) =>
            k + (pose.scale * (plane.right[i] * (x + w / 2 - 940) + plane.up[i] * (410 - y - h / 2))) / 20,
        );
        assert.equal(aimAt(...p, [], origin, [], "", page).focus, "menu:" + id);
      }
    }
  }
});

test("offer tooltips on either side keep the two physical menu buttons readable", () => {
  const { s, m, act } = table();
  act("start:0");
  const page = menu(s, m);
  const edge = Math.max(...page.links.flatMap((l) => [Math.abs(l.x - 940), Math.abs(l.x + l.w - 940)])) / 20;
  for (const x of [-60, 0, 60]) {
    const plane = handPlane(center, { ...eye, X: eye.X + x });
    for (const Yaw of [-115, -93, -76]) {
      const t = cupTipPose(plane, [], { Yaw, Pitch: -11 }, true);
      const along = t.center.reduce((v, n, i) => v + (n - plane.origin[i]) * plane.right[i], 0);
      assert.ok(Math.abs(along) > edge * plane.scale + (t.scale * tipWidth) / 2);
    }
  }
});
test("previews are separate, only owned cards can trigger an action, the aimed glass alone changes", () => {
  const { s, m, act, aim, click } = table();
  for (const cmd of ["book", "start:0"]) assert.ok(act(cmd));
  s.offer = ["ice", "strong", "worm"];
  assert.deepEqual(cards(s, m), []);
  assert.equal(menu(s, m).rows.filter((r) => r.beer).length, 0);
  assert.deepEqual(s.cups, []);
  m.focus = "cup:0";
  assert.match(words(tip(s, m, [])), /亚肯黑啤.*错乱之钟/);
  assert.equal(aim(m.focus), undefined);
  assert.deepEqual(
    s.offer.map((_, i) => label(s, i)),
    ["1", "5", "1"],
  );
  assert.ok(tag(s, 0, m).length);
  assert.ok(act("lock"));
  assert.deepEqual(cards(s, m), []);
  assert.equal(aim("cup:1"), undefined);
  assert.ok(act("ready"));
  assert.deepEqual(
    cards(s, m).map((c) => c.id),
    ["check", "check", "two"],
  );
  assert.equal(aim("card:0"), undefined);
  m.focus = "card:0";
  assert.match(words(tip(s, m, cards(s, m))), /需要醉度 1/);
  assert.equal(aim("card:3"), undefined);
  assert.equal(aim("cup:1"), "pickup:1");
  s.you = 1;
  assert.equal(aim("card:0"), undefined);
  assert.deepEqual(click("card:0"), ["arm:0"]);
  assert.equal(s.target, -1);
  assert.deepEqual(click("card:0"), ["use:0"]);
  assert.equal(s.target, 0);
  assert.equal(aim("board"), undefined);
  const i = s.cups.findIndex((c) => c.id === "ice");
  m.focus = "cup:" + i;
  assert.doesNotMatch(words(tip(s, m, cards(s, m))), /亚肯|错乱/);
  assert.equal(aim(m.focus), undefined);
  assert.deepEqual(click(m.focus), ["apply:" + i]);
  assert.equal(label(s, i), "1");
  assert.equal(cards(s, m).length, 2);
  assert.match(words(tip(s, m, cards(s, m))), /亚肯黑啤.*1 度.*下轮抽到.*错乱之钟/);
  assert.equal(aim(m.focus), "pickup:" + i);
  click("card:0");
  assert.equal(aim(m.focus), undefined);
  assert.deepEqual(click(m.focus), [], "an inspected cup cannot be inspected twice");
  assert.deepEqual(click(""), ["disarm"]);
  assert.ok(act("pickup:" + i));
  assert.deepEqual(cards(s, m), []);
  assert.ok(act("consume"));
  assert.deepEqual(cards(s, m), []);
  assert.ok(act("next"));
  assert.deepEqual(
    cards(s, m)
      .filter((c) => c.fresh)
      .map((c) => c.id),
    ["bell"],
  );
  assert.ok(act("collect"));
  assert.equal(s.phase, "mix");
  assert.deepEqual(cards(s, m), []);
});
test("coaster, rim and reticle shapes follow real pickup and card targets without step captions", () => {
  const { s, m, act, aim, click } = table();
  assert.ok(act("start:0"));
  const cues = () => [0, 1, 2].map((i) => cupCue(s, m, i));
  m.focus = "cup:1";
  assert.deepEqual(cues(), ["off", "preview", "off"]);
  assert.ok(act("lock"));
  assert.deepEqual(cues(), ["off", "off", "off"]);
  assert.ok(act("ready"));
  s.you = 6;
  s.hand = [{ id: "check" }, { id: "two" }];
  s.cups[0].known = true;
  assert.deepEqual(cues(), ["off", "take", "off"]);
  assert.equal(aim(m.focus), "pickup:1");
  assert.equal(marker(s, 1, m).filter((r) => r.key.startsWith("pip")).length, 2);
  m.focus = "card:0";
  const hover = face(cards(s, m)[0], true, true);
  assert.equal(hover.filter((r) => r.overlay).length, 12);
  assert.deepEqual(click(m.focus), ["arm:0"]);
  const hand = cards(s, m);
  assert.ok(hand[0].chosen && hand[1].aside);
  const ready = face(hand[0], false, true);
  assert.ok(ready.find((r) => r.key === "top-rim").h > hover.find((r) => r.key === "top-rim").h);
  assert.deepEqual(cues(), ["dim", "target", "target"]);
  assert.doesNotMatch(words([...tip(s, m, hand), ...menu(s, m).rows]), /左键|再点|瞄准|请选杯|拿杯/);
  assert.deepEqual(click("cup:0"), []);
  assert.ok(!marker(s, 0, m).some((r) => r.overlay));
  m.focus = "cup:1";
  assert.deepEqual(cues(), ["dim", "locked", "target"]);
  assert.equal(aim(m.focus), undefined);
  const corners = (i) => marker(s, i, m).filter((r) => r.key.startsWith("corner-"));
  assert.equal(corners(1).length, 8);
  assert.ok(corners(1)[0].w > corners(2)[0].w);
  assert.deepEqual(click(m.focus), ["use:0", "apply:1"]);
  assert.equal(s.played, 1);
  assert.equal(cupCue(s, m, 1), "take");
  m.focus = "card:0";
  assert.deepEqual(click(m.focus), ["arm:0"]);
  assert.deepEqual(cues(), ["dim", "dim", "dim"]);
  assert.deepEqual(click(m.focus), ["use:0"]);
  m.focus = "";
  assert.deepEqual(cues(), ["ready", "ready", "ready"]);
  for (const flag of ["paused", "menu", "alert", "error"]) {
    assert.equal(cupCue(s, { ...m, [flag]: true }, 1), "off");
  }
});
test("a hidden card never leaks its target type through the glass lights or marks before confirmation", () => {
  const { s, m, act, click } = table();
  for (const cmd of ["start:0", "lock", "ready"]) assert.ok(act(cmd));
  s.you = 6;
  s.hand = [{ id: "check", hidden: true }];
  m.focus = "cup:1";
  assert.deepEqual(click("card:0"), ["arm:0"]);
  const view = () => [0, 1, 2].map((i) => [cupCue(s, m, i), marker(s, i, m)]);
  const check = view();
  s.hand[0].id = "two";
  assert.deepEqual(view(), check);
  s.hand[0].id = "check";
  assert.deepEqual(click(m.focus), []);
  assert.deepEqual(click("card:0"), ["use:0"]);
  assert.equal(cupCue(s, m, 1), "locked");
});
test("no uninspected label, art or hint depends on cup order", () => {
  const { s, m, act } = table();
  m.theme = "local";
  m.originalNumbers = true;
  for (const cmd of ["book", "start:0", "lock", "ready"]) assert.ok(act(cmd));
  for (let i = 0; i < 3; i++) {
    const [before] = tag(s, i, m);
    assert.equal(before.number, "?");
    assert.equal(before.source, null);
    assert.ok(!before.text);
    m.focus = "cup:" + i;
    assert.deepEqual(tip(s, m, cards(s, m)), []);
    const [aimed] = tag(s, i, m);
    assert.ok(aimed.h > before.h);
    assert.equal(aimed.number, "?");
    assert.ok(aimed.tint.G > 0.75 && aimed.tint.B > 0.75, "focused glyph stays bright on the pink backdrop");
    m.focus = "";
  }
  const uninspected = () =>
    JSON.stringify([menu(s, m), cards(s, m), [0, 1, 2].map((i) => tag(s, i, m)), display(s, m)]);
  const a = uninspected();
  s.cups.reverse();
  assert.equal(uninspected(), a);
  s.cups[1].known = true;
  s.cups[1].value = 15;
  assert.deepEqual(
    tag(s, 1, m).map((r) => r.source),
    ["digit-1", "digit-5"],
  );
  m.focus = "cup:1";
  assert.deepEqual(
    tag(s, 1, m).map((r) => r.source),
    ["focus-1", "focus-5", "digit-1", "digit-5"],
  );
  s.cups[1].value = -3;
  assert.ok(tag(s, 1, m).some((r) => r.key === "minus"));
  for (const n of [-99, 10, 1, 99, 297, 888]) {
    s.cups[1].value = n;
    const rows = tag(s, 1, m);
    assert.ok(rows.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 400 && r.y + r.h <= 360));
    assert.equal(rows.filter((r) => r.halo).length, String(Math.abs(n)).length);
  }
});
test("tips show the exact effect, never on card faces, and stay away from the selected mug", () => {
  const { s, m, act } = table();
  for (const cmd of ["book", "start:0", "lock", "ready"]) assert.ok(act(cmd));
  s.you = 11;
  s.hand = [{ id: "bless" }, { id: "check", hidden: true }, { id: "liver", rank: 3, life: 1 }];
  s.rules = ["blind"];
  const hand = cards(s, m);
  assert.equal(hand[1].beer, null);
  assert.equal(face(hand[1], true, true).find((r) => r.art).art, "back");
  assert.equal(hand[2].action, "");
  assert.equal(face(hand[2], false, true).find((r) => r.art).art, "liver-3");
  assert.equal(hand[0].beer, "fire");
  assert.equal(face(hand[0], true, false).find((r) => r.beer).beer, "fire");
  for (let i = 0; i < hand.length; i++) {
    assert.ok(face(hand[i], true, true).every((r) => !r.text));
    assert.ok(face(hand[i], false, false).every((r) => !r.text || r.text === hand[i].title));
    m.focus = "card:" + i;
    const hint = words(tip(s, m, hand));
    assert.ok(hint.includes(hand[i].desc));
    if (i === 1) assert.doesNotMatch(hint, /查验/);
  }
  const plane = handPlane(center, eye),
    poses = handPoses(plane, hand);
  for (const Yaw of [-112, -78]) {
    const t = cupTipPose(plane, poses, { Yaw, Pitch: -10 });
    assert.ok(
      Math.hypot(...t.center.map((v, i) => v - plane.origin[i])) >
        plane.scale * (poses[0].halfSpan + cardWidth / 2 + tipWidth / 2),
    );
  }
});
test("over-cap hands page only genuine entries, pay for each discard and cannot skip to a reroll", () => {
  const { s, m, act, aim } = table();
  act("book");
  act("start:0");
  s.phase = "discard";
  s.hand = Array.from({ length: 7 }, (_, i) => ({ id: i === 6 ? "kiss" : "check" }));
  s.report = { offerRule: false };
  assert.equal(cards(s, m).length, 6);
  assert.equal(aim("menu:page"), "page");
  assert.ok(act("page"));
  assert.deepEqual(
    cards(s, m).map((c) => c.id),
    ["kiss"],
  );
  assert.equal(aim("card:0"), undefined);
  assert.deepEqual(clicks(s, m, "card:0", cards(s, m)), ["arm:6"]);
  assert.ok(act("arm:6"));
  assert.deepEqual(clicks(s, m, "card:0", cards(s, m)), ["discard:6"]);
  assert.equal(aim("card:1"), undefined);
  assert.equal(act("order"), false);
  assert.ok(act("discard:6"));
  assert.equal(m.page, 0);
  assert.equal(aim("menu:page"), undefined);
  assert.ok(act("discard:0"));
  assert.ok(act("discard:1"));
  assert.equal(s.hand.length, 4);
  assert.equal(s.coins, 9);
  assert.equal(s.phase, "mix");
});
test("pause preserves the drink, reveal, timer and cards, including a fresh panel after travel", () => {
  const { s, m, act, aim } = table();
  act("book");
  act("start:0");
  for (const stage of ["mix", "pour", "play", "held", "reveal"]) {
    assert.equal(s.phase, stage);
    const state = snapshot(s);
    assert.ok(freeze(s, m, 600));
    assert.equal(active(s, m), false);
    assert.equal(timer(s, m, 110000), "");
    assert.deepEqual(s, state);
    assert.equal(aim("board"), "resume");
    assert.equal(aim("cup:0"), undefined);
    assert.deepEqual(cards(s, m), []);
    m.alert = "正忙";
    assert.equal(resume(s, m, 1600), false);
    m.alert = "";
    assert.ok(resume(s, m, 2000));
    assert.equal(resume(s, m, 2001), false);
    const reload = panel(state);
    assert.ok(resume(state, reload, 10000));
    if (stage === "pour" || stage === "reveal") assert.ok(reload.due > 10000);
    if (stage === "mix") act("lock");
    if (stage === "pour") act("ready");
    if (stage === "play" || stage === "held") act("pickup:1");
    if (stage === "held") act("consume");
  }
});
test("both meters keep their original slots when the first point lands and when scores reset", () => {
  const { s, m, act } = table();
  assert.ok(act("start:0"));
  const bars = (you, bot) => display(s, { ...m, shownScore: [you, bot, 22] }).filter((r) => r.paper);
  const empty = bars(0, 0);
  assert.equal(empty.length, 12);
  for (const [you, bot] of [
    [1, 0],
    [1, 1],
    [10, 11],
    [1000, 2000],
    [0, 0],
  ]) {
    const rows = bars(you, bot);
    assert.deepEqual(
      rows.map((r) => r.key),
      empty.map((r) => r.key),
    );
    for (const [id, n] of [
      ["l", bot],
      ["r", you],
    ]) {
      const bar = rows.find((r) => r.key === id + "-meter");
      assert.equal(bar.h > 0, n > 0);
      assert.equal(bar.y + bar.h, 775);
    }
  }
});
test("the scoreboard contains only scores and headings, even on payments, focus, alerts or results", () => {
  const { s, m, act, aim } = table();
  m.theme = "local";
  m.localTitle = "新酒保";
  const heading = display(s, m).filter((row) => row.text);
  assert.deepEqual(
    heading.map((row) => row.text),
    ["新酒保"],
  );
  assert.ok(heading[0].x + heading[0].w < 408);
  m.localTitle = "Guest";
  m.originalNumbers = true;
  s.tier = 3;
  m.credits = 100;
  const keys = () =>
    display(s, m)
      .filter((r) => r.mark)
      .map((r) => r.mark);
  function scoresOnly() {
    for (const row of display(s, m)) {
      assert.ok(!row.text && !row.beer && !row.source);
      assert.ok(row.x >= 0 && row.x + row.w <= 820 && row.y >= 0 && row.y + row.h <= 900);
    }
  }
  s.tier = s.highest = 99;
  assert.deepEqual(keys(), ["Guest", "D0", "Rule", "D2", "D5", "D8", "You", "D0", "Rule", "D1", "D4", "D4"]);
  for (const cmd of ["book", "back", "start:0", "order", "lock", "ready", "pickup:0", "consume", "next"]) {
    assert.ok(act(cmd));
    scoresOnly();
    m.alert = "存档不可用";
    scoresOnly();
    m.alert = "";
    m.focus = "board";
    scoresOnly();
  }
  m.shownScore = [302, 724, 48];
  scoresOnly();
  assert.deepEqual(keys().slice(1, 4), ["D7", "D2", "D4"]);
});
test("full dance floor and walkway preserve a game without extending E or dragging cards", () => {
  const bar = { X: 2312.588, Y: -693.617, Z: -599.519 };
  const pos = (x, y, z = 47) => ({ X: bar.X + x, Y: bar.Y + y, Z: bar.Z + z });
  for (let k = 0; k < 72; k++) {
    const a = (2 * Math.PI * k) / 72;
    const eye = pos(38 + 480 * Math.cos(a), 829 + 480 * Math.sin(a), 109);
    assert.ok(inPlayArea(bar, eye));
    assert.equal(sight(bar, eye, { Yaw: -90, Pitch: -4 }, []).near, false);
    const parked = tableView(bar, eye);
    assert.ok(Math.abs(parked.X - bar.X) < 0.001 && Math.abs(parked.Y - bar.Y - 173) < 0.001);
  }
  for (const eye of [pos(320, 335), pos(-314, 560), pos(0, 1080)]) assert.ok(inPlayArea(bar, eye));
  for (const eye of [pos(0, -30), pos(0, 1440), pos(-490, 510), pos(0, 780, 210)])
    assert.ok(!inPlayArea(bar, eye));
  const eye = pos(0, 265);
  assert.equal(tableView(bar, eye), eye);
});

test("a fan has constant angular dimensions at all counter seats during a lift", () => {
  const hand = Array.from({ length: 6 }, () => ({}));
  const bar = { X: 2312, Y: -693, Z: -599 };
  for (const amount of [0, 0.3, 1]) {
    let reference;
    for (const [x, y, z] of [
      [0, 102, 54],
      [16, 115, 41],
      [-47, 135, 34],
      [88, 160, 46],
      [-102, 220, 68],
      [0, 261, 26],
    ]) {
      const plane = handPlane(bar, { X: bar.X + x, Y: bar.Y + y, Z: bar.Z + z });
      const cards = handPoses(
        plane,
        hand,
        hand.map(() => amount),
      );
      const angles = cards.map((p) =>
        Math.atan2(cardWidth * p.scale, Math.hypot(...p.center.map((n, i) => n - [x, -y, z][i]))),
      );
      reference ??= angles;
      angles.forEach((v, k) => assert.ok(Math.abs(v - reference[k]) < 1e-9));
    }
  }
});
