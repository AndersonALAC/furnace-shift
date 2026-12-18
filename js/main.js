// World-space UI and real FSD use components. The game owns input, pickup and drinking.
import * as R from "../../UE4SSL.JavaScript.Framework/js/main.js";
import { lowerCupMs } from "./guest.js";
import { localCharacter, recovery, localDrinks, cupLights } from "./rig.js";
import { barHud } from "./hud.js";
import { makeStage } from "./stage.js";
import { initial, names, physical, shell } from "./game.js";
import { BEERS } from "./balance.js";
import { exchangeError, transfer, walletDelta, bankOpen } from "./exchange.js";
import { shuffleMs, shufflePose, surfaceHeight } from "./shuffle.js";
import { ledger, profileKeys } from "./ledger.js";
import {
  cardCount,
  padCenters,
  sight,
  inPlayArea,
  tableView,
  localEye,
  handPlane,
  menuPose,
  handPoses,
  componentPose,
  animateFan,
  castPose,
  castMs,
  tipPose,
  cupTipPose,
} from "./controls.js";
import { menu } from "./menu.js";
import {
  panel,
  active,
  cards,
  cupCue,
  transition,
  intent,
  clicks,
  timer,
  freeze,
  resume,
  coinFace,
} from "./session.js";
import { display, marker, face, tip } from "./screen.js";
const safe = (f, d = null) => {
  try {
    return f() ?? d;
  } catch (_) {
    return d;
  }
};
const valid = (o) => !!o && safe(() => o.IsValid(), false);
const prop = (o, k) => (valid(o) ? safe(() => GetProperty(o, k)) : null);
const call = (o, k, ...args) => __umgDispatchSync(o, k, ...args);
const find = (path) => safe(() => StaticFindObject(path));
const log = (x) => print("[Furnace] " + x);
const baseDir = getGameDirectory() + "/Saved/SaveGames/Mods/FurnaceShift/";
let game = initial();
function account(pc) {
  const lib = find("/Script/FSD.Default__GameFunctionLibrary");
  const save =
    safe(() => call(lib, "GetFSDSaveGame", pc)) ||
    prop(
      safe(() => call(lib, "GetGameInstance", pc)),
      "SaveGame",
    );
  if (!valid(save)) return null;
  const base = safe(() => call(find("/Script/FSD.Default__FSDSaveGame"), "GetSaveSlotName", 0), "");
  const settings = safe(() =>
    call(find("/Script/FSD.Default__FSDGameUserSettings"), "GetFSDGameUserSettings"),
  );
  const source =
    safe(() => call(save, "GetSlotLoadedFrom")) || safe(() => call(settings, "GetCurrentUserSaveSlotName"));
  return { save, ...profileKeys(base, source) };
}
function mountBook(r) {
  const a = account(r.pc);
  if (!a) throw Error("当前游戏存档未就绪");
  const { save, slot, owner } = a;
  const current = () => {
    const b = account(r.pc);
    return !!b && valid(save) && name(save) === name(b.save) && b.slot === slot && b.owner === owner;
  };
  const book = ledger({
    owner,
    slot,
    current,
    read: (k) => readFile(baseDir + k),
    write: (k, t) => writeFile(baseDir + k, t),
    balance: () => (slot && current() ? call(save, "GetCredits") : null),
    revision: () => prop(save, "SaveToDiskCounter"),
    change: (n) => {
      if (!current()) throw Error("当前游戏存档已切换");
      if (n > 0) call(save, "AddCredits", n);
      else if (!call(save, "HasCredits", -n) || !call(save, "TryDeductCredits", -n))
        throw Error("扣款未确认，请核对余额");
    },
    flush: () => call(save, "SaveToDisk"),
  });
  game = book.load();
  r.book = book;
  r.current = current;
  Object.assign(r.meta, panel(game));
  r.hand = cards(game, r.meta);
  r.dirty = true;
}
function bookError(r, e) {
  r.stage?.interrupt(false);
  log("酒局暂停 " + String(e));
  clearFocus(r);
  setOrders(r, false);
  dropOwn(r);
  finishPour(r);
  clearCups(r);
  r.book = null;
  r.hand = [];
  r.dirty = true;
  Object.assign(r.meta, panel(), {
    error: /^[\u3400-\u9fff]/.test(e.message) ? e.message : "暂时无法读写酒局",
  });
}
function reload(r) {
  try {
    mountBook(r);
  } catch (e) {
    bookError(r, e);
  }
}
let room = null,
  travel = false,
  next = 0;
const barPath = "/Game/GameElements/Bar/BP_SpaceRig_Bartender.BP_SpaceRig_Bartender_C";
const mugPath = "/Game/GameElements/Bar/Drinkables/";
const pourPath = "/Game/LevelElements/Spacerig/Bar/Bartender/ANIM_Drone_Bartender_Pour01_Montage";
const name = (o) => (valid(o) ? safe(() => o.GetName(), "") : "");
const transform = (pos, rotate = true) => ({
  Rotation: { X: 0, Y: 0, Z: rotate ? -0.70710678 : 0, W: rotate ? 0.70710678 : 1 },
  Translation: pos,
  Scale3D: { X: 1, Y: 1, Z: 1 },
});
// A failed StaticFindObject scans the live UObject table. Resolve uncached
// sounds and artwork by package first. Generated classes are already resident
// in the rig and need the _C export. Let Unreal manage residency. In
// particular don't retain a JS reference to a collected sound or texture.
function asset(pkg, type) {
  const blueprint = type === "BlueprintGeneratedClass" || type === "WidgetBlueprintGeneratedClass",
    n = pkg.slice(pkg.lastIndexOf("/") + 1) + (blueprint ? "_C" : "");
  const full = pkg + "." + n;
  let obj = blueprint ? find(full) : null;
  if (!valid(obj)) {
    const helpers = find("/Script/AssetRegistry.Default__AssetRegistryHelpers");
    obj = safe(() =>
      call(helpers, "GetAsset", {
        ObjectPath: full,
        PackageName: pkg,
        PackagePath: pkg.slice(0, pkg.lastIndexOf("/")),
        AssetName: n,
        AssetClass: type,
      }),
    );
    if (!valid(obj)) obj = find(full);
  }
  if (!valid(obj)) throw Error("未找到资源 " + full);
  return obj;
}
const anchor = { X: 0, Y: 0 };
const zero = { Top: 0, Left: 0, Bottom: 0, Right: 0 };
// These panels are flat, ordered lists. Retain their native controls and
// apply deltas on the current tick, without invalidating every mounted mod.
const sameColor = (a, b) => a === b || (a && b && a.R === b.R && a.G === b.G && a.B === b.B && a.A === b.A);
const rowType = (row) =>
  row.accept || row.art || row.beer || row.mark
    ? "Image"
    : row.text != null
      ? "Label"
      : row.overlay
        ? "Rim"
        : "Fill";
function rowTexture(row) {
  if (row.art) {
    const privateArt = room.stage.cardArt(row.art);
    if (valid(privateArt)) return privateArt;
    if (!row.beer) return asset("/Game/FurnaceShift/T_Ink_Query", "Texture2D");
  }
  if (row.beer) {
    if (
      row.cardIcon &&
      (!room.meta.portraitTheme || (room.stage.useDuelIcons && BEERS[row.beer].card === row.cardIcon))
    ) {
      const alternate = room.stage.icon(row.beer);
      if (valid(alternate)) return alternate;
    }
    const icon = safe(() => asset(BEERS[row.beer].icon, "Texture2D"));
    if (icon) return icon;
    // If an update renamed a stock label, never leave the previous beer
    // on the new card. Its name and effect are still available on aim.
    log("缺少酒标，使用问号 " + row.beer);
    return asset("/Game/FurnaceShift/T_Ink_Query", "Texture2D");
  }
  return (
    (row.source && room.stage.number(row.source)) ||
    asset("/Game/FurnaceShift/T_Ink_" + row.mark, "Texture2D")
  );
}
// Reactor's generic property adapters call native methods from the JS loop.
// Route every live Slate write through the same game-thread dispatcher as
// SetWidget and SetBrushFromTexture, including changes to the canvas slot.
function paintRow(cell, row) {
  const { widget, slot, text, last: old } = cell;
  if (!old) {
    call(slot, "SetAnchors", { Minimum: anchor, Maximum: anchor });
    call(slot, "SetAlignment", anchor);
    if (cell.type === "Border") call(widget, "SetPadding", zero);
    if (text) {
      call(widget, "SetHorizontalAlignment", 2);
      call(widget, "SetVerticalAlignment", 2);
      call(text, "SetJustification", 1);
    }
  }
  if (!old || row.x !== old.x || row.y !== old.y) call(slot, "SetPosition", { X: row.x, Y: row.y });
  if (!old || row.w !== old.w || row.h !== old.h) call(slot, "SetSize", { X: row.w, Y: row.h });
  if (cell.type === "Image") {
    if (!sameColor(row.tint, old?.tint)) call(widget, "SetColorAndOpacity", row.tint);
    if (row.key !== old?.key) {
      if (row.accept) row.accept(widget);
      else call(widget, "SetBrushFromTexture", rowTexture(row), false);
    }
  } else if (!sameColor(row.paper, old?.paper)) call(widget, "SetBrushColor", row.paper);
  if ((row.angle || 0) !== (old?.angle || 0)) call(widget, "SetRenderTransformAngle", row.angle || 0);
  if (text) {
    if (row.text !== old?.text) call(text, "SetText", row.text);
    if (row.size !== old?.size) call(text, "SetFont", { ...prop(text, "Font"), Size: row.size });
    if (!sameColor(row.fg, old?.fg)) call(text, "SetColorAndOpacity", { SpecifiedColor: row.fg });
  }
  cell.last = row;
}
// Never detach or insert a slot on a live world canvas. The game can dispatch
// a JS update while Slate is walking that very panel. Reserve the largest
// layout of each surface before SetWidget, in back-to-front paint order.
const panels = {
  // Two headings, two separators, four score digits and three limit digits per side.
  score: { Fill: 12, Image: 18, Label: 1 },
  tag: { Fill: 1, Image: 6, Rim: 16 },
  card: { Fill: 3, Image: 3, Label: 1, Rim: 12 },
  tip: { Fill: 3, Image: 1, Label: 3 },
  guest: { Image: 3 },
  // The account page has eight buttons, a header, a summary and a footer.
  menu: { Fill: 19, Label: 20 },
};
function screen(part, render, surface) {
  const w = NewUObject(find("/Script/UMG.UserWidget"), FindFirstOf("GameInstance"));
  w.AddToRoot();
  let host;
  const pools = {};
  const release = (widget) => {
    if (valid(widget)) safe(() => widget.RemoveFromRoot());
  };
  const remove = (unloading = false) => {
    if (!unloading && valid(part)) safe(() => call(part, "SetWidget", null));
    for (const pool of Object.values(pools))
      for (const cell of pool.cells) {
        release(cell.text);
        release(cell.widget);
      }
    release(host);
    release(w);
  };
  const update = () => {
    const rows = render();
    if (!rows?.length) return; // hidden surfaces retain their last controls
    for (const pool of Object.values(pools)) pool.next = 0;
    for (const row of rows) {
      const kind = rowType(row);
      const pool = pools[kind];
      const cell = pool?.cells[pool.next++];
      if (!cell) throw Error("界面容量不足 " + surface + "/" + kind);
      if (!valid(cell.slot)) throw Error("界面槽位已失效 " + surface);
      // The portrait chooses its own visibility when it accepts a layer.
      if (!cell.on && row.accept) call(cell.widget, "SetVisibility", 0);
      paintRow(cell, row);
      if (!cell.on && !row.accept) call(cell.widget, "SetVisibility", 0);
      cell.on = true;
    }
    for (const pool of Object.values(pools)) {
      for (let i = pool.next; i < pool.shown; i++) {
        const cell = pool.cells[i];
        call(cell.widget, "SetVisibility", 2);
        cell.on = false;
      }
      pool.shown = pool.next;
    }
  };
  try {
    host = R.createWidget(w, "CanvasPanel");
    __umgSetUserWidgetRoot(w, host);
    for (const [kind, count] of Object.entries(panels[surface])) {
      const pool = (pools[kind] = { cells: [], shown: 0 });
      const type = kind === "Image" ? "Image" : "Border";
      for (let i = 0; i < count; i++) {
        const cell = { type, widget: R.createWidget(w, type) };
        pool.cells.push(cell);
        cell.slot = call(host, "AddChildToCanvas", cell.widget);
        if (!valid(cell.slot)) throw Error("无法创建界面槽位 " + surface);
        if (kind === "Label") {
          cell.text = R.createWidget(w, "TextBlock");
          call(cell.widget, "AddChild", cell.text);
        }
        call(cell.widget, "SetVisibility", 2);
      }
    }
    update();
    call(part, "SetWidget", w);
    return { remove, update };
  } catch (e) {
    remove();
    throw e;
  }
}

const connection = { valid, prop, call };
function makePrivate(actor) {
  // Even in a solo lobby a peer can join before the next deal. Change
  // only the transient instance, before BeginPlay adds it to replication.
  if (prop(actor, "bReplicates") === true) SetProperty(actor, "bReplicates", false);
}
function setup(lib, pc, bar, pawn, viewport) {
  const origin = call(bar, "K2_GetActorLocation");
  if (!Number.isFinite(origin?.Z)) return;
  const pos = { X: origin.X - 10.39, Y: origin.Y - 28.25, Z: origin.Z + 93.45 };
  const cls = asset("/Game/FurnaceShift/BP_BarScore", "BlueprintGeneratedClass");
  const glass = asset(mugPath + BEERS.unknown.glass, "BlueprintGeneratedClass");
  const held = asset(mugPath + BEERS.unknown.held, "BlueprintGeneratedClass");
  const instant = find("/Script/FSD.InstantUsable");
  const use = prop(pawn, "UseComponentNew"),
    inv = prop(pawn, "InventoryComponent"),
    orders = prop(bar, "BarUsable");
  if (!valid(use) || !valid(inv) || !valid(orders)) return;
  const tr = transform(pos);
  const deferred = call(lib, "BeginDeferredActorSpawnFromClass", pc, cls, tr, 1, null);
  if (!valid(deferred)) throw Error("无法建立记分板");
  makePrivate(deferred);
  const actor = call(lib, "FinishSpawningActor", deferred, tr);
  const r = (room = {
    lib,
    pc,
    viewport,
    bar,
    pawn,
    pos,
    actor,
    glass,
    held,
    instant,
    inv,
    use,
    orders,
    meta: panel(),
    ui: [],
    tags: [],
    cues: [],
    plates: [],
    faces: [],
    cardSlots: Array.from({ length: cardCount }, (_, i) => i),
    lifts: [],
    poses: [],
    transforms: [],
    tipRows: [],
    layout: { rows: [], links: [], strip: false },
    styles: [],
    recipes: [],
    recipeNames: [],
    cups: [],
    hand: [],
    locked: false,
    near: false,
    dirty: true,
    shown: {},
    bound: null,
    dropAt: 0,
    missingAt: 0,
    checkAt: 0,
    pawnAt: 0,
    busy: false,
    multi: false,
    atTable: false,
  });
  const get = (k) => {
    const c = prop(actor, k);
    if (!valid(c)) throw Error("缺少组件 " + k);
    return c;
  };
  // The stock tip jar belongs to the rig. Only suspend it locally during a
  // solo game. A shared jar stays available to every other player.
  r.jar = safe(() =>
    (FindAllOf("BP_TipJarUsable_C") || []).find(
      (u) => valid(u) && valid(call(u, "GetOwner")) && !name(u).startsWith("Default__"),
    ),
  );
  r.action = call(actor, "AddComponentByClass", instant, true, transform({ X: 0, Y: 0, Z: 0 }, false), false);
  SetProperty(r.action, "TurnOffAfterUse", true);
  // CharacterUseComponent sorts smaller values first. BarUsable is 0,
  // so even a very close terminal cannot steal our local E prompt.
  SetProperty(r.action, "Priority", -1);
  call(r.action, "SetCanUse", false);
  // The generated Blueprint converts hard class references to UE soft classes.
  // Recipes are per visit. The original beer definitions stay untouched.
  SetProperty(actor, "GlassClass", glass);
  SetProperty(actor, "HeldClass", held);
  for (let i = 0; i < 3; i++) {
    const d = NewUObject(find("/Script/FSD.DrinkableDataAsset"), FindFirstOf("GameInstance"));
    d.AddToRoot();
    r.recipes.push(d);
    r.recipeNames.push(name(d));
    SetProperty(d, "DrinkableName", "炉心 · " + names[i] + "杯");
    SetProperty(d, "DrinkablePrice", 0);
    SetProperty(d, "AlcoholStrength", 0);
    SetProperty(actor, "ShiftRecipe", d);
    call(actor, "InitShiftRecipe");
    r.styles.push("unknown");
    r.tags.push(get("Tag" + i));
  }
  if (r.recipeNames.some((n) => !n) || new Set(r.recipeNames).size !== 3) throw Error("试饮杯标识异常");
  reload(r);
  const guest = get("Guest");
  r.stage = makeStage(r, guest, { call, find, asset, prop, valid, log });
  r.drinks = localDrinks(r, { call, valid, prop, safe, find, asset, log });
  r.cupLights = cupLights(r, { call, valid, prop, safe, find, log, transform });
  r.recovery = recovery(r, { call, valid, prop, name, safe, log, find });
  r.hud = barHud(r, { call, valid, prop, name, safe, log, rowTexture });
  r.tip = get("Tip");
  r.menuPanel = get("DuelMenu");
  r.ui.push(screen(get("Score"), () => display(game, r.meta), "score"));
  for (let i = 0; i < 3; i++) {
    r.ui.push(screen(r.tags[i], () => r.shown["tag" + i] && marker(game, i, r.meta, r.cues[i]), "tag"));
  }
  for (let i = 0; i < cardCount; i++) {
    r.plates.push(get("Card" + i));
    r.faces.push(get("CardFace" + i));
    r.ui.push(
      screen(
        r.faces[i],
        () => {
          const index = r.cardSlots.indexOf(i);
          const card = faceAt(r, index);
          return face(
            card,
            r.meta.focus === "card:" + index && r.meta.suppressedTip !== r.meta.focus,
            r.stage.portrait(card?.beer),
          );
        },
        "card",
      ),
    );
  }
  r.ui.push(screen(r.tip, () => r.tipRows, "tip"));
  r.ui.push(screen(guest, () => r.stage.rows, "guest"));
  r.ui.push(screen(r.menuPanel, () => r.layout.rows, "menu"));
  log("记分板就绪 " + JSON.stringify(pos));
}
function show(r, k, part, on) {
  if (!!r.shown[k] === on) return;
  call(part, "SetVisibility", on, false);
  r.shown[k] = on;
}
// The mesh and its attached face animate together. Only changed transforms
// cross the JS/UE boundary. Moving the camera alone never moves a card.
// Translate in the camera's native tick, but keep the table's world axes.
// Looking around must still let the reticle travel across the individual cards.
function bindFan(r) {
  if (r.fanOwner === r.pawn && valid(r.fan)) return true;
  if (r.fanFailed === r.pawn) return false;
  const camera = prop(r.pawn, "FirstPersonCamera");
  if (!valid(camera)) return false;
  const parts = [...r.plates, r.tip, r.menuPanel],
    root = prop(r.actor, "RootComponent");
  const origin = { X: 0, Y: 0, Z: 0 };
  const attach = (child, parent) => {
    if (call(child, "K2_AttachToComponent", parent, "None", 0, 0, 0, false) === false)
      throw Error("无法附着手牌");
  };
  r.transforms = [];
  try {
    if (!valid(r.fan))
      r.fan = call(
        r.actor,
        "AddComponentByClass",
        find("/Script/Engine.SceneComponent"),
        true,
        transform(origin, false),
        false,
      );
    attach(r.fan, camera);
    call(r.fan, "SetAbsolute", false, true, true);
    call(
      r.fan,
      "K2_SetRelativeLocationAndRotation",
      origin,
      { Pitch: 0, Yaw: -90, Roll: 0 },
      false,
      {},
      true,
    );
    for (const part of parts) attach(part, r.fan);
    r.fanOwner = r.pawn;
    return true;
  } catch (e) {
    if (valid(root)) for (const part of parts) safe(() => attach(part, root));
    r.fanOwner = null;
    r.fanFailed = r.pawn;
    log("手牌使用吧台坐标 " + e);
    return false;
  }
}
function setPose(r, index, component, pose, isTip = false) {
  if (r.fanOrigin) pose = { ...pose, center: pose.center.map((v, k) => v - r.fanOrigin[k]) };
  const old = r.transforms[index];
  if (
    old &&
    Math.abs(old.scale - pose.scale) < 0.00005 &&
    Math.abs(old.roll - pose.roll) < 0.015 &&
    Math.abs(old.pitch - pose.pitch) < 0.015 &&
    Math.abs(old.yaw - pose.yaw) < 0.015 &&
    pose.center.every((n, i) => Math.abs(n - old.center[i]) < 0.012)
  )
    return;
  const tr = componentPose(pose, isTip);
  call(component, "K2_SetRelativeLocationAndRotation", tr.location, tr.rotation, false, {}, true);
  if (!old || Math.abs(old.scale - pose.scale) > 0.00001) {
    const s = pose.scale * (isTip ? 0.05 : 1);
    call(component, "SetRelativeScale3D", { X: s, Y: s, Z: s });
  }
  r.transforms[index] = pose;
}
// The last logical position holds the card in flight. It keeps its own
// mesh and painted face. Only the remaining hand participates in input.
function faceAt(r, i) {
  return r.hand[i] || (i === cardCount - 1 ? r.cast?.card : null);
}
function presentHand(r, eye, look, now) {
  const m = r.meta;
  if (!r.hand.length && !r.cast && !r.tipRows.length && !r.layout.rows.length) {
    r.poses = [];
    r.lifts = [];
    r.lastMotion = now;
    return;
  }
  r.fanOrigin = bindFan(r) ? localEye(r.pos, eye) : null;
  const plane = handPlane(r.pos, tableView(r.pos, eye));
  if (r.layout.rows.length) setPose(r, cardCount + 1, r.menuPanel, menuPose(plane, r.layout.strip), true);
  const dt = Math.min(65, Math.max(0, now - (r.lastMotion ?? now)));
  r.lastMotion = now;
  const amounts = animateFan(r.lifts, m.menu || m.suppressedTip === m.focus ? "" : m.focus, dt);
  r.poses = handPoses(plane, r.hand, amounts);
  for (const pose of r.poses) {
    if (!pose) continue;
    const slot = r.cardSlots[pose.i];
    setPose(r, slot, r.plates[slot], pose);
  }
  if (r.cast) {
    const slot = r.cardSlots[cardCount - 1];
    setPose(r, slot, r.plates[slot], castPose(plane, r.cast, now));
  }
  if (r.tipRows.length) {
    const index = m.focus.startsWith("card:") ? Number(m.focus.slice(5)) : -1;
    setPose(
      r,
      cardCount,
      r.tip,
      m.focus.startsWith("cup:") && ["mix", "play"].includes(game.phase)
        ? cupTipPose(plane, r.poses, look, game.phase === "mix")
        : index < 0
          ? { ...tipPose(plane, null, look), center: plane.point(0, 17.7, 9), scale: plane.scale * 1.23 }
          : tipPose(plane, r.poses[index], look),
      true,
    );
  }
}
function refresh(r) {
  r.hand = cards(game, r.meta);
  const tags = active(game, r.meta) && ["mix", "play", "coin", "second", "held"].includes(game.phase);
  for (let i = 0; i < 3; i++) {
    const cue = tags && r.near ? cupCue(game, r.meta, i) : "off";
    // Keep the card's color until it lands. The action itself has already
    // committed, so another input can interrupt the animation immediately.
    r.cues[i] = r.cast?.target === i && cue === "take" ? "locked" : cue;
    r.cupLights(i, r.cups[i], r.cues[i]);
    show(
      r,
      "tag" + i,
      r.tags[i],
      tags && game.broken !== i && game.selected !== i && !game.taken.includes(i),
    );
  }
  for (let i = 0; i < cardCount; i++) {
    const slot = r.cardSlots[i];
    const visible = !!faceAt(r, i);
    show(r, "mesh" + slot, r.plates[slot], visible);
    show(r, "card" + slot, r.faces[slot], visible);
  }
  r.layout = menu(game, r.meta, Date.now());
  const landing = r.cast?.target >= 0 && r.meta.focus === "cup:" + r.cast.target;
  r.tipRows = landing ? [] : tip(game, r.meta, r.hand, Date.now());
  for (const ui of r.ui) ui.update();
  show(r, "tip", r.tip, r.tipRows.length > 0);
  show(r, "duel-menu", r.menuPanel, r.layout.rows.length > 0);
  r.dirty = false;
}
function setOrders(r, lock) {
  if (valid(r.jar)) {
    const lockJar = lock && r.atTable && !r.meta.booking;
    if (lockJar && prop(r.jar, "Usable") === true) {
      call(r.jar, "SetCanUse", false);
      r.jarLocked = true;
    } else if (r.jarLocked && !lockJar) {
      call(r.jar, "SetCanUse", true);
      r.jarLocked = false;
    }
  }
  if (!lock) {
    // Never reopen a terminal another system had already disabled.
    if (r.locked && valid(r.orders)) call(r.orders, "SetCanUse", true);
    r.locked = false;
    return;
  }
  const open = prop(r.orders, "Usable");
  if (open === true) {
    call(r.orders, "SetCanUse", false);
    r.locked = true;
  }
}
function clearFocus(r) {
  const old = r.bound;
  r.bound = null;
  if (old?.id === "bar-guard") r.hud?.guard(false);
  if (!old || !valid(old.component)) return;
  if (valid(r.use)) safe(() => call(r.use, "RemoveCustomUsableComponent", old.component));
  if (valid(old.component)) safe(() => call(old.component, "SetCanUse", false));
}
function focus(r, want) {
  const pick = want?.[0].startsWith("pickup:") ? Number(want[0].slice(7)) : -1;
  const component = pick === -1 || r.multi ? r.action : r.cups[pick]?.use;
  if (r.multi && pick >= 0) want = [want[0], "拿起酒杯"];
  if (!want || !valid(component)) {
    clearFocus(r);
    return;
  }
  if (r.bound?.id === want[0] && r.bound.text === want[1] && r.bound.component === component) return;
  clearFocus(r);
  if (component === r.action) call(component, "SetUseText", want[1]);
  call(component, "SetCanUse", true);
  r.bound = { id: want[0], text: want[1], component, pick };
  call(r.use, "AddCustomUsableComponent", component, 2);
  if (want[0] === "bar-guard") r.hud?.guard(true);
}
function discard(r, i) {
  const cup = r.cups[i];
  r.cupLights?.(i, null, "off");
  r.cups[i] = null;
  if (r.bound?.pick === i) clearFocus(r);
  if (cup && valid(cup.actor)) safe(() => call(cup.actor, "K2_DestroyActor"));
}
function clearCups(r) {
  for (let i = 0; i < 3; i++) discard(r, i);
}
function serve(r, i, id = shell(game, i)) {
  const tr = transform({ ...r.pos, X: r.pos.X + padCenters[i] });
  const style = BEERS[id];
  // Every unknown cup has the same glass AND held-item class. Reveal
  // swaps the two soft references on our own 0-alcohol, 0-credit recipe.
  const glass = id === "unknown" ? r.glass : asset(mugPath + style.glass, "BlueprintGeneratedClass");
  if (r.styles[i] !== id) {
    const held = id === "unknown" ? r.held : asset(mugPath + style.held, "BlueprintGeneratedClass");
    SetProperty(r.actor, "GlassClass", glass);
    SetProperty(r.actor, "HeldClass", held);
    SetProperty(r.actor, "ShiftRecipe", r.recipes[i]);
    SetProperty(r.recipes[i], "DrinkableName", "炉心 · " + (id === "unknown" ? names[i] + "杯" : style.name));
    call(r.actor, "InitShiftRecipe");
    r.styles[i] = id;
  }
  const actor = call(r.lib, "BeginDeferredActorSpawnFromClass", r.pc, glass, tr, 1, null);
  if (!valid(actor)) throw Error("无法放置酒杯");
  makePrivate(actor);
  const slot = (r.cups[i] = { actor, id });
  SetProperty(actor, "DrinkableData", r.recipes[i]);
  slot.actor = call(r.lib, "FinishSpawningActor", actor, tr);
  slot.use = call(slot.actor, "GetComponentByClass", r.instant);
  if (!valid(slot.use)) throw Error("酒杯不能交互");
  call(slot.actor, "OnRep_DrinkableData");
  call(slot.actor, "Fill");
  if (r.multi || game.phase !== "play") call(slot.actor, "SetActorEnableCollision", false);
  call(slot.use, "SetCanUse", false);
}
function positionCup(r, i, pose) {
  const actor = r.cups[i]?.actor;
  if (!valid(actor)) return;
  call(
    actor,
    "K2_SetActorLocationAndRotation",
    { X: r.pos.X + pose.x, Y: r.pos.Y - pose.y, Z: r.pos.Z + pose.z },
    { Pitch: 0, Yaw: pose.yaw, Roll: pose.roll },
    false,
    {},
    true,
  );
}
function animateCups(r, now) {
  if (game.phase === "mix" && r.riseAt) {
    const age = now - r.riseAt;
    for (let i = 0; i < 3; i++)
      positionCup(r, i, { x: padCenters[i], y: 0, z: surfaceHeight(age - 55 * i), yaw: -90, roll: 0 });
    if (age >= 530) r.riseAt = 0;
  }
  if (game.phase !== "pour") return;
  const elapsed = shuffleMs - Math.max(0, r.meta.due - now);
  for (let i = 0; i < 3; i++) {
    const pose = shufflePose(i, elapsed, r.reverse);
    if (pose.concealed && r.cups[i]?.id !== "unknown") {
      discard(r, i);
      serve(r, i, "unknown");
    }
    positionCup(r, i, pose);
  }
}
function syncCups(r) {
  for (let i = 0; i < 3; i++) {
    if (!physical(game, i)) {
      if (r.cups[i]) discard(r, i);
      continue;
    }
    if (r.cups[i]?.id === shell(game, i) && valid(r.cups[i].actor)) continue;
    discard(r, i);
    serve(r, i);
  }
}
function pour(r) {
  // A full local theme handles its own table animation. Still fill the three real cups.
  const montage = r.stage?.permanent ? null : safe(() => asset(pourPath, "AnimMontage"));
  const instance = valid(montage) && safe(() => call(prop(r.bar, "BartenderMesh"), "GetAnimInstance"));
  const duration =
    valid(montage) && valid(instance)
      ? safe(() => call(instance, "Montage_Play", montage, 1, 0, 0, false))
      : null;
  if (duration > 0) {
    r.motion = { instance, montage };
    r.meta.due = Math.max(r.meta.due, Date.now() + Math.round(1000 * duration));
  }
  r.reverse = (game.turn + game.roundId) % 2 === 0;
  r.riseAt = 0;
  for (let i = 0; i < 3; i++) {
    if (!valid(r.cups[i]?.actor)) serve(r, i, game.offer[i]);
    call(r.cups[i].actor, "SetActorEnableCollision", false);
  }
}
function finishPour(r) {
  const motion = r.motion;
  r.motion = null;
  if (!motion || !valid(motion.instance) || !valid(motion.montage)) return;
  safe(() => {
    if (call(motion.instance, "Montage_IsPlaying", motion.montage))
      call(motion.instance, "Montage_Stop", 0.16, motion.montage);
  });
}
function carried(r) {
  if (!valid(r.pawn) || !valid(r.inv) || !call(r.inv, "HasPickedUpItem"))
    return r.drinks?.current() || { i: -1, foreign: false };
  const item = call(r.pawn, "GetEquippedItem");
  const id = name(prop(item, "DrinkableData"));
  const i = id ? r.recipeNames.indexOf(id) : -1;
  return { i, foreign: i < 0, full: i >= 0 ? prop(item, "IsFull") : null };
}
function dropOwn(r) {
  r.drinks?.stop();
  if (carried(r).i >= 0) call(r.inv, "DropPickedupItem");
  r.dropAt = 0;
}
function removeBoard(unloading = false) {
  const r = room;
  room = null;
  if (!r) return;
  // A map hook can overlap destruction of the outgoing world. UE owns its
  // actors, pawn inventory and jukebox. Only detach process-wide resources
  // and rooted objects here. Never dispatch into a disappearing world.
  if (!unloading) {
    safe(() => setOrders(r, false));
    safe(() => clearFocus(r));
    safe(() => dropOwn(r));
    finishPour(r);
    clearCups(r);
  }
  r.hud?.reset(unloading);
  r.stage?.remove(unloading);
  for (const ui of r.ui) ui.remove(unloading);
  if (!unloading && valid(r.actor)) safe(() => call(r.actor, "K2_DestroyActor"));
  for (const d of r.recipes) if (valid(d)) safe(() => d.RemoveFromRoot());
}
function exchange(r, id, now) {
  const m = r.meta;
  if (m.menu || m.error || m.alert || m.paused || (!m.booking && !bankOpen(game))) return false;
  const credits = safe(() => r.book.balance());
  const reason = exchangeError(game, id, credits);
  const delta = walletDelta(game, id);
  clearFocus(r);
  if (reason) m.receipt = reason;
  else {
    try {
      game = r.book.exchange(game, id);
      m.credits = credits + delta;
      m.receipt = delta > 0 ? "已取出 " + delta + " 信用点" : "已兑换 " + -delta + " 枚硬币";
      r.stage?.notify(id, now, game);
    } catch (e) {
      bookError(r, e);
      return false;
    }
  }
  m.receiptUntil = now + 1600;
  r.dirty = true;
  return !reason;
}
function move(r, id, now) {
  const m = r.meta,
    prior = game.phase;
  if (id === "retry") {
    reload(r);
    return true;
  }
  if (!r.book) return false;
  if (transfer(id)) return exchange(r, id, now);
  const draft = JSON.parse(JSON.stringify(game)),
    ui = { ...m };
  if (id === "book") ui.credits = safe(() => r.book.balance());
  const good = id === "resume" ? resume(draft, ui, now) : transition(draft, ui, id, now);
  if (!good) return false;
  try {
    if (!r.current()) throw Error("当前游戏存档已切换");
    if (!id.startsWith("pickup:") && id !== "putback" && JSON.stringify(draft) !== JSON.stringify(game))
      r.book.commit(game, draft);
    if (draft.phase === "result" && ui.booking) ui.credits = safe(() => r.book.balance());
  } catch (e) {
    bookError(r, e);
    return false;
  }
  if (
    id.startsWith("pickup:") &&
    r.multi &&
    carried(r).i < 0 &&
    !r.drinks.grab(r.cups[draft.selected], draft.selected, now)
  )
    return false;
  const cardPlayed = draft.played > game.played;
  r.cast = null;
  if (cardPlayed && draft.hand.length < cardCount && !ui.menu) {
    const applied = id.startsWith("apply:");
    const index = applied ? game.target : Number(id.slice(4));
    const from = r.poses[index],
      card = r.hand[index];
    if (from && card && index >= 0) {
      // Reusing a hidden plate can flash its old render target for two frames.
      // Follow the same removal order as the ledger without changing any parent.
      const [slot] = r.cardSlots.splice(index, 1);
      r.cardSlots.push(slot);
      r.cast = { at: now, from, card, target: applied ? Number(id.slice(6)) : -1 };
    }
  }
  game = draft;
  Object.assign(m, ui);
  m.suppressedTip = cardPlayed && m.focus.startsWith("card:") ? m.focus : "";
  if (prior !== game.phase || cardPlayed || id.startsWith("discard:") || id === "resume") r.lifts = [];
  if (!id.startsWith("arm:") && id !== "disarm") r.stage?.notify(cardPlayed ? "use" : id, now, game);
  clearFocus(r);
  if (id === "ready") finishPour(r);
  if (prior === "reveal" && game.phase === "draw" && id === "next") r.hud.show(game, now);
  if (prior === "draw" && game.phase !== "draw") r.hud.reset();
  if (game.phase === "held") {
    // Now owned by the native item or by our private first-person grip.
    r.cupLights(game.selected, null, "off");
    r.cups[game.selected] = null;
    r.missingAt = 0;
  }
  if (id === "consume") r.dropAt = now + lowerCupMs;
  if ((prior === "reveal" && game.phase !== "reveal") || (prior === "second" && game.phase === "play"))
    dropOwn(r);
  if (game.phase === "pour") pour(r);
  else {
    syncCups(r);
    if (game.phase === "mix" && (prior !== "mix" || id === "order" || id === "resume")) r.riseAt = now;
    if (id === "ready") {
      for (let i = 0; i < 3; i++) {
        positionCup(r, i, { x: padCenters[i], y: 0, z: 0, yaw: -90, roll: 0 });
        call(r.cups[i].actor, "SetActorEnableCollision", !r.multi);
      }
    }
  }
  if (prior === "reveal" && id === "next" && game.phase === "result" && game.outcome === "loss") {
    suspend(r, now);
    r.recovery.begin(now);
  }
  r.hand = cards(game, m);
  r.dirty = true;
  log(
    id +
      " → " +
      game.phase +
      " #" +
      game.turn +
      " " +
      game.you +
      "/" +
      game.bot +
      " 第 " +
      game.level +
      " 场",
  );
  return true;
}
function suspend(r, now) {
  r.atTable = false;
  r.cast = null;
  r.hud?.reset();
  r.stage?.interrupt(true);
  r.meta.noticeUntil = 0;
  r.meta.suppressedTip = "";
  setOrders(r, false);
  clearFocus(r);
  if (freeze(game, r.meta, now)) {
    dropOwn(r);
    finishPour(r);
    clearCups(r);
    r.missingAt = 0;
    r.dirty = true;
    log("酒局暂停 #" + game.turn);
  }
}
function checkDrink(r, item, now) {
  if (item.i >= 0) {
    r.missingAt = 0;
    if (game.phase === "play") move(r, "pickup:" + item.i, now);
    if (game.phase === "held" && item.i === game.selected && item.full === false) move(r, "consume", now);
    if (r.dropAt && now >= r.dropAt && item.full === false) dropOwn(r);
  } else if (game.phase === "held") {
    if (!r.missingAt) r.missingAt = now;
    else if (now - r.missingAt >= 500) move(r, "putback", now);
  }
}
function opened(lib) {
  const vp = prop(
    safe(() => FindFirstOf("GameEngine")),
    "GameViewport",
  );
  if (!valid(vp)) return;
  if (!/SpaceRig/i.test(call(lib, "GetCurrentLevelName", vp, true) || "")) return;
  const pc = call(lib, "GetPlayerController", vp, 0),
    cls = find(barPath);
  if (!valid(pc) || !valid(cls)) return;
  const bar = call(lib, "GetActorOfClass", pc, cls);
  if (!valid(bar)) return;
  const pawn = call(lib, "GetPlayerPawn", pc, 0);
  if (localCharacter(pawn, connection)) setup(lib, pc, bar, pawn, vp);
}
// Class selection can replace the pawn without loading the map. Keep the
// scoreboard and the frozen round, never bind input to a stale character.
function playerReady(r, now) {
  const live = valid(r.pawn) && valid(r.inv) && valid(r.use);
  if (live && now < r.pawnAt) return true;
  r.pawnAt = now + 450;
  const owner = call(r.lib, "GetPlayerPawn", r.pc, 0);
  const nextPawn = localCharacter(owner, connection) ? owner : null;
  if (live && valid(nextPawn) && name(nextPawn) === name(r.pawn)) return true;
  suspend(r, now);
  r.meta.menu = false;
  r.meta.focus = "";
  if (r.dirty) refresh(r);
  r.pawn = nextPawn;
  r.use = prop(nextPawn, "UseComponentNew");
  r.inv = prop(nextPawn, "InventoryComponent");
  r.camera = null;
  r.checkAt = 0;
  return valid(r.use) && valid(r.inv);
}
function update() {
  const now = Date.now();
  if (travel || now < next) return;
  if (!room) {
    next = now + 1100;
    const lib = find("/Script/Engine.Default__GameplayStatics");
    if (valid(lib)) opened(lib);
    return;
  }
  const r = room,
    m = r.meta;
  if (![r.pc, r.bar, r.actor, r.orders, r.action].every(valid)) {
    removeBoard();
    return;
  }
  if (!playerReady(r, now)) {
    r.near = false;
    next = now + 310;
    return;
  }
  if (!valid(r.camera)) r.camera = call(r.lib, "GetPlayerCameraManager", r.pc, 0);
  if (!valid(r.camera)) {
    suspend(r, now);
    if (r.dirty) refresh(r);
    return;
  }
  const eye = call(r.camera, "GetCameraLocation");
  const look = call(r.camera, "GetCameraRotation");
  if (r.recovery.sample(now)) {
    if (r.dirty) refresh(r);
    r.stage?.update(game, eye, now);
    next = now + 45;
    return;
  }
  const lifted =
    m.focus.startsWith("card:") && r.hand.length
      ? handPoses(handPlane(r.pos, eye), r.hand, animateFan(r.lifts, m.focus, 0))
      : null;
  const view = sight(r.pos, eye, look, r.hand, lifted, m.focus, r.layout);
  const live = active(game, m);
  if (!view.near && !(live && inPlayArea(r.pos, eye))) {
    if (r.near || live) {
      // A sip and a step out of range may occur between the same two ticks.
      if (active(game, m) && !m.menu) checkDrink(r, carried(r), now);
      suspend(r, now);
      r.near = false;
      m.menu = false;
      m.focus = "";
      m.alert = "";
      refresh(r);
    }
    // Keep the bartender facing approaching players, independent of the
    // smaller distance at which the table itself accepts input.
    if (r.stage?.permanent) {
      r.stage.update(game, eye, now);
      next = now + (Math.hypot(eye.X - r.pos.X, eye.Y - r.pos.Y) < 1100 ? 30 : 95);
    } else next = now + 310;
    return;
  }
  if (r.near !== view.near) {
    r.near = view.near;
    if (!r.near) clearFocus(r);
    r.checkAt = 0;
    r.dirty = true;
  }
  const menu = prop(r.pc, "bShowMouseCursor") === true || valid(prop(r.pc, "ActiveScreen"));
  if (menu !== m.menu) {
    if (menu) {
      r.menuAt = now;
      m.armed = -1;
    } else {
      if (m.due) m.due += now - r.menuAt;
      if (r.dropAt) r.dropAt += now - r.menuAt;
      if (r.riseAt) r.riseAt += now - r.menuAt;
    }
    m.menu = menu;
    r.checkAt = 0;
    r.dirty = true;
  }
  const used = r.bound?.component === r.action && prop(r.action, "Usable") === false;
  if (used || now >= r.checkAt) {
    const state = call(r.lib, "GetGameState", r.pc);
    const shared = prop(state, "PlayerArray")?.length !== 1 || prop(r.pawn, "Role") !== 3;
    if (shared !== r.multi) {
      // Guests can arrive or leave after the pour. Keep the existing glasses
      // and switch only those still on the counter, never a mug in hand.
      for (const cup of r.cups)
        if (cup && valid(cup.actor))
          call(cup.actor, "SetActorEnableCollision", !shared && game.phase === "play");
      r.multi = shared;
    }
    r.busy = call(r.bar, "HasUnclaimedDrinkables") === true;
    r.checkAt = now + 420;
  }
  const useKey = r.drinks.update(now, menu, active(game, m) && r.near);
  const pressed = (used || useKey) && r.bound?.component === r.action ? r.bound.id : "";
  const item = carried(r);
  if (active(game, m) && !menu) checkDrink(r, item, now);
  if ((!r.multi && r.busy) || item.foreign) suspend(r, now);
  if (!active(game, m)) {
    const reason =
      !r.multi && r.busy
        ? "请先取走吧台上的酒"
        : item.foreign
          ? "请先放下手中物品"
          : !r.multi && !r.locked && prop(r.orders, "Usable") !== true
            ? "酒吧正忙"
            : "";
    if (m.alert !== reason) {
      m.alert = reason;
      r.dirty = true;
    }
  }
  if (pressed) {
    clearFocus(r);
    if (pressed !== "bar-guard" && !menu && !m.alert && view.focus === m.focus) move(r, pressed, now);
  }
  if (m.receiptUntil && now >= m.receiptUntil) {
    m.receiptUntil = 0;
    r.dirty = true;
  }
  const blockedBoard = !!m.alert && !menu && view.focus === "board";
  if (!!m.boardAlert !== blockedBoard) {
    m.boardAlert = blockedBoard;
    r.dirty = true;
  }
  if (m.noticeUntil && now >= m.noticeUntil) {
    m.noticeUntil = 0;
    r.dirty = true;
  }
  const aimed = menu || m.alert ? "" : view.focus;
  if (aimed !== m.focus) {
    m.focus = aimed;
    if (["jar", "till"].includes(aimed) && active(game, m)) m.credits = safe(() => r.book.balance());
    m.suppressedTip = "";
    r.dirty = true;
  }
  if (r.drinks.clicked() && !pressed && !item.foreign && item.i < 0 && r.near) {
    for (const action of clicks(game, m, m.focus, r.hand)) if (!move(r, action, now)) break;
  }
  if (game.phase === "coin" && !menu) {
    const side = coinFace(game, m, now);
    if (m.side !== side) {
      m.side = side;
      r.dirty = true;
    }
  }
  if (!menu && active(game, m)) animateCups(r, now);
  const auto = timer(game, m, now);
  if (auto) move(r, auto, now);
  let want = r.near && !r.recovery.sample(now) ? intent(game, m, m.focus, r.hand, r.layout.links) : null;
  r.atTable = active(game, m);
  // The bar terminal is shared. In co-op keep it available to teammates.
  setOrders(r, !r.multi && (r.atTable || !!(want && m.focus === "board")));
  if (r.multi && r.near && r.atTable && !menu && !want) {
    // The thin strip in front of Lloyd also targets the shared terminal.
    // Shadow it on *this player's* use component, without toggling anyone
    // else's ability to order. A real table target always takes precedence.
    const blocked = r.bound?.id === "bar-guard";
    const hovering = name(safe(() => call(r.use, "GetHoveringUsable")));
    if (blocked || hovering === name(r.orders) || (!m.booking && valid(r.jar) && hovering === name(r.jar)))
      want = ["bar-guard", ""];
  }
  focus(r, want);
  // Fill() may enable pickup when the animation ends. Only the focused mug
  // can be used, and while targeting a card every native pickup is disarmed.
  for (let i = 0; i < 3; i++) {
    const u = r.cups[i]?.use;
    if (u && r.bound?.component !== u && prop(u, "Usable") === true) call(u, "SetCanUse", false);
  }
  r.hud.update(now);
  r.stage?.update(game, eye, now);
  if (r.cast && (now - r.cast.at >= castMs || menu || !r.near || !r.atTable)) {
    r.cast = null;
    r.dirty = true;
  }
  if (r.dirty) refresh(r);
  presentHand(r, eye, look, now);
}
function protectedUpdate() {
  try {
    update();
  } catch (e) {
    log("运行异常 " + e + " " + String(e.stack || "").slice(0, 280));
    next = Date.now() + 6000;
    removeBoard();
  }
}
let scanAt = 0;
function sample() {
  const now = Date.now();
  if (now < scanAt || travel || now < next) return;
  const tween = room?.near && (room.hand.length || room.layout.rows.length || room.tipRows.length);
  scanAt = now + (tween ? 16 : 32);
  protectedUpdate();
}
// Register the host callback directly. With a JS wrapper the host restores
// its shorter timer deadline before control returns to JS, so a slow frame
// may interrupt the wrapper at the boundary even after sample() finishes.
const tick =
  typeof __withExecBudget === "function" ? __withExecBudget.bind(undefined, 12000, sample) : sample;
RegisterLoadMapPreHook(() => {
  travel = true;
  removeBoard(true);
});
RegisterLoadMapPostHook(() => {
  travel = false;
  next = Date.now() + 900;
});
// A late frame can interrupt a one-shot callback before it queues its successor.
// Let the engine own the repeating timer so the next sip always resolves.
setInterval(tick, 16);
log("炉心酒局已加载");
