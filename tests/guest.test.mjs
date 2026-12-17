import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../js/game.js";
import { cardCount, guestCenter, facePlayer } from "../js/controls.js";
import { panel, cards, transition, intent } from "../js/session.js";
import {
  custom,
  house,
  resident,
  cues,
  revealDuration,
  preferences,
  director,
  decision,
  localFrame,
  parseTheme,
  pose,
} from "../js/guest.js";
import { makeStage } from "../js/stage.js";
import { manifest as testShow } from "./show-fixture.mjs";

import { menu } from "../js/menu.js";
import { table } from "./table-fixture.mjs";
const clip = (frames = 1, fps = 10, sound = false) => ({ frames, fps, sound });
const data = (extra = {}) => ({
  version: 1,
  name: "吧台特调",
  set: "set-012345abcdef",
  clips: { idle: clip(4), drink: clip(8, 10, true), select: clip(6, 10, true), tipsy: clip(2) },
  icons: { ice: true, shady: true },
  ...extra,
});
const parse = (x) => parseTheme(JSON.stringify(x));
const fixture = () => parse(data());
const meta = (theme = custom) => ({ ...panel(), theme, localTitle: "吧台特调" });
const play = () => table({ level: 7, turn: 2, offer: ["ice", "giant", "worm"], hand: ["bell"] });

test("local manifest accepts bounded frame counts and never resolves arbitrary paths or card identifiers", () => {
  const m = fixture();
  assert.equal(m.name, "吧台特调");
  assert.deepEqual(m.icons, ["ice"]);
  assert.deepEqual(m.clips.drink, clip(8, 10, true));
  assert.equal(parse(data({ clips: { idle: clip(), unexpected: clip(31) } })).clips.unexpected, undefined);
  for (const file of [null, {}, 8, "{", "".padEnd(8300, " ") + JSON.stringify(data())])
    assert.equal(parseTheme(file), null);
  for (const set of [
    "../set-012345abcdef",
    "set-012345abcde",
    "set-012345abcdef/",
    "C:/APP",
    "http://host",
    7,
  ])
    assert.equal(parse(data({ set })), null);
  for (const name of ["", "    ", "<bad>", "a\nb", "abcdefghijk", false])
    assert.equal(parse(data({ name })), null);
  for (const clips of [
    {},
    { idle: clip(-1) },
    { idle: clip(91) },
    { idle: clip(1, 31) },
    { idle: clip(1, 0) },
    { idle: clip(1.1) },
    { idle: clip(), pour: {} },
    Object.fromEntries(cues.map((x) => [x, clip(61)])),
  ]) {
    assert.equal(parse(data({ clips })), null);
  }
  assert.equal(parse(data({ version: 2 })), null);
  assert.deepEqual(preferences('{"theme":"local","muted":true}', null), {
    theme: resident,
    localTitle: "",
    muted: true,
  });
  assert.equal(preferences("???", m).theme, resident);
  assert.equal(preferences('{"theme":"amber"}', null).theme, house);
});

test("theme selection and mute stay on the dispenser, without a buy-in or a deal", () => {
  const s = initial(456),
    m = meta(resident),
    before = structuredClone(s);
  const act = (id) => transition(s, m, id, 0);
  const aim = (i) => intent(s, m, "menu:" + i, cards(s, m), menu(s, m).links)?.[0];
  assert.equal(act("theme"), false);
  assert.ok(act("book"));
  m.credits = 500;
  m.localAudio = true;
  assert.equal(aim("theme"), "theme");
  assert.ok(act(aim("theme")));
  assert.equal(m.theme, custom);
  assert.equal(aim("mute"), "mute");
  assert.ok(act(aim("mute")));
  assert.ok(m.muted);
  assert.ok(act(aim("theme")));
  assert.equal(m.theme, house);
  assert.equal(aim("mute"), undefined);
  assert.ok(act(aim("theme")));
  assert.equal(m.theme, resident);
  assert.equal(act("quote:100"), false);
  assert.equal(act("start:100"), false);
  assert.equal(aim("quote:100"), undefined);
  assert.deepEqual(s, before);
  assert.ok(act("back"));
  assert.ok(act("start:0"));
  assert.equal(act("theme"), false);
  assert.equal(s.stake, 0);
  assert.equal(cardCount, 6);
});
test("guest faces the viewer in all three dimensions using the actual bar coordinates", () => {
  const bar = { X: 121, Y: 25, Z: 7 };
  const [x, y, z] = guestCenter;
  for (const dx of [-110, 0, 110])
    for (const dz of [-40, 0, 60]) {
      const rot = facePlayer(bar, { X: bar.X + x + dx, Y: bar.Y - y + 200, Z: bar.Z + z + dz });
      assert.ok(Math.abs(rot.Yaw - (Math.atan2(200, dx) * 180) / Math.PI) < 1e-7);
      assert.ok(Math.abs(rot.Pitch - (Math.atan2(dz, Math.hypot(dx, 200)) * 180) / Math.PI) < 1e-7);
      assert.equal(rot.Roll, 0);
    }
});
test("native selection, cheers, drinking, drunkenness and result follow table time without peeking at hidden cups", () => {
  const s = play(),
    m = meta();
  assert.equal(decision(s, m, 50), "idle");
  assert.equal(decision(s, { ...m, booking: true }, 50), "idle");
  assert.equal(decision({ ...s, phase: "pour" }, m, 50), "pour");
  m.focus = "cup:0";
  assert.equal(decision(s, m, 50), "select");
  assert.equal(decision({ ...s, taken: [0] }, m, 50), "idle");
  assert.equal(decision({ ...s, phase: "held" }, m, 50), "cheers");
  const reveal = { ...s, phase: "reveal", report: { delta: [1, 6] } };
  const sample = (state, ms) => decision(state, { ...m, due: revealDuration(state, m) }, ms);
  assert.equal(revealDuration(reveal, meta(resident)), 4200);
  assert.equal(sample(reveal, 2699), "cheers");
  assert.equal(sample(reveal, 2700), "drink");
  assert.equal(sample(reveal, 4319), "drink");
  assert.equal(sample(reveal, 4320), "tipsy");
  reveal.report.delta[1] = 5;
  assert.equal(sample(reveal, 4320), "idle");
  assert.equal(sample({ ...reveal, bot: 14 }, 4320), "tipsy");
  for (const outcome of ["win", "loss", "draw"]) {
    assert.equal(sample({ ...reveal, outcome }, 4319), "drink");
    assert.equal(sample({ ...reveal, outcome }, 4320), outcome);
  }
  for (const state of [{ paused: true }, { theme: resident }, { error: "read" }, { alert: "busy" }])
    assert.equal(decision(s, { ...m, ...state }, 50), null);
  for (const phase of ["dock", "result"]) assert.equal(decision({ ...s, phase }, m, 50), null);
  assert.deepEqual(
    [0, 330, 1290].map((t) => pose("drink", t)),
    [3, 4, 3],
  );
  assert.deepEqual(
    [0, 1000, 2000].map((t) => pose("pour", t)),
    [0, 1, 2],
  );
});
test("one-shot animations hold their last frame, loops repeat silently and menus suspend the clock", () => {
  const m = meta(),
    s = play(),
    a = director(),
    local = fixture(),
    at = (t) => a.sample(s, m, t, local);
  assert.equal(localFrame(local, "drink", 6000), "drink-07");
  assert.equal(localFrame(local, "tipsy", 340), "tipsy-01");
  assert.equal(localFrame(local, "cheers", 500), "idle-01");
  assert.equal(localFrame(local, "win", 550), "tipsy-01");
  assert.equal(at(300).frame, "idle-00");
  m.focus = "cup:1";
  assert.equal(at(360).cue, "idle");
  assert.deepEqual(at(700), { cue: "select", frame: "select-00", sound: true });
  assert.equal(at(840).sound, false);
  m.menu = true;
  assert.equal(at(850), undefined);
  m.menu = false;
  assert.equal(at(2850).frame, "select-01");
  assert.equal(at(3300).frame, "select-05");
  m.focus = "";
  at(3400);
  m.focus = "cup:2";
  assert.equal(at(3500).sound, false);
  m.focus = "";
  at(3520);
  m.focus = "cup:1";
  assert.equal(at(3600).sound, false);
  a.notify("use", 3700);
  assert.equal(at(3700).cue, "card");
  assert.equal(at(4489).cue, "card");
  assert.equal(at(4490).cue, "idle");
  assert.equal(at(4820).cue, "select");
  m.muted = true;
  m.focus = "";
  at(6400);
  m.focus = "cup:1";
  assert.equal(at(6900).sound, false);
  m.paused = true;
  assert.equal(at(7000), null);
});
test("wide themed clips are preferred only without a saved choice and do not change the rules", () => {
  const local = parse(
    data({
      layout: "wide",
      preferred: true,
      portraits: true,
      clips: {
        idle: clip(4),
        welcome: { ...clip(4), end: "idle" },
        select: clip(4),
        selectTipsy: { ...clip(7, 10, true), end: "hold" },
        cheers: clip(3, 10, true),
        cheersTipsy: clip(3, 10, true),
        drinkTipsy: clip(4, 10, true),
        tipsy: clip(6, 10, true),
      },
    }),
  );
  assert.equal(local.aspect, 4 / 3);
  assert.equal(preferences(null, local).theme, custom);
  assert.equal(preferences('{"theme":"lloyd"}', local).theme, resident);
  const s = play(),
    m = meta(),
    a = director();
  m.booking = true;
  assert.equal(a.sample(s, m, 0, local).cue, "welcome");
  assert.equal(a.sample(s, m, 501, local).frame, "idle-01");
  m.booking = false;
  m.focus = "cup:1";
  assert.equal(a.sample(s, m, 580, local).cue, "idle");
  assert.equal(a.sample(s, m, 920, local).cue, "select");
  s.phase = "held";
  assert.equal(a.sample(s, m, 1400, local).cue, "cheers");
  s.phase = "reveal";
  s.bot = 16;
  s.report = { delta: [1, 6] };
  m.due = 2000 + revealDuration(s, m);
  assert.equal(a.sample(s, m, 2050, local).sound, false);
  assert.equal(a.sample(s, m, 4290, local).cue, "cheers");
  assert.equal(a.sample(s, m, 4700, local).cue, "drinkTipsy");
  assert.equal(a.sample(s, m, 6320, local).cue, "tipsy");
  s.phase = "play";
  s.report = null;
  a.sample(s, m, 7600, local);
  assert.equal(a.sample(s, m, 8000, local).cue, "selectTipsy");
  assert.equal(a.sample(s, m, 9120, local).frame, "selectTipsy-06");
  assert.equal(a.sample(s, m, 9950, local).cue, "tipsy");
  m.focus = "";
  assert.equal(a.sample(s, m, 10200, local).sound, false);
});

function engine(t, manifest = data(), settings = { theme: custom }, show = null) {
  const files = new Map(),
    failed = new Set(),
    voices = [],
    loads = [],
    logs = [],
    live = new Set(),
    calls = [];
  const dir = "C:/Test/FSD/Saved/Mods/FurnaceShift/";
  const env = {
    getGameDirectory: () => "C:/Test/FSD",
    readFile: (k) => files.get(k),
    writeFile: (k, x) => {
      files.set(k, x);
      return true;
    },
    playSoundFile: (path, opt) => {
      voices.push({ path, opt });
      return true;
    },
  };
  for (const [key, value] of Object.entries(env)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    });
    globalThis[key] = value;
  }
  files.set(dir + "guest.json", JSON.stringify(settings));
  files.set(dir + "Theme/theme.json", JSON.stringify(manifest));
  if (show) files.set(dir + "Theme/" + manifest.set + "/show.json", JSON.stringify(show));
  const decorations = [{ show: false }, { show: true }],
    mesh = { show: true, children: decorations },
    part = { show: false },
    img = {};
  const actor = Object.fromEntries(
    ["RoseBar", "RoseLeft", "RoseRight", "RoseSoft", "RoseCounter"].map((k) => [k, { show: false }]),
  );
  const r = { actor, bar: { BartenderMesh: mesh }, meta: panel(), pc: {}, pos: { X: 0, Y: 0, Z: 0 } };
  function bitmap(key) {
    loads.push(key);
    if (failed.has(key)) return null;
    return {
      key,
      AddToRoot() {
        live.add(this);
      },
      RemoveFromRoot() {
        live.delete(this);
        this.dead = true;
      },
    };
  }
  const api = {
    find: () => ({}),
    asset: (path) => bitmap(path),
    log: (x) => logs.push(x),
    prop: (o, k) => o?.[k],
    valid: (o) => !!o && !o.dead,
    call(o, id, ...v) {
      calls.push(id);
      switch (id) {
        case "SetBrushFromTexture":
          o.brush = v[0];
          return;
        case "SetDrawSize":
          part.DrawSize = v[0];
          return;
        case "K2_SetWorldLocation":
          part.location = v[0];
          return;
        case "K2_SetWorldRotation":
          part.rot = v[0];
          return;
        case "SetWorldScale3D":
          part.scale = v[0];
          return;
        case "SetVisibility":
          o.show = v[0];
          return;
        case "IsVisible":
          return o.show;
        case "GetNumChildrenComponents":
          return o.children?.length || 0;
        case "GetChildComponent":
          return o.children[v[0]];
        case "ImportFileAsTexture2D":
          return bitmap(v[1]);
        default:
          throw Error("unexpected call " + id);
      }
    },
  };
  const stage = makeStage(r, part, api);
  const views = { sprite: img };
  for (const row of stage.rows) row.accept((views[row.key] ??= {}));
  const eye = { X: 0, Y: 160, Z: 50 };
  return {
    stage,
    files,
    dir,
    mesh,
    part,
    img,
    views,
    decorations,
    live,
    r,
    eye,
    logs,
    voices,
    loads,
    failed,
    calls,
  };
}

test("render and voice callbacks fire on cue changes, preserve hidden attachments and release every imported texture", (t) => {
  const { stage, files, dir, mesh, part, img, decorations, live, r, eye, voices, loads, logs } = engine(
    t,
    data({ layout: "wide", portraits: true }),
  );
  const s = play(),
    tick = (n) => stage.update(s, eye, n),
    m = r.meta;
  tick(0);
  assert.ok(part.show);
  assert.equal(mesh.show, false);
  assert.deepEqual(
    decorations.map((c) => c.show),
    [false, false],
  );
  assert.equal(part.scale.Y, (part.scale.Z * 4) / 3);
  const once = part.rot;
  tick(30);
  assert.equal(part.rot, once);
  assert.equal(loads.length, 1);
  assert.ok(img.brush.key.endsWith("/idle-00.png"));
  eye.X = 100;
  tick(40);
  assert.ok(part.rot.Yaw < once.Yaw);
  assert.ok(!stage.portrait("ice"));
  assert.ok(stage.icon("ice"));
  assert.ok(!stage.portrait("smart"));
  assert.equal(stage.icon("smart"), null);
  assert.equal(stage.icon("ice"), stage.icon("ice"));
  m.focus = "cup:1";
  tick(200);
  tick(300);
  tick(520);
  assert.equal(voices.length, 1);
  assert.deepEqual(voices[0], {
    path: dir + "Theme/set-012345abcdef/select.wav",
    opt: { async: true, loop: false, noStop: true },
  });
  m.muted = true;
  stage.notify("mute", 560);
  assert.equal(JSON.parse(files.get(dir + "guest.json")).muted, true);
  stage.restore();
  assert.ok(mesh.show);
  assert.ok(!part.show);
  assert.deepEqual(
    decorations.map((c) => c.show),
    [false, true],
  );
  tick(2000);
  assert.equal(voices.length, 1);
  m.theme = house;
  stage.notify("theme", 2010);
  assert.equal(live.size, 0);
  tick(2100);
  tick(2480);
  m.focus = "";
  tick(3150);
  assert.equal(live.size, 2);
  assert.ok(img.brush.key.endsWith("T_Guest_0"));
  stage.remove();
  assert.equal(live.size, 0);
  assert.ok(mesh.show);
  assert.ok(!part.show);
  assert.deepEqual(logs, []);
  assert.deepEqual([...files.keys()], [dir + "guest.json", dir + "Theme/theme.json"]);
});

test("missing optional images fall back once, a missing default restores the robot and all visible parts", (t) => {
  const { stage, r, eye, failed, dir, img, mesh, part, live, logs } = engine(t);
  const prefix = dir + "Theme/set-012345abcdef/";
  const s = play();
  failed.add(prefix + "select-00.png");
  r.meta.focus = "cup:1";
  stage.update(s, eye, 0);
  assert.equal(img.brush.key, prefix + "idle-00.png");
  stage.update(s, eye, 330);
  stage.update(s, eye, 375);
  assert.equal(logs.length, 1);
  stage.update(s, eye, 445);
  assert.equal(img.brush.key, prefix + "select-01.png");
  stage.notify("theme", 450);
  failed.add(prefix + "idle-00.png");
  r.meta.focus = "";
  stage.update(s, eye, 520);
  assert.ok(mesh.show);
  assert.ok(!part.show);
  assert.equal(live.size, 0);
  assert.equal(r.meta.theme, resident);
  assert.ok(r.dirty);
  assert.match(logs.at(-1), /回退/);
  stage.remove();
});

test("a long animation has a bounded working set even across collection and reentry", (t) => {
  const { stage, live, eye, loads, img } = engine(t, data({ clips: { idle: clip(60, 10) } }));
  const s = play();
  for (let k = 0; k < 132; k++) {
    stage.update(s, eye, k * 100);
    assert.ok(live.has(img.brush));
    assert.ok(live.size <= 48);
  }
  assert.equal(live.size, 48);
  assert.equal(loads.length, 132);
  stage.remove();
  assert.equal(live.size, 0);
});
test("compact themes release pink lighting on pause, fallback, switch or teardown", (t) => {
  const { stage, r, eye, mesh, part } = engine(t, data({ lighting: "rose" }));
  const s = play(),
    m = r.meta;
  const check = (on) => {
    for (const component of Object.values(r.actor)) assert.equal(component.show, on);
  };
  check(false);
  stage.update(s, eye, 100);
  check(true);
  assert.ok(part.show);
  m.paused = true;
  stage.update(s, eye, 300);
  check(false);
  assert.ok(mesh.show);
  m.paused = false;
  stage.update(s, eye, 500);
  check(true);
  m.theme = house;
  stage.notify("theme", 540);
  stage.update(s, eye, 560);
  check(false);
  assert.ok(part.show);
  m.theme = resident;
  stage.notify("theme", 640);
  stage.update(s, eye, 660);
  check(false);
  assert.ok(mesh.show);
  m.theme = custom;
  stage.notify("theme", 700);
  stage.update(s, eye, 710);
  check(true);
  m.error = "IO";
  stage.update(s, eye, 720);
  check(false);
  m.error = "";
  stage.update(s, eye, 810);
  check(true);
  stage.remove();
  check(false);
});
test("unthemed light stays untouched for generic local art", (t) => {
  const { stage, r, eye, part } = engine(t);
  stage.update(play(), eye, 0);
  assert.ok(part.show);
  for (const c of Object.values(r.actor)) assert.ok(!c.show);
  stage.remove();
});
test("an active full theme persists through walking away, turning and pausing, with one lit world component", (t) => {
  const { r, part, views, mesh, stage, live, loads } = engine(
    t,
    data({ performance: 1, lighting: "rose" }),
    { theme: custom, muted: true },
    { ...testShow(), stand: true },
  );
  const s = initial(120),
    m = r.meta;
  const tick = (n, X, Y) => stage.update(s, { X, Y, Z: 35 }, n);
  assert.ok(stage.permanent);
  tick(80, -760, 529);
  assert.ok(part.show && !mesh.show);
  assert.equal(views.standing.show, 0);
  assert.equal(views.sprite.show, 1);
  assert.equal(r.actor.RoseBar.show, false);
  assert.ok(views.standing.brush.key.endsWith("/stand.png"));
  assert.deepEqual(part.DrawSize, { X: 618, Y: 1200 });
  assert.equal(part.rot.Pitch, 0);
  const outside = part.rot.Yaw;
  tick(250, 48, 813);
  assert.equal(r.actor.RoseBar.show, true);
  assert.ok(part.rot.Yaw < outside);
  r.near = true;
  m.alert = "酒吧正忙";
  stage.interrupt();
  tick(440, 5, 115);
  assert.ok(part.show && !mesh.show);
  assert.equal(loads.length, 1);
  m.alert = "";
  m.booking = true;
  stage.notify("book", 500);
  tick(540, 8, 132);
  assert.equal(views.standing.show, 1);
  assert.equal(views.sprite.show, 0);
  assert.deepEqual(part.DrawSize, { X: 1068, Y: 600 });
  assert.ok(views.sprite.brush.key.includes("/clip-"));
  assert.ok(part.show && !mesh.show);
  stage.interrupt();
  m.booking = false;
  m.paused = true;
  r.near = false;
  tick(600, 80, 610);
  assert.ok(part.show && !mesh.show);
  assert.equal(views.standing.show, 0);
  assert.equal(r.actor.RoseLeft.show, true);
  assert.equal(part.location.Z, -4.5);
  tick(820, 780, 610);
  assert.ok(part.show && !mesh.show);
  assert.equal(r.actor.RoseBar.show, false);
  m.theme = resident;
  stage.notify("theme", 940);
  tick(970, 18, 152);
  assert.ok(!part.show && mesh.show);
  assert.equal(live.size, 0);
  stage.remove();
});

test("a late seasonal mesh and attachments never cancel a resident theme", (t) => {
  const { stage, r, mesh, part, eye, logs } = engine(
    t,
    data({ performance: 1, lighting: "rose" }),
    { theme: custom, muted: true },
    { ...testShow(), stand: true },
  );
  const s = initial(120);
  r.bar.BartenderMesh = null;
  stage.update(s, eye, 0);
  assert.ok(stage.permanent && part.show);
  r.bar.BartenderMesh = mesh;
  stage.update(s, eye, 1600);
  assert.equal(mesh.show, false);
  const scarf = { show: true },
    disabled = { show: false };
  mesh.children.push(scarf, disabled);
  mesh.show = true;
  stage.update(s, eye, 3200);
  assert.ok(!mesh.show && !scarf.show && !disabled.show);
  const replacement = { show: true };
  r.bar.BartenderMesh = replacement;
  stage.update(s, eye, 4800);
  assert.ok(!replacement.show && part.show && stage.permanent);
  assert.ok(!logs.some((s) => s.includes("回退")));
  stage.remove();
  assert.ok(replacement.show && mesh.show && scarf.show && !disabled.show);
});

test("an old performance index explains why music and the resident profile are unavailable", (t) => {
  const { stage, logs } = engine(t, data({ performance: 1 }), { theme: custom }, { version: 1 });
  assert.ok(logs.some((text) => /show\.json 版本 1.*版本 2.*迁移/.test(text)));
  assert.ok(!stage.permanent);
  stage.remove();
});

test("lite themes also hold non-idle gestures and loop their result, even with conflicting legacy end tags", () => {
  const local = parse(
    data({
      clips: {
        idle: clip(3),
        cheers: { ...clip(3), end: "idle" },
        drink: { ...clip(4), end: "loop" },
        pour: { ...clip(2), end: "loop" },
        win: { ...clip(3), end: "hold" },
      },
    }),
  );
  assert.equal(localFrame(local, "cheers", 6100), "cheers-02");
  assert.equal(localFrame(local, "pour", 6200), "pour-01");
  assert.equal(localFrame(local, "drink", 6000), "drink-03");
  assert.equal(localFrame(local, "win", 6100), "win-01");
});
