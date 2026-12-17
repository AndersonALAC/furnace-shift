// The bar remains a normal DRG service desk. We observe its UI, not the
// interact key, and never buy, select, or spawn a drink on the user's behalf.
import { floorEdge, inPlayArea } from "./controls.js";
const menu = "/Game/GameElements/Bar/UI/UI_Bar_OrderMenu.UI_Bar_OrderMenu_C:";
const audio = "/Game/Audio/SFX/LloydTalk/";
const extras = "/Game/LevelElements/Spacerig/Bar/Bartender/";
const pour = "ANIM_Drone_Bartender_Pour01";
const effect = extras + "P_Bartender_Pour";
const cues = [
  "LloydIdle02A_1",
  "LloydIdle03A_1",
  "LloydIdle03A_2",
  "LloydIdle03A_3",
  "LloydIdle03A_4",
  "LloydIdle03A_5",
  "LloydNoMore",
  "LloydWhatWillItBe",
  "LloydPourA_1",
  "LloydHereYouGo",
]
  .map((k) => audio + k + "_Cue")
  .concat("/Game/Audio/SFX/UI/Menu/BarMenu/BarMenu_Beer_Pour_Cue");
const objectPath = (p) => p + "." + p.slice(p.lastIndexOf("/") + 1);
const safe = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};
const smooth = (x) => {
  const t = Math.max(0, Math.min(x, 1));
  return t * t * (3 - 2 * t);
};
// Match the continuous camera mask in M_RoseBar, in local centimetres.
// The stage lights are separate from both the material and the 265 cm
// minigame interaction radius.
export function barWeight(point, eye) {
  const x = Math.max(0, Math.abs(eye.X - point.X) - 335);
  const y = Math.max(0, Math.abs(eye.Y - point.Y - 480) - 575);
  const z = Math.abs(eye.Z - point.Z - 35);
  return (
    (1 - smooth(Math.min(Math.hypot(x, y), floorEdge(point, eye)) / 245)) * (1 - smooth((z - 116) / 139))
  );
}
// A normal close can arrive before the success callback. Hold that fallback
// through one :HasUnclaimedDrinkables sample. An explicit cancel is immediate.
export function orderEvents() {
  let open = false,
    done = true,
    closeAt = Infinity,
    pending = [];
  function finish(voice) {
    done = true;
    open = false;
    closeAt = Infinity;
    if (voice) pending.push(voice);
  }
  return {
    receive(id, now) {
      if (id === "show") {
        if (!open) {
          if (!done) finish("cancel");
          open = true;
          done = false;
          closeAt = Infinity;
          pending.push("talk");
        }
      } else if (!done) {
        if (id === "cancel") finish("cancel");
        else if (id === "sold") finish("serve");
        else if (id === "close" && open) {
          open = false;
          closeAt = now + 540;
        }
      }
    },
    take(now) {
      if (now >= closeAt) finish("cancel");
      return pending.shift() || "";
    },
    reset() {
      finish("");
      pending.length = 0;
    },
    get open() {
      return open;
    },
  };
}
// The dance floor in front of the jukebox is separate from the counter.
// Small camera bob and turning in place are fine. Walking starts a new wait.
export function onFloor(bar, eye) {
  if (!bar || !eye) return false;
  const x = Math.abs(eye.X - bar.X - 12),
    y = Math.abs(eye.Y - bar.Y - 610);
  return x <= 266 && y <= 266 && x + y <= 441 && Math.abs(eye.Z - bar.Z - 38) <= 56;
}
export function floorChat(random = Math.random) {
  let anchor = null,
    deadline = Infinity,
    quietUntil = 0;
  function reset() {
    anchor = null;
    deadline = Infinity;
  }
  function wait(now, base, span) {
    return now + base + Math.round(random() * span);
  }
  return {
    reset,
    sample(bar, eye, now, blocked) {
      if (blocked || !onFloor(bar, eye)) {
        reset();
        return "";
      }
      if (!anchor || Math.hypot(eye.X - anchor.X, eye.Y - anchor.Y, eye.Z - anchor.Z) > 26) {
        anchor = { X: eye.X, Y: eye.Y, Z: eye.Z };
        deadline = Math.max(quietUntil, wait(now, 40000, 35000));
      }
      if (now < deadline) return "";
      quietUntil = deadline = wait(now, 75000, 60000);
      return "floor";
    },
  };
}
// One visit includes both the bar and the dance floor. An edge step, a jump,
// closing a menu or a missed roll must not start another greeting.
export function arrivals(random = Math.random) {
  let inside = false,
    outsideAt = null,
    next = 0;
  return {
    sample(bar, eye, now, busy) {
      if (!bar || !eye) return "";
      if (!inPlayArea(bar, eye)) {
        outsideAt ??= now;
        if (now - outsideAt >= 3500) inside = false;
        return "";
      }
      if (outsideAt != null && now - outsideAt >= 3500) inside = false;
      outsideAt = null;
      if (inside) return "";
      inside = true;
      if (busy || now < next) return "";
      next = now + 45000;
      return random() < 0.85 ? "greet" : "";
    },
  };
}
export function barService(r, api) {
  const { valid, prop, find, call, asset, log } = api;
  const write = api.set || ((o, k, v) => SetProperty(o, k, v));
  const subscribe =
    api.subscribe || ((path, callback) => RegisterHook(path, callback, null, { sync: false }));
  const unsubscribe = api.unsubscribe || ((ids) => UnregisterHook(ids[0], ids[1]));
  const of = (key) =>
    typeof FindAllInstancesOfClass === "function" ? FindAllInstancesOfClass(key) : FindAllOf(key);
  const hooks = [],
    silenced = new Map(),
    events = orderEvents(),
    chat = floorChat(api.random),
    arrival = arrivals(api.random);
  let active = false,
    pourNotify = null,
    originalFX = null,
    tryAt = 0,
    observed = false;
  let checkAt = 0,
    controllerMenu = null,
    wasBusy = false,
    wasVisible = false;
  function quiet() {
    for (const key of cues) {
      if (valid(silenced.get(key)?.item)) continue;
      const item = find(objectPath(key)),
        gain = prop(item, "VolumeMultiplier");
      if (!valid(item) || !Number.isFinite(gain) || gain === 0) continue;
      safe(() => write(item, "VolumeMultiplier", 0));
      if (prop(item, "VolumeMultiplier") === 0) silenced.set(key, { item, gain });
    }
    if (valid(pourNotify)) return;
    const notifyPath = objectPath(extras + pour) + ":AnimNotify_PlayParticleEffect_0";
    const notify =
      find(notifyPath) ||
      safe(() =>
        of("AnimNotify_PlayParticleEffect").find(
          (t) => valid(t) && t.GetFullName().endsWith(" " + notifyPath),
        ),
      );
    const ps = prop(notify, "PSTemplate");
    if (valid(notify) && valid(ps) && safe(() => ps.GetName()) === "P_Bartender_Pour") {
      // JS wrappers do not hold GC references. Keep the original in UE's
      // root set until the notify owns it again, even across long sessions.
      if (
        !safe(() => {
          ps.AddToRoot();
          return true;
        })
      )
        return;
      safe(() => write(notify, "PSTemplate", null));
      if (!valid(prop(notify, "PSTemplate"))) {
        originalFX = ps;
        pourNotify = notify;
      } else safe(() => ps.RemoveFromRoot());
    }
  }
  function hook(path, id) {
    const handle = safe(() =>
      subscribe(path, () => {
        if (active && r.near && !r.locked && !r.atTable && !r.meta.booking) events.receive(id, Date.now());
      }),
    );
    if (handle?.length === 2) hooks.push(handle);
    return !!handle;
  }
  function start(now) {
    if (active) return;
    active = true;
    quiet();
    tryAt = now + 1800;
    observed = hook(menu + "OnShown", "show");
    hook(menu + "OnClosed", "close");
    hook(menu + "Cancel Order", "cancel");
    hook(menu + "OnDrinksPurchased_Event", "sold");
    hook(
      menu +
        "BndEvt__UI_Bar_OrderMenu_ItemSpecial_K2Node_ComponentBoundEvent_1_OnDrinksPurchased__DelegateSignature",
      "sold",
    );
    hook("/Script/FSD.SpaceRigBar:ReceiveBeginSpawningDrinkables", "sold");
    wasBusy = !!r.busy;
    log(
      "本机主题驻场，已静音 " + silenced.size + " 个酒保声音，倒酒特效" + (pourNotify ? "已关闭" : "未加载"),
    );
  }
  function poll(now, eye, speaking = false) {
    if (!active) return "";
    if (now >= tryAt && (!valid(pourNotify) || silenced.size < cues.length)) {
      tryAt = now + 6000;
      quiet();
    }
    const table = r.locked || r.atTable || r.meta.booking;
    const busy =
      table ||
      r.meta.muted ||
      r.meta.error ||
      r.meta.menu ||
      speaking ||
      prop(r.pc, "bShowMouseCursor") === true ||
      valid(prop(r.pc, "ActiveScreen"));
    const greet = arrival.sample(r.pos, eye, now, busy);
    const ambient = greet || chat.sample(r.pos, eye, now, busy || r.near);
    if (!r.near || table) {
      events.reset();
      wasBusy = !!r.busy;
      wasVisible = false;
      return ambient;
    }
    // Some builds don't expose menu hooks. Only a visible order menu counts,
    // never Escape, an unrelated screen or our own lock on BarUsable.
    if (!observed && now >= checkAt) {
      checkAt = now + 140;
      const available = prop(r.orders, "Usable") === true;
      if (!available && !valid(controllerMenu))
        controllerMenu = safe(() =>
          of("UI_Bar_OrderMenu_C").find((v) => valid(v) && call(v, "IsInViewport")),
        );
      const displayed =
        !available && valid(controllerMenu) && safe(() => call(controllerMenu, "IsVisible")) === true;
      if (displayed !== wasVisible) events.receive(displayed ? "show" : "close", now);
      wasVisible = displayed;
    }
    if (!wasBusy && r.busy) events.receive("sold", now);
    wasBusy = !!r.busy;
    return events.take(now) || greet;
  }
  function stop() {
    if (!active) return;
    active = false;
    for (const h of hooks.splice(0)) safe(() => unsubscribe(h));
    events.reset();
    chat.reset();
    controllerMenu = null;
    observed = wasBusy = wasVisible = false;
    for (const { item, gain } of silenced.values())
      if (valid(item) && prop(item, "VolumeMultiplier") === 0)
        safe(() => write(item, "VolumeMultiplier", gain));
    silenced.clear();
    if (valid(pourNotify) && !valid(prop(pourNotify, "PSTemplate"))) {
      const restore = valid(originalFX) ? originalFX : safe(() => asset(effect, "ParticleSystem"));
      if (valid(restore)) safe(() => write(pourNotify, "PSTemplate", restore));
    }
    if (valid(originalFX)) safe(() => originalFX.RemoveFromRoot());
    pourNotify = originalFX = null;
  }
  return { start, poll, stop };
}
