import test from "node:test";
import assert from "node:assert/strict";
import { localCharacter, localDrinks, recovery, cupLights } from "../js/rig.js";

function rig(role = 3, multi = false) {
  const pc = {},
    state = { "Start Transform": { Translation: { X: 3240, Y: 2410, Z: -810 } }, WakeInBed: false };
  const pawn = { Role: role, name: "Scout", local: true, state: 0 };
  const cues = [],
    actions = [],
    keys = new Set(),
    tracks = new Set(),
    socket = {};
  const r = { pc, pawn, multi, stage: { announce: (s) => cues.push(s) } };
  const api = {
    prop: (o, k) => o?.[k],
    valid: (o) => !!o && !o.dead,
    log: () => {},
    name: (o) => o.name,
    safe: (f) => f(),
    find: (k) =>
      k.includes("InputSettings")
        ? {
            ActionMappings: [
              { ActionName: "Use", Key: { KeyName: "U" } },
              { ActionName: "Fire", Key: { KeyName: "F" } },
            ],
          }
        : k,
    asset: (path) => ({ path }),
    call(o, k, ...a) {
      actions.push([o, k, ...a]);
      switch (k) {
        case "IsLocallyControlled":
          return o.local;
        case "GetCurrentState":
          return o.state;
        case "ChangeState":
          o.state = a[0];
          break;
        case "GetComponentByClass":
          return o === pawn ? state : o.mesh;
        case "GetStateActive":
          return pawn.state === 11;
        case "BeginFadeToBlack":
          o.WakeInBed = true;
          break;
        case "K2_SetActorTransform":
          o.moved = a[0];
          break;
        case "IsInputKeyDown":
          return keys.has(a[0].KeyName);
        case "WasInputKeyJustPressed":
          return false;
        case "GetFPAnimInstance":
          return { anim: true };
        case "GetOwningComponent":
          return socket;
        case "DoesSocketExist":
          return a[0] === "Dwarf_HandR_AttachSocket";
        case "SetActorEnableCollision":
          o.collide = a[0];
          break;
        case "SetCanUse":
          o.active = a[0];
          break;
        case "K2_AttachToComponent":
          o.held = a[0] === socket && a[1] === "Dwarf_HandR_AttachSocket";
          return o.held;
        case "Montage_Play":
          tracks.add(a[0]);
          return 0.7;
        case "PlaySlotAnimationAsDynamicMontage":
          tracks.add(a[0]);
          return a[0];
        case "Montage_IsPlaying":
          return tracks.has(a[0]);
        case "Montage_Stop":
          tracks.delete(a[1]);
          break;
        case "K2_DestroyActor":
          o.dead = true;
          break;
        case "SetPosition":
          o.position = a[0];
          break;
        default:
          throw Error(k);
      }
    },
  };
  return { r, api, cues, pawn, state, actions, tracks, keys };
}

test("cup cues reuse the board light, restore each stencil and leave existing outlines alone", () => {
  const { api, r } = rig();
  const board = {},
    lamps = [];
  const update = cupLights(
    { ...r, actor: board, pos: { X: 0, Y: 0, Z: 0 } },
    {
      ...api,
      transform: (p) => p,
      call(o, k, v) {
        if (k === "GetComponentByClass") return o.mesh;
        if (k === "AddComponentByClass") {
          assert.equal(o, board);
          const lamp = {};
          lamps.push(lamp);
          return lamp;
        }
        if (k === "SetRenderCustomDepth") o.bRenderCustomDepth = v;
        else if (k === "SetCustomDepthStencilValue") o.CustomDepthStencilValue = v;
        else o[k] = v;
      },
    },
  );
  const mug = (enabled, stencil) => ({
    actor: { mesh: { bRenderCustomDepth: enabled, CustomDepthStencilValue: stencil } },
  });
  const a = mug(false, 19),
    b = mug(false, 0),
    other = mug(true, 7);
  update(0, a, "take");
  assert.deepEqual(a, mug(true, 1));
  assert.equal(lamps.length, 1);
  assert.equal(lamps[0].SetCastShadows, false);
  const warm = lamps[0].SetLightColor;
  update(0, a, "target");
  const idle = lamps[0].SetIntensity;
  assert.ok(lamps[0].SetLightColor.G > warm.G);
  update(0, b, "locked");
  assert.ok(lamps[0].SetIntensity > idle);
  assert.deepEqual(a, mug(false, 19));
  assert.deepEqual(b, mug(true, 1));
  update(0, other, "locked");
  assert.deepEqual(b, mug(false, 0));
  update(0, null, "off");
  assert.deepEqual(other, mug(true, 7));
  assert.equal(lamps[0].SetVisibility, false);
  assert.equal(lamps.length, 1);
});
test("missing coaster lights do not block outlines or repeatedly request a failed component", () => {
  const { api, r } = rig();
  let attempts = 0;
  const mesh = { bRenderCustomDepth: false, CustomDepthStencilValue: 0 };
  const cup = { actor: {} };
  const update = cupLights(
    { ...r, actor: {}, pos: { X: 0, Y: 0, Z: 0 } },
    {
      ...api,
      transform: (p) => p,
      call(o, k, v) {
        if (k === "GetComponentByClass") return mesh;
        if (k === "AddComponentByClass") {
          attempts++;
          throw Error("Unavailable");
        }
        if (k === "SetRenderCustomDepth") mesh.bRenderCustomDepth = v;
        if (k === "SetCustomDepthStencilValue") mesh.CustomDepthStencilValue = v;
      },
    },
  );
  update(0, cup, "take");
  assert.equal(mesh.bRenderCustomDepth, true);
  update(0, cup, "dim");
  assert.equal(mesh.bRenderCustomDepth, false);
  update(0, cup, "target");
  mesh.CustomDepthStencilValue = 8;
  update(0, null, "off");
  assert.equal(mesh.CustomDepthStencilValue, 8);
  assert.equal(mesh.bRenderCustomDepth, true);
  assert.equal(attempts, 1);
});
test("only the local authority and local autonomous proxy can open a game", () => {
  for (const role of [0, 1, 2, 3]) {
    const { pawn, api } = rig(role);
    assert.equal(localCharacter(pawn, api), role === 2 || role === 3);
    pawn.local = false;
    assert.equal(localCharacter(pawn, api), false);
    assert.equal(recovery({ pawn }, api).begin(100), false);
  }
});

test("host and client input respects rebinding, preserves the native inventory and stops the previous montage", () => {
  for (const role of [2, 3]) {
    const { r, api, keys, tracks } = rig(role, true);
    const g = localDrinks(r, api);
    const actor = { mesh: {} },
      use = { active: true };
    keys.add("U");
    assert.equal(g.update(0, false), true);
    assert.equal(g.update(20, false), false);
    assert.equal(g.grab({ actor, use }, 2, 30), true);
    assert.equal(actor.mesh.held, true);
    assert.equal(use.active, false);
    assert.equal(actor.collide, false);
    const active = (pattern) => {
      assert.equal(tracks.size, 1);
      assert.match([...tracks][0].path, pattern);
    };
    active(/1P_Drink_GrabMug_A_Montage$/);
    keys.clear();
    g.update(1200, false);
    active(/1P_Drink_Idle_A$/);
    assert.deepEqual(g.current(), { i: 2, full: true, foreign: false });
    keys.add("F");
    g.update(1270, true);
    g.update(1330, false);
    assert.equal(g.current().full, true, "holding the menu button does not drink");
    keys.clear();
    g.update(1370, false);
    keys.add("F");
    g.update(1400, false);
    active(/1P_Drink_Drinking_A_Montage$/);
    assert.equal(g.current().full, false);
    g.update(3220, false);
    assert.equal(actor.mesh.position, 0);
    g.stop();
    g.stop();
    assert.equal(tracks.size, 0);
    assert.equal(g.current(), null);
    assert.ok(actor.dead);
  }
});

test("solo and client recovery follow actual state transitions, without faking a team knockout", () => {
  for (const [role, multi] of [
    [2, true],
    [3, false],
  ]) {
    const { r, api, pawn, cues, actions } = rig(role, multi),
      life = recovery(r, api);
    assert.equal(life.sample(0), false);
    assert.ok(life.begin(110));
    assert.equal(life.begin(200), false);
    assert.ok(life.sample(7600));
    assert.deepEqual(cues, ["victory"]);
    assert.ok(!pawn.moved);
    pawn.state = 0;
    assert.ok(life.sample(8370));
    assert.ok(life.sample(9400));
    assert.equal(life.sample(10140), false);
    assert.equal(life.sample(10214), false);
    assert.deepEqual(cues, ["victory", "invite"]);
    assert.equal(actions.filter((a) => a[1] === "ChangeState").length, 1);
  }
});

test("a shared host wakes at the native medical bed, never moving teammates or playing over a revive", () => {
  for (const how of ["bed", "revived", "team", "replacement"]) {
    const { r, api, state, cues, pawn, actions } = rig(3, true),
      life = recovery(r, api);
    life.begin(100);
    if (how === "team") state.WakeInBed = true;
    life.sample(5000);
    assert.equal(
      actions.some((a) => a[1] === "BeginFadeToBlack"),
      false,
    );
    if (how === "replacement") r.pawn = { Role: 3, local: true, state: 0, name: "Engineer" };
    life.sample(5110);
    if (how === "revived") pawn.state = 0;
    life.sample(7700);
    life.sample(7920);
    life.sample(9800);
    if (how === "bed") {
      assert.strictEqual(pawn.moved, state["Start Transform"]);
      assert.equal(pawn.state, 0);
    } else assert.equal(pawn.moved, undefined);
    assert.deepEqual(cues, ["team", "replacement"].includes(how) ? ["victory"] : ["victory", "invite"]);
    assert.ok(!actions.some((a) => a[1] === "ReceiveTeamPassedOut"));
  }
});

test("an unavailable first-person mesh leaves the private glass nonblocking for a retry", () => {
  const { r, api } = rig(2, true);
  const grip = localDrinks(r, api);
  const cup = { actor: { collide: false }, use: {} };
  assert.equal(grip.grab(cup, 1, 100), false);
  assert.equal(cup.actor.collide, false);
  assert.equal(grip.current(), null);
  cup.actor.mesh = {};
  assert.ok(grip.grab(cup, 1, 450));
  assert.equal(grip.current().i, 1);
});

test("holding the fire button before pickup must not immediately drink in co-op", () => {
  const { r, api, keys } = rig(2, true);
  const grip = localDrinks(r, api);
  keys.add("F");
  grip.update(5, false);
  assert.ok(grip.grab({ actor: { mesh: {} }, use: {} }, 0, 90));
  grip.update(200, false);
  assert.equal(grip.current().full, true);
  keys.clear();
  grip.update(300, false);
  keys.add("F");
  grip.update(360, false);
  assert.equal(grip.current().full, false);
});

test("one primary fire edge per card click, including menus and custom bindings in solo and co-op", () => {
  for (const [role, shared] of [
    [3, false],
    [3, true],
    [2, true],
  ]) {
    const { r, api, keys } = rig(role, shared);
    const input = localDrinks(r, api);
    let now = 0;
    const fire = (menu = false) => {
      input.update((now += 20), menu, true);
      return input.clicked();
    };
    keys.add("U");
    assert.equal(fire(), false);
    keys.clear();
    keys.add("F");
    assert.equal(fire(true), false);
    assert.equal(fire(), false, "closing the menu with the button down is not a click");
    keys.clear();
    fire();
    keys.add("F");
    assert.equal(fire(), true);
    for (let i = 0; i < 45; i++) assert.equal(fire(), false);
    keys.clear();
    fire();
    keys.add("F");
    assert.equal(fire(), true);
  }
});
