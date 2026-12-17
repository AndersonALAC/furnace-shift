import test from "node:test";
import assert from "node:assert/strict";
import { radioDistance, radioPanel, captions, shoutLayout } from "../js/radio.js";

const line = { clip: { name: "exampleLine1", ms: 5800 }, at: 1000 };
const table = new Map([
  [line.clip.name, "台词甲"],
  ["exampleLine2", "台词乙"],
]);
function hud() {
  const pc = {},
    lib = {},
    r = { pc, lib, viewport: { map: "LVL_SpaceRig" } },
    api = {},
    events = [],
    panels = [],
    logs = [],
    icon = {};
  const native = { ManuallyControlled: false, visible: false, GetFullName: () => "/Engine/Transient.Native" };
  const others = [native];
  let now = 0;
  Object.assign(api, {
    find: (n) => n,
    asset: (n) => n,
    valid: (o) => !!o && !o.dead,
    prop: (o, k) => o[k],
    set: (o, k, v) => (o[k] = v),
    log: (v) => logs.push(v),
    dialogues: () => others,
    call: (obj, cmd, ...args) => {
      events.push({ cmd, obj, args });
      switch (cmd) {
        case "Create": {
          if (r.viewport.loading) throw Error("switching");
          const w = { GetFullName: () => "/Engine/Transient.Manual", CharacterIcon: {}, ClassLabel: {} };
          panels.push(w);
          others.push(w);
          return w;
        }
        case "GetCurrentLevelName":
          assert.strictEqual(args[0], r.viewport);
          return r.viewport.map;
        case "GetTimeSeconds":
          return now / 1000;
        case "AddToViewport":
          obj.attached = true;
          return;
        case "IsInViewport":
          return !!obj.attached;
        case "SetVisibility":
          obj.visible = args[0] !== 1;
          return;
        case "SetAnchorsInViewport":
          obj.anchor = args[0].Minimum.X;
          return;
        case "IsVisible":
          return obj.visible;
        case "SetImage":
          obj.image = args[0];
          return;
        case "SetText":
          obj.text = args[0];
          return;
        case "OnMissionShout":
          obj.visible = true;
          obj.line = args[0];
          obj.seconds = args[1];
          return;
        case "SetProgress":
          obj.progress = args[0];
          return;
        case "RemoveFromParent":
          if (obj.refuse) throw Error("viewport switching");
          if (r.viewport.map !== "LVL_SpaceRig" || obj.busy) return;
          obj.attached = false;
          obj.visible = false;
          return;
      }
    },
  });
  const player = radioPanel(r, api, table, () => icon);
  const tick = (ms, distance, v = line, blocked = false) => {
    now = ms;
    player.update(v, distance, ms, blocked);
  };
  return { player, api, r, events, panels, logs, icon, native, tick };
}
test("join an existing line, don't regenerate UI at the range boundary, give mission control priority", () => {
  const { tick, panels, icon, native, player, events } = hud();
  tick(1000, 385);
  tick(2000, 423);
  assert.equal(panels.length, 0);
  tick(3400, 480);
  const first = panels[0];
  assert.equal(first.CharacterIcon.image, icon);
  assert.equal(first.ClassLabel.text, "Guest");
  assert.equal(first.line, "台词甲");
  assert.ok(first.ManuallyControlled);
  assert.equal(first.seconds, 5.8);
  assert.ok(Math.abs(first.progress - 2.4 / 5.3) < 1e-9);
  assert.equal(first.StartTime, 1);
  tick(3650, 405);
  tick(3700, 412);
  tick(3800, 368);
  assert.equal(panels.length, 1);
  assert.equal(first.visible, true);
  tick(3900, 359);
  assert.equal(first.visible, false);
  tick(4050, 390);
  assert.equal(panels.length, 1);
  tick(4350, 540);
  assert.equal(panels.length, 2);
  native.visible = true;
  tick(4600, 481);
  assert.equal(panels[1].visible, false);
  tick(5100, 479);
  assert.equal(panels.length, 2);
  native.visible = false;
  tick(5400, 750);
  assert.equal(panels.length, 3);
  assert.equal(panels[2].line, "台词甲");
  assert.ok(events.filter((x) => x.obj === native).every((v) => v.cmd === "IsVisible"));
  tick(5450, 750, { at: 5450, clip: { name: "exampleLine2", ms: 1100 } });
  assert.equal(panels[2].visible, false);
  assert.equal(panels[3].line, "台词乙");
  tick(6600, 770, null);
  tick(7050, 740, null);
  assert.equal(panels[3].visible, false);
  tick(7550, 530, line, true);
  assert.equal(panels.length, 4);
  player.reset();
  assert.ok(!panels.some((p) => p.visible));
});
test("malformed or absent private subtitles neither invent a line nor break the voice", () => {
  const src = [line.clip, { name: "exampleLine2" }, { name: "exampleLine3" }];
  const json = JSON.stringify({
    version: 1,
    language: "zh-Hans",
    lines: { exampleLine1: " 一 ", exampleLine2: "<b>script", exampleLine3: "\n", END_0: "no" },
  });
  assert.deepEqual([...captions(json, src)], [["exampleLine1", "一"]]);
  for (const raw of ["", null, undefined, "[1,2]", "{", "!".repeat(270000)])
    assert.equal(captions(raw, src).size, 0);
  const { tick, panels } = hud();
  tick(2000, 723, { at: 1500, clip: { name: "END_0", ms: 4000 } });
  assert.equal(panels.length, 0);
  const bar = { X: 0, Y: 0, Z: 0 };
  assert.equal(radioDistance(bar, { X: -5, Y: 423, Z: 41 }, false), 480);
  assert.equal(radioDistance(bar, { X: -5, Y: 160, Z: -4.5 }, true), 217);
});
test("a late management message clears the last caption even during the read-out grace period", () => {
  const { tick, panels, native } = hud();
  tick(1200, 510);
  tick(6800, 510, null);
  assert.equal(panels[0].visible, true);
  native.visible = true;
  tick(7100, 510, null);
  assert.equal(panels[0].visible, false);
});

test("the existing radio line plays to completion in equipment and disappears before leaving", () => {
  const { r, tick, panels, events, logs } = hud();
  tick(1100, 2500);
  const old = panels[0];
  assert.ok(old.visible && old.attached);
  r.viewport.map = "LVL_CharacterSelection";
  r.pc.bShowMouseCursor = true;
  for (let ms = 1450; ms < 6800; ms += 50) {
    tick(ms, 24900);
    assert.equal(panels.length, 1);
    assert.ok(old.visible && old.attached, "opening equipment cannot cut speech short");
  }
  tick(6800, 24900, null);
  assert.ok(old.visible, "finish reading the last word");
  for (let ms = 7250; ms <= 9500; ms += 50) {
    tick(ms, 24900, null);
    assert.ok(!old.visible && old.attached, "collapse in the preview even when detachment must wait");
  }
  assert.equal(events.filter((e) => e.cmd === "StopRunningText").length, 1);
  assert.equal(events.filter((e) => e.cmd === "RemoveFromParent").length, 0);
  r.viewport.map = "LVL_SpaceRig";
  r.pc.bShowMouseCursor = false;
  tick(9700, 2500, null);
  assert.equal(old.attached, false, "clean up on return without waiting for more speech");
  tick(9910, 2500, { clip: { name: "exampleLine2", ms: 1900 }, at: 9900 });
  assert.equal(panels.length, 2);
  assert.equal(panels[1].line, "台词乙");
  assert.deepEqual(logs, []);
});

test("rapid equipment visits never restart a line or leave stale audio text visible", () => {
  const { r, tick, panels, events } = hud();
  tick(1150, 520);
  const old = panels[0];
  for (const now of [1400, 2000, 2300, 3450, 4200]) {
    r.viewport.map = r.viewport.map === "LVL_SpaceRig" ? "LVL_CharacterSelection" : "LVL_SpaceRig";
    tick(now, 24900);
    assert.ok(old.visible && old.attached);
    assert.equal(old.anchor, r.viewport.map === "LVL_SpaceRig" ? 0.5 : 0.58);
    assert.equal(panels.length, 1);
  }
  assert.equal(events.filter((e) => e.cmd === "OnMissionShout").length, 1);
  assert.equal(events.filter((e) => e.cmd === "StopRunningText").length, 0);
  tick(6810, 24900);
  tick(7350, 24900);
  assert.equal(old.visible, false, "a stale audio handle cannot keep a finished caption alive");
  r.viewport.map = "LVL_SpaceRig";
  tick(8200, 2500);
  assert.equal(panels.length, 1);
  assert.equal(old.attached, false);
});

test("a queued reply in the preview reuses the same panel and lets the player keep clicking", () => {
  const { r, tick, panels, events } = hud();
  tick(1150, 2910);
  const first = panels[0];
  r.viewport.map = "LVL_CharacterSelection";
  tick(1520, 24900);
  tick(6830, 24900, null);
  tick(7340, 24900, null);
  assert.ok(first.attached && !first.visible);
  const next = { clip: { name: "exampleLine2", ms: 1700 }, at: 7510 };
  tick(7610, 24900, next);
  assert.equal(panels.length, 1);
  assert.equal(first.line, "台词乙");
  assert.equal(first.anchor, 0.58);
  assert.equal(events.findLast((e) => e.cmd === "SetVisibility").args[0], 3);
  assert.ok(first.visible);
  tick(7900, 24900, next);
  assert.equal(events.filter((e) => e.cmd === "OnMissionShout").length, 2);
  r.viewport.map = "LVL_SpaceRig";
  tick(8600, 2910, next);
  assert.equal(first.anchor, 0.5);
  tick(9300, 2910, null);
  tick(9800, 2910, null);
  assert.ok(!first.visible && !first.attached);
});

test("a delayed or throwing detach never leaks a second radio panel or disables the next line", () => {
  for (const flag of ["busy", "refuse"]) {
    const { tick, panels, logs } = hud();
    tick(1100, 2000);
    const panel = panels[0];
    panel[flag] = true;
    tick(1150, 2300, line, true);
    tick(1170, 2500);
    assert.equal(panel.visible, false);
    assert.equal(panels.length, 1);
    panel[flag] = false;
    tick(1750, 1500);
    assert.equal(panel.attached, false);
    assert.equal(panels.length, 2);
    assert.ok(panels[1].visible);
    assert.deepEqual(logs, []);
  }
});

test("a transient widget creation error affects one line, never the whole lobby", () => {
  const { tick, panels, logs, r } = hud();
  r.viewport.map = "LVL_CharacterSelection";
  r.viewport.loading = true;
  tick(1800, 24900);
  tick(2100, 24900);
  assert.equal(logs.length, 1);
  assert.equal(panels.length, 0);
  r.viewport.map = "LVL_SpaceRig";
  r.viewport.loading = false;
  tick(7020, 2910, { clip: { name: "exampleLine2", ms: 1900 }, at: 7000 });
  assert.equal(panels.length, 1);
  assert.equal(panels[0].line, "台词乙");
});

test("the native shout box follows the same running sentence between the bar, dance floor and radio", () => {
  const { api, r, events, panels, icon, logs } = hud();
  const anchor = {};
  r.actor = { Shout: anchor };
  const call = api.call;
  let creations = 0;
  api.call = (o, k, ...a) => {
    if (k === "Create" && /UI_ShoutBox/.test(a[1])) {
      creations++;
      return { DATA_Message: {}, DATA_Class: {}, CharacterIcon: {} };
    }
    if (k === "SetWidget") anchor.box = a[0];
    if (k === "SetBrushFromTexture") o.image = a[0];
    return call(o, k, ...a);
  };
  const p = radioPanel(r, api, table, () => icon, "Guest");
  p.update(line, 170, 1000, false, true);
  const w = anchor.box;
  assert.ok(w.visible);
  assert.equal(w.DATA_Message.text, "台词甲");
  assert.equal(w.DATA_Class.text, "Guest");
  assert.equal(w.CharacterIcon.image, icon);
  p.update(line, 1090, 1750, false, true);
  assert.equal(creations, 1);
  assert.equal(panels.length, 0);
  p.update(line, 1250, 2600, false, false);
  assert.equal(anchor.box, null);
  assert.equal(w.visible, false);
  assert.equal(panels[0].line, "台词甲");
  assert.ok(panels[0].progress > 0);
  p.update(line, 900, 3100, false, true);
  assert.ok(!panels[0].attached && anchor.box.visible);
  assert.equal(creations, 2);
  p.update(null, 900, 6900, false, true);
  assert.equal(anchor.box, null);
  assert.equal(events.filter((e) => e.cmd === "OnMissionShout").length, 1);
  assert.deepEqual(logs, []);
});

test("the native label keeps greetings on one row and splits long captions at readable widths", () => {
  const short = "欢迎光临！今天想喝点什么？";
  const a = shoutLayout(short);
  assert.equal(a.message, short);
  assert.ok(a.width > 280 && a.width <= 363);
  const long = "今晚有特别的饮品，想看看今天的推荐吗？";
  const b = shoutLayout(long);
  assert.equal(b.message, "今晚有特别的饮品，\n想看看今天的推荐吗？");
  for (const v of [
    long,
    "灯".repeat(80),
    "好".repeat(14) + "！你要哪杯？",
    "试试😄这个新配方，今天的招牌很特别！",
  ]) {
    const { message, width } = shoutLayout(v);
    assert.equal(message.replaceAll("\n", ""), v);
    assert.ok(width >= 172 && width <= 363);
    assert.ok(message.split("\n").every((l) => Array.from(l).length <= 15 && !/^[，。！？]/.test(l)));
  }
});
