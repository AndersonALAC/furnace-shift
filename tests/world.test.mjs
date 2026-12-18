import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { boardCenter, handPlane, menuPose, padCenters } from "../js/controls.js";
import { CARDS, BEERS } from "../js/balance.js";

// Run the real mod entry against a minimal UE adapter. In particular this lets
// us exercise the unclaimed-drink path without ordering anything in a save.
test("native order ownership, held cups, card targeting, interruptions and map travel", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "drg-scoreboard-"));
  const host = join(temp, "UE4SSL.JavaScript.Framework", "js");
  const dir = join(temp, "FurnaceShift", "js");
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  mkdirSync(host, { recursive: true });
  mkdirSync(dir, { recursive: true });
  cpSync(new URL("../js/", import.meta.url), dir, { recursive: true });
  writeFileSync(join(temp, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(
    join(host, "main.js"),
    `
 export function createWidget(outer,type){
   const widget={
     type, props:{}, children:[],
     IsValid(){return globalThis.liveWidgets.has(this)},
     RemoveFromRoot(){
       if(!globalThis.liveWidgets.delete(this))throw Error("double release");
       globalThis.activeMounts.delete(this);
     }
   };
   globalThis.liveWidgets.add(widget);
   if(type==="CanvasPanel")globalThis.activeMounts.add(widget);
   return widget;
 }
 export function applyPropsPartial(){
   throw Error("live Slate changes must use the game-thread dispatcher");
 }`,
  );

  let samples = 0;
  let now = 1000,
    callback,
    before,
    unloading = false,
    after,
    level = "LVL_StartingScreen",
    busy = false,
    board,
    armed,
    held = null,
    action;
  let initialized = 0,
    removed = 0,
    pours = 0,
    fills = 0,
    drops = 0,
    stops = 0;
  const activeMounts = new Set(),
    roots = new Set(),
    glasses = new Set(),
    errors = [],
    illegal = [],
    log = [],
    saved = new Map(),
    icons = new Set(),
    pulses = [],
    charges = [];
  let seq = 0,
    guestSetting = null,
    missingIcon = "";
  const poses = new Set();
  const obj = (name, props = {}) => ({
    GetName: () => name,
    IsValid() {
      return !this.dead;
    },
    ...props,
  });
  const engine = obj("Engine", { GameViewport: obj("Viewport") }),
    pc = obj("controller", { bShowMouseCursor: false });
  const orders = obj("BarUsable", { Usable: true }),
    bar = obj("bar", { BarUsable: orders, BartenderMesh: obj("mesh", { visible: true }) });
  const inv = obj("Inventory"),
    use = obj("Use"),
    state = obj("state", { PlayerArray: [pc] });
  let pawn = obj("Pawn", { Role: 3, UseComponentNew: use, InventoryComponent: inv });
  const eye = { X: 9, Y: 125, Z: 46 };
  let look = { Yaw: -90, Pitch: -12 };
  const wallet = obj("Save", { SaveToDiskCounter: 8, credits: 1000 });
  const mockAsset = (k) =>
    missingIcon && k.startsWith(missingIcon + ".")
      ? null
      : obj(k, {
          AddToRoot() {
            roots.add(this);
          },
          RemoveFromRoot() {
            roots.delete(this);
          },
        });
  const globals = {
    activeMounts,
    liveWidgets: new Set(),
    tableWrites: 0,
    print: (m) => {
      log.push(m);
      if (/异常|失败/.test(m)) errors.push(m);
    },
    getGameDirectory: () => "/TEST/FSD",
    readFile: (p) =>
      p.endsWith("/guest.json") ? guestSetting : p.endsWith("best.txt") ? "155" : (saved.get(p) ?? null),
    writeFile: (path, n) => {
      if (path === "/TEST/FSD/Saved/Mods/FurnaceShift/guest.json") {
        guestSetting = n;
        return true;
      }
      if (!/^\/TEST\/FSD\/Saved\/SaveGames\/Mods\/FurnaceShift\/table-\w+-[01]\.json$/.test(path))
        illegal.push(path);
      saved.set(path, n);
      return true;
    },
    RegisterLoadMapPreHook: (f) => {
      before = () => {
        unloading = true;
        try {
          f();
        } finally {
          unloading = false;
        }
      };
    },
    RegisterLoadMapPostHook: (f) => {
      after = f;
    },
    __withExecBudget(limit, fn) {
      assert.ok(limit > 0);
      samples++;
      return fn();
    },
    setInterval: (f, ms) => {
      assert.equal(callback, undefined, "use one persistent game timer");
      assert.equal(ms, 16);
      callback = f;
    },
    FindFirstOf: (k) => (k === "GameEngine" ? engine : obj(k)),
    StaticFindObject(k) {
      if (k.startsWith("/Game/") && !k.endsWith("_C") && !k.startsWith(missingIcon + "."))
        illegal.push("global lookup for uncached asset " + k);
      return mockAsset(k);
    },
    GetProperty: (o, k) => o[k],
    SetProperty: (o, k, v) => {
      if ([pc, orders, state, bar, pawn, use, inv, wallet].includes(o)) illegal.push(k);
      o[k] = v;
    },
    NewUObject: (cls) =>
      obj(cls.GetName() + "_" + ++seq, {
        AddToRoot() {
          roots.add(this);
        },
        RemoveFromRoot() {
          roots.delete(this);
        },
      }),
    __umgSetUserWidgetRoot: (w, host) => {
      w.host = host;
    },
    __umgDispatchSync(o, fn, ...args) {
      if (unloading) illegal.push("dispatch during map unload: " + fn);
      if (!o?.IsValid()) throw Error("Invalid receiver for " + fn);
      switch (fn) {
        case "RemoveFromParent":
          throw Error("removed a live slot");
        case "AddChildToCanvas":
        case "AddChild": {
          const [child] = args;
          assert.equal(o.type, fn === "AddChildToCanvas" ? "CanvasPanel" : "Border");
          assert.ok(!o.mounted, "cannot change a live canvas");
          o.children.push(child);
          return { props: {}, IsValid: () => o.IsValid() && child.IsValid() && o.children.includes(child) };
        }
        case "SetAnchors":
        case "SetAlignment":
        case "SetPosition":
        case "SetSize":
        case "SetHorizontalAlignment":
        case "SetVerticalAlignment":
        case "SetJustification":
        case "SetPadding":
        case "SetBrushColor":
        case "SetColorAndOpacity":
        case "SetFont":
        case "SetText":
          globalThis.tableWrites++;
          o.props[fn === "SetText" ? "text" : fn] = args[0];
          return;
        case "GetAsset": {
          const { PackageName, ObjectPath, PackagePath, AssetName, AssetClass } = args[0];
          if (
            !PackageName.startsWith("/Game/") ||
            ObjectPath !== PackageName + "." + AssetName ||
            PackageName !== PackagePath + "/" + AssetName ||
            !AssetClass
          )
            illegal.push(fn);
          return mockAsset(ObjectPath);
        }
        case "GetFSDSaveGame":
          return wallet;
        case "GetSaveSlotName":
          return "9876543_Player";
        case "GetSlotLoadedFrom":
          return "9876543_Player";
        case "GetFSDGameUserSettings":
          return obj("settings");
        case "PlaySound2D":
          pulses.push({ source: args[1].GetName(), pitch: args[3] });
          return;
        case "GetCredits":
          return wallet.credits;
        case "HasCredits":
          return wallet.credits >= args[0];
        case "TryDeductCredits":
          charges.push(-args[0]);
          wallet.credits -= args[0];
          return true;
        case "AddCredits":
          charges.push(args[0]);
          wallet.credits += args[0];
          return wallet.credits;
        case "SaveToDisk":
          wallet.SaveToDiskCounter++;
          return;
        case "IsVisible":
          return o.visible;
        case "GetNumChildrenComponents":
          return 0;
        case "SetRelativeScale3D":
        case "SetWorldScale3D":
          o.scale = args[0];
          return;
        case "K2_SetRelativeLocationAndRotation":
          o.pivot = args[0];
          o.angle = args[1];
          return;
        case "K2_SetWorldRotation":
          o.angle = args[0];
          return;
        case "SetBrushFromTexture": {
          if (args[0] == null) return;
          if (!args[0]) return;
          o.texture = args[0].GetName().split(".").at(-1);
          if (args[0].GetName().includes("T_Ink_")) return;
          if (args[0].GetName().includes("T_Guest_")) {
            poses.add(Number(args[0].GetName().slice(-1)));
            return;
          }
          const p = args[0].GetName(),
            id = Object.keys(BEERS).find((k) => p === BEERS[k].icon + "." + BEERS[k].icon.split("/").at(-1));
          if (!id || args[1] !== false) illegal.push(p);
          icons.add(id);
          return;
        }
        case "GetCurrentLevelName":
          return level;
        case "GetPlayerController":
          return pc;
        case "GetHoveringUsable":
          return armed || orders;
        case "K2_SetActorLocationAndRotation":
          o.loc = args[0];
          return true;
        case "SetActorEnableCollision":
          o.collides = args[0];
          return;
        case "IsInputKeyDown":
          return o.fire === true && args[0].KeyName === "LeftMouseButton";
        case "WasInputKeyJustPressed":
          return false;
        case "IsLocallyControlled":
          return o === pawn && !o.remote;
        case "GetCurrentState":
          return o.state ?? 0;
        case "ChangeState":
          if (o !== pawn || args[0] !== 11) illegal.push(fn);
          o.state = args[0];
          return;
        case "GetPlayerPawn":
          return pawn;
        case "GetGameState":
          return state;
        case "GetActorOfClass":
          return bar;
        case "K2_GetActorLocation":
          return { X: 10.39, Y: 28.25, Z: -93.45 };
        case "GetPlayerCameraManager":
          return obj("camera");
        case "GetCameraLocation":
          return eye;
        case "GetCameraRotation":
          return look;
        case "HasUnclaimedDrinkables":
          return busy;
        case "BeginDeferredActorSpawnFromClass": {
          const klass = args[1].GetName();
          if (klass.includes("BP_BarScore")) {
            initialized++;
            board = obj("board", {
              Score: obj("Score"),
              DuelMenu: obj("DuelMenu", { visible: false }),
              Tip: obj("Tip", { visible: false }),
              Guest: obj("Guest", { visible: false }),
            });
            for (const p of ["Tag", "Card", "CardFace"])
              for (let i = 0; i < (p === "Tag" ? 3 : 6); i++) board[p + i] = obj(p + i, { visible: false });
            return board;
          }
          if (!Object.values(BEERS).some((b) => klass.includes(b.glass))) illegal.push(klass);
          const cup = obj("mug" + ++seq, { x: args[2].Translation.X, klass, bReplicates: true });
          cup.use = obj("mugUse", { Usable: true, cup });
          cup.mesh = obj("SkeletalMesh", { bRenderCustomDepth: false, CustomDepthStencilValue: 0 });
          glasses.add(cup);
          return cup;
        }
        case "FinishSpawningActor":
          if (args[0] !== board && args[0].bReplicates !== false) illegal.push("replicated guest mug");
          return args[0];
        case "AddComponentByClass":
          if (args[0].GetName().endsWith("PointLightComponent")) {
            const light = obj("PadLight");
            (o.lights ??= []).push(light);
            return light;
          }
          return (action = obj("InstantUsable"));
        case "SetIntensityUnits":
        case "SetSourceRadius":
        case "SetSpecularScale":
        case "SetAttenuationRadius":
        case "SetCastShadows":
        case "SetIntensity":
        case "SetLightColor":
        case "K2_SetWorldLocation":
        case "SetRenderTransformAngle":
          o[fn] = args[0];
          return;
        case "SetRenderCustomDepth":
          o.bRenderCustomDepth = args[0];
          return;
        case "SetCustomDepthStencilValue":
          o.CustomDepthStencilValue = args[0];
          return;
        case "InitShiftRecipe": {
          if (
            !o.GlassClass.GetName().includes("BP_BarGlass") ||
            !o.HeldClass.GetName().includes("ITM_BarGlass_Item") ||
            o.ShiftRecipe.DrinkablePrice !== 0 ||
            o.ShiftRecipe.AlcoholStrength !== 0
          )
            illegal.push(fn);
          return;
        }
        case "SetWidget":
          if (args[0]?.host) args[0].host.mounted = true;
          o.widget = args[0];
          return;
        case "SetVisibility":
          o.visible = args[0];
          return;
        case "GetComponentByClass":
          if (args[0].GetName().endsWith("SkeletalMeshComponent")) return o.mesh;
          return o.use;
        case "OnRep_DrinkableData":
          return;
        case "GetAnimInstance":
          return obj("lloyd");
        case "Montage_Play":
          pours++;
          return 2.86;
        case "Montage_IsPlaying":
          return true;
        case "Montage_Stop":
          stops++;
          return;
        case "Fill":
          fills++;
          return;
        case "SetUseText":
          o.text = args[0];
          return;
        case "SetCanUse":
          o.Usable = args[0];
          return;
        case "AddCustomUsableComponent":
          if (armed || !args[0].Usable || args[1] !== 2) illegal.push(fn);
          armed = args[0];
          return;
        case "RemoveCustomUsableComponent":
          if (armed === args[0]) armed = null;
          return;
        case "HasPickedUpItem":
          return !!held;
        case "GetEquippedItem":
          return held;
        case "DropPickedupItem":
          if (!held?.DrinkableData?.DrinkableName?.startsWith("炉心")) illegal.push("dropped foreign item");
          drops++;
          held = null;
          return;
        case "K2_DestroyActor":
          if (o === board) removed++;
          else if (!glasses.delete(o)) illegal.push(fn);
          if (o.use) o.use.dead = true;
          o.dead = true;
          return;
        default:
          illegal.push(fn);
      }
    },
  };
  const previous = new Map(
    Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]),
  );
  const date = Date.now;
  t.after(() => {
    for (const [k, d] of previous)
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    Date.now = date;
  });
  Object.assign(globalThis, globals);
  Date.now = () => now;
  await import(pathToFileURL(join(dir, "main.js")));
  const tick = (time = 650) => {
    now += time;
    const run = callback;
    const previous = samples;
    run();
    assert.equal(samples, previous + 1, "one budgeted game callback per timer event");
    assert.equal(callback, run);
    assert.deepEqual(errors, []);
  };

  const point = (x, y, z) => {
    const dx = x - eye.X,
      dy = -y - eye.Y;
    look = {
      Yaw: (Math.atan2(dy, dx) * 180) / Math.PI,
      Pitch: (Math.atan2(z - eye.Z, Math.hypot(dx, dy)) * 180) / Math.PI,
    };
    tick(70);
  };
  const boardAim = () => point(...boardCenter),
    middle = () => point(-25, 0, 14),
    gap = () => point(0, 0, 17);
  const canvas = (index) => [...activeMounts][index].children.filter((c) => c.visible !== 2);
  const text = (index = 0) =>
    canvas(index)
      .map((row) => row.children[0]?.props.text || "")
      .join(" ");
  const glyph = (index) =>
    canvas(index)
      .map((row) => row.texture)
      .filter(Boolean)
      .join(" ");
  const noScoreMessages = () => {
    assert.equal(text().trim(), "");
    assert.match(glyph(0), /T_Ink_You/);
    assert.match(glyph(0), /T_Ink_You .*T_Ink_D[0-9]$/);
  };
  const e = (label) => {
    assert.equal(armed?.Usable, true);
    if (armed === action) {
      assert.equal(action.text, label);
      assert.ok(action.TurnOffAfterUse);
      assert.equal(action.Priority, -1, "local table outranks BarUsable (0)");
      action.Usable = false;
    } else {
      const c = armed.cup;
      assert.equal(label, "pickup");
      assert.ok(glasses.delete(c));
      held = obj("native held", { DrinkableData: c.DrinkableData, IsFull: true });
      c.dead = true;
      c.use.dead = true;
      armed = null;
    }
    tick(60);
  };
  const far = () => {
    eye.Y = 1490;
    tick(70);
  };
  const close = () => {
    eye.Y = 125;
    look = { Yaw: -90, Pitch: -12 };
    tick(600);
  };
  const pauseCheck = () => {
    assert.equal(orders.Usable, true);
    assert.ok(!armed);
    assert.equal(glasses.size, 0);
    noScoreMessages();
    for (let i = 0; i < 6; i++)
      for (const k of ["Tag", "Card", "CardFace"]) assert.ok(!board[k + i]?.visible);
    assert.equal(board.DuelMenu.visible, false);
  };
  tick();
  assert.equal(initialized, 0);
  before();
  level = "LVL_SpaceRig";
  after();
  tick(1400);
  tick(1200);
  assert.equal(initialized, 1);
  assert.equal(roots.size, 16);
  assert.equal(activeMounts.size, 13);
  noScoreMessages();
  assert.equal(orders.Usable, true);
  orders.Usable = false;
  boardAim();
  assert.ok(!armed);
  far();
  assert.equal(orders.Usable, false, "a pre-existing order lock is not ours to release");
  orders.Usable = true;
  busy = true;
  close();
  boardAim();
  assert.equal(orders.Usable, true);
  assert.ok(!armed);
  assert.match(text(10), /请先取走/);
  busy = false;
  tick();
  assert.equal(orders.Usable, false);
  assert.equal(armed, action);
  gap();
  assert.ok(!armed);
  assert.equal(orders.Usable, true);
  boardAim();
  const card = (i) => {
    const c = board["Card" + i];
    assert.ok(c.visible && c.pivot, "Visible physical card " + i);
    point(c.pivot.Y, c.pivot.X, c.pivot.Z);
    tick(190);
  };
  const latest = () =>
    [...saved.values()].map((t) => JSON.parse(JSON.parse(t).body)).sort((a, b) => b.seq - a.seq)[0].state;
  const till = () => point(73, -7, 7);
  till();
  e("取币 · 主题与连战设置");
  gap();
  assert.equal(orders.Usable, false);
  const menuAim = (x, y, strip = false) => {
    assert.ok(board.DuelMenu.visible);
    const p = handPlane({ X: 0, Y: 0, Z: 0 }, eye),
      pose = menuPose(p, strip);
    point(
      ...pose.center.map((v, i) => v + (pose.scale * (p.right[i] * (x - 940) + p.up[i] * (410 - y))) / 20),
    );
  };
  const button = (x, y, label, strip = false) => {
    menuAim(x, y, strip);
    assert.ok(armed === action, String(armed?.GetName()) + " / " + text(12));
    e(label || action.text);
  };
  const lock = () => button(1200, 222, "决定并洗杯", true);
  const click = () => {
    pc.fire = true;
    tick(45);
    tick(65);
    tick(45);
    pc.fire = false;
    tick(45);
  };
  const unknown = () => {
    assert.equal(glasses.size, 3);
    for (const mug of glasses) assert.ok(mug.klass.includes(BEERS.unknown.glass));
    for (let i = 0; i < 3; i++) assert.match(glyph(1 + i), /T_Ink_Query/);
  };
  button(1150, 510, "换酒保");
  assert.equal(board.Guest.visible, true);
  assert.equal(bar.BartenderMesh.visible, false);
  assert.ok(poses.has(0));
  assert.equal(board.Guest.scale.Y, 0.162);
  assert.ok(Number.isFinite(board.Guest.angle.Yaw));
  assert.equal(saved.size, 0);
  assert.equal(charges.length, 0);
  assert.doesNotMatch(text(12), /押注|押金|免费练习/);
  assert.deepEqual(charges, []);
  far();
  assert.ok(orders.Usable);
  assert.ok(!board.Card1.visible);
  assert.equal(board.Guest.visible, false);
  assert.equal(bar.BartenderMesh.visible, true);
  close();
  boardAim();
  e("开始酒局");
  assert.equal(pours, 0);
  assert.equal(glasses.size, 3);
  assert.ok([...glasses].every((g) => !g.use.Usable && !g.collides));
  assert.deepEqual(latest().cups, []);
  assert.equal(latest().phase, "mix");
  assert.match(text(12), /重抽.*决定/);
  for (let i = 0; i < 6; i++) assert.equal(board["Card" + i].visible, false);
  const beforeOrder = latest();
  button(620, 222, "重抽酒单", true);
  assert.equal(latest().changes, 1);
  assert.notEqual(latest().seed, beforeOrder.seed);
  assert.equal(pours, 0);
  assert.equal(glasses.size, 3);
  const prepared = fills;
  lock();
  assert.equal(pours, 1);
  assert.equal(fills, prepared, "raise the actual preview glasses until concealment");
  assert.equal(glasses.size, 3);
  // Even when Fill enables every cup early, only an actual play target should be armed.
  for (const c of glasses) c.use.Usable = true;
  middle();
  assert.ok(!armed);
  for (const c of glasses) assert.equal(c.use.Usable, false);
  eye.Y = 420;
  tick(70);
  assert.equal(stops, 0);
  assert.equal(orders.Usable, false);
  assert.equal(glasses.size, 3);
  assert.ok(!armed);
  far();
  pauseCheck();
  assert.equal(stops, 1);
  close();
  pauseCheck();
  boardAim();
  e("继续酒局");
  assert.equal(pours, 2);
  assert.equal(glasses.size, 3);
  gap();
  tick(3100);
  assert.equal(orders.Usable, false);
  assert.ok(!armed);
  assert.ok(board.Card0.visible && board.Tag1.visible);
  card(0);
  assert.ok(!armed);
  assert.ok(board.Tip.visible);
  assert.match(text(10), /需要醉度 1/);
  assert.ok(!board.Card3.visible);
  card(2);
  assert.match(text(10), /双杯双饮/);
  middle();
  assert.ok(!board.Tip.visible);
  unknown();
  const seen = glyph(2);
  noScoreMessages();
  pc.bShowMouseCursor = true;
  tick();
  assert.ok(!armed);
  assert.equal(orders.Usable, false);
  pc.bShowMouseCursor = false;
  tick();
  const beforePickup = globalThis.tableWrites;
  e("pickup");
  assert.equal(globalThis.tableWrites, beforePickup, "hiding a picked-up marker needs no scene redraw");
  noScoreMessages();
  assert.equal(glasses.size, 2);
  assert.equal(held.IsFull, true);
  assert.equal(board.Tag1.visible, false);
  assert.equal(drops, 0);
  for (const y of [310, 650, 1120, 1290]) {
    eye.Y = y;
    tick(70);
    assert.equal(orders.Usable, false);
    assert.ok(!armed);
    assert.equal(held.IsFull, true);
    assert.equal(glasses.size, 2);
    assert.equal(drops, 0);
  }
  far();
  pauseCheck();
  assert.equal(drops, 1);
  pawn.dead = true;
  pawn = obj("changed class", {
    Role: 3,
    UseComponentNew: obj("Use2"),
    InventoryComponent: obj("Inventory2"),
  });
  close();
  pauseCheck();
  tick(20000);
  pauseCheck();
  busy = true;
  tick();
  boardAim();
  assert.ok(!armed);
  assert.equal(orders.Usable, true);
  busy = false;
  tick();
  e("继续酒局");
  middle();
  assert.equal(glyph(2), seen);
  assert.equal(glasses.size, 3);
  assert.equal(pours, 2);
  assert.equal(board.Card2.visible, true);
  e("pickup");
  held.IsFull = false;
  tick(40);
  assert.equal(glasses.size, 1, "the bartender glass vanishes immediately");
  assert.equal(glyph(2), seen, "no number replaces a question mark during settlement");
  assert.equal(board.Tag1.visible, false);
  for (const i of [0, 1, 2]) assert.equal(board["Tag" + i].visible, false);
  assert.equal(log.filter((l) => l.includes("consume")).length, 1);
  tick(2900);
  assert.equal(drops, 2);
  far();
  pauseCheck();
  close();
  boardAim();
  e("继续酒局");
  assert.equal(glasses.size, 1);
  tick(2500);
  assert.equal(log.filter((l) => l.includes("consume")).length, 1);
  tick(4700);
  assert.equal(glasses.size, 3, "the next mix replaces the leftover glass");
  assert.equal(latest().phase, "mix");
  assert.equal(pours, 2);
  assert.equal(board.Card0.visible, false);
  assert.ok(pulses.length >= 1);
  lock();
  gap();
  tick(3100);
  assert.equal(pours, 3);
  unknown();
  const raw = [...glasses].sort((a, b) => a.x - b.x);
  const i = latest().cups.findIndex((c) => BEERS[c.id].card);
  const j = i < 0 ? 1 : i;
  const mug = () => point(padCenters[j], 0, 15);
  const original = latest(),
    drink = BEERS[original.cups[j].id];
  card(0);
  assert.ok(!armed);
  click();
  assert.equal(latest().target, -1, "holding fire never confirms the first click");
  assert.doesNotMatch(text(10), /左键|请选杯/);
  assert.ok(raw.every((mug) => mug.mesh.bRenderCustomDepth));
  assert.equal(board.lights.filter((lamp) => lamp.visible).length, 3);
  click();
  assert.equal(latest().target, 0);
  mug();
  assert.equal(glasses.size, 3);
  assert.equal(board.lights.length, 3);
  const activeLight = board.lights.find((lamp) => lamp.K2_SetWorldLocation.X === padCenters[j]);
  assert.ok(
    board.lights.every((lamp) => lamp === activeLight || lamp.SetIntensity < activeLight.SetIntensity),
  );
  assert.equal(latest().played, 0);
  assert.ok(!armed);
  click();
  assert.ok(board.Card0.visible && board.CardFace0.visible, "the spent card flies on its own painted mesh");
  assert.ok(!board.Card5.visible && !board.Card4.visible, "no cold render target replaces the played card");
  mug();
  assert.equal(latest().played, 1);
  assert.equal(latest().hand.length, original.hand.length - 1);
  assert.equal(latest().cups.filter((c) => c.known).length, 1);
  assert.ok(!board.Tip.visible, "a stale card tooltip must not cover the flight");
  assert.ok(
    [...glasses].every((g) => !g.mesh.bRenderCustomDepth),
    "no stencil through the moving card",
  );
  tick(400);
  assert.ok(board.Tip.visible);
  assert.equal([...glasses].filter((g) => g.mesh.bRenderCustomDepth).length, 1);
  assert.ok(text(10).includes(drink.name));
  if (drink.card) assert.ok(text(10).includes(CARDS[drink.card].name));
  for (const [k, g] of raw.entries()) assert.equal(glasses.has(g), k !== j);
  assert.ok([...glasses].some((g) => g.klass.includes(drink.glass)));
  assert.ok(!board.Card0.visible && !board.CardFace0.visible, "the flight ends without another input");
  assert.ok(board.Card1.visible && board.Card2.visible, "the remaining cards keep their original faces");
  assert.equal(board.lights.filter((lamp) => lamp.visible).length, 1);
  const foreign = obj("original beer", { DrinkableData: obj("other data") });
  held = foreign;
  tick();
  pauseCheck();
  assert.strictEqual(held, foreign);
  assert.ok(board.lights.every((lamp) => !lamp.visible));
  assert.equal(drops, 2);
  held = null;
  tick();
  boardAim();
  e("继续酒局");
  assert.equal(glasses.size, 3);
  const poured = [...glasses];
  const beforeJoin = latest();
  state.PlayerArray.push(obj("friend"));
  gap();
  tick();
  assert.equal(glasses.size, 3);
  assert.ok(poured.every((c) => glasses.has(c) && c.collides === false && c.bReplicates === false));
  assert.deepEqual(latest(), beforeJoin, "joining mid-pour must not change the hand or glasses");
  assert.equal(orders.Usable, true, "friends can order normally during the host's game");
  assert.ok(!text(10).includes("单人"));
  assert.equal(latest().phase, "play");
  assert.equal(armed, action);
  e("");
  assert.equal(latest().phase, "play");
  busy = true;
  tick();
  assert.equal(glasses.size, 3, "another player's order must not suspend the host");
  assert.equal(orders.Usable, true);
  mug();
  assert.equal(armed, action);
  assert.equal(action.text, "拿起酒杯");
  busy = false;
  state.PlayerArray.pop();
  tick();
  assert.ok(poured.every((c) => glasses.has(c) && c.collides === true));
  assert.deepEqual(latest(), beforeJoin, "return to native pickup without redealing");
  mug();
  e("pickup");
  assert.equal(orders.Usable, false);
  const beforeTravel = latest();
  before();
  assert.deepEqual(latest(), beforeTravel);
  assert.equal(removed, 0);
  assert.equal(roots.size, 0);
  assert.equal(globalThis.liveWidgets.size, 0, "no retained panel or text leaks");
  assert.equal(activeMounts.size, 0);
  // The world, including the held mug, dies in UE. The mod must
  // not call the old controller or drop an item during level teardown.
  assert.equal(held.IsFull, true);
  assert.equal(glasses.size, 2);
  held = null;
  glasses.clear();
  board.dead = true;
  orders.Usable = true;
  bar.BartenderMesh.visible = true;
  level = "LVL_Mission";
  after();
  tick(1800);
  assert.equal(initialized, 1);
  before();
  level = "LVL_SpaceRig";
  pawn.Role = 1;
  pawn.remote = true;
  after();
  tick(1500);
  assert.equal(initialized, 1, "ignore other people's pawns");
  pawn.remote = false;
  pawn.Role = 2;
  tick(1500);
  tick(1500);
  assert.equal(initialized, 2, "a locally controlled visitor also gets the rig");
  pauseCheck();
  assert.deepEqual(charges, []);
  const last = latest();
  missingIcon = BEERS.weak.icon;
  boardAim();
  e("继续酒局");
  assert.equal(board.Card0.visible, true);
  assert.ok(!board.Card3.visible);
  assert.match(glyph(4), /T_Ink_Query/);
  card(0);
  assert.match(text(10), /查验/);
  missingIcon = "";
  assert.equal(orders.Usable, true);
  assert.ok([...glasses].every((c) => c.collides === false && c.bReplicates === false));
  pawn.Role = 3;
  tick(600);
  assert.deepEqual(last, latest());
  mug();
  assert.ok(text(10).includes(drink.name));
  e("pickup");
  assert.ok(held.DrinkableData.DrinkableName.includes(drink.name));
  held.IsFull = false;
  tick(40);
  const finishBattle = () => {
    for (let k = 0; k < 160; k++) {
      const a = latest();
      switch (a.phase) {
        case "result":
          return;
        case "play":
          middle();
          e("pickup");
          held.IsFull = false;
          tick(60);
          break;
        case "discard":
          card(0);
          click();
          click();
          break;
        case "mix":
          lock();
          break;
        case "proposal":
          button(1300, 704);
          break;
        default:
          tick(15000);
          break;
      }
    }
    assert.fail("fight did not settle " + latest().phase);
  };
  finishBattle();
  assert.equal(charges.length, 0);
  assert.equal(glasses.size, 0);
  assert.equal(board.DuelMenu.visible, true);
  assert.deepEqual(charges, []);
  const priorCoins = latest().coins;
  boardAim();
  e("继续连战");
  assert.equal(latest().phase, "mix");
  assert.equal(glasses.size, 3);
  point(-159, -1, 12);
  e("5 信用点 → 5 枚硬币");
  assert.deepEqual(charges, [-5]);
  assert.equal(latest().coins, priorCoins + 5);
  till();
  const batch = Math.min(50, priorCoins + 5);
  e("取出 " + batch + " 枚 → " + batch + " 信用点");
  assert.equal(latest().coins, priorCoins + 5 - batch);
  finishBattle();
  assert.equal(latest().phase, "result");
  assert.deepEqual(charges, [-5, batch]);
  assert.equal(wallet.credits, 995 + batch);
  assert.ok(
    pulses.some((p) => p.pitch === 1.02 * 1.1) && pulses.some((p) => p.pitch === 0.96 * 1.1),
    JSON.stringify(pulses),
  );
  assert.ok(pulses.every((p) => p.source.includes("CleanUISingleG_")));
  button(1600, 690, "收起");
  gap();
  assert.equal(glasses.size, 0);
  assert.equal(orders.Usable, true);
  // An in-place shutdown still cleans up world actors normally.
  action.dead = true;
  tick(1000);
  assert.equal(removed, 1);
  before();
  assert.equal(removed, 1);
  assert.equal(roots.size, 0);
  assert.equal(globalThis.liveWidgets.size, 0, "no retained panel or text leaks");
  assert.deepEqual(illegal, []);
  assert.equal(saved.size, 2);
  assert.equal(bar.BartenderMesh.visible, true);
  for (const id of [0, 1, 2, 3]) assert.ok(poses.has(id), "missing pose " + id);
});
