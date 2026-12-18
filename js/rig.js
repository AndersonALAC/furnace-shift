import { padCenters } from "./controls.js";

// Player 0 is the local human on both the host and a joining rig.
// Simulated proxies are never a target for input, inventory or defeat.
export function localCharacter(pawn, { valid, prop, call }) {
  if (!valid(pawn)) return false;
  const role = prop(pawn, "Role");
  return (role === 3 || role === 2) && call(pawn, "IsLocallyControlled") === true;
}

// Let DRG handle the fall, other players' revive opportunity and medical bay.
// Only the live transition into a *settled* loss can start this sequence.
// Neither reading a receipt nor loading the journal can knock anyone out.
const passedOut = 11;
export function recovery(r, api) {
  const { call, valid, log, safe, name, find, prop } = api;
  let fall = null;
  function ownBed(player, now) {
    // DRG's team-wide pass-out also stops the jukebox and destroys mugs.
    // Let it run untouched if the whole team is down. Otherwise use only the
    // local authority's allotted medical bed and that pawn's native fade.
    if (!fall.shared || fall.done || now < fall.check || prop(player, "Role") !== 3) return;
    fall.check = now + 100;
    const state = safe(() =>
      call(player, "GetComponentByClass", find("/Script/FSD.PassedOutStateComponent")),
    );
    if (!valid(state) || safe(() => call(state, "GetStateActive")) !== true) return;
    const destination = prop(state, "Start Transform");
    const p = destination?.Translation;
    if (!p || ![p.X, p.Y, p.Z].every(Number.isFinite) || Math.hypot(p.X, p.Y, p.Z) < 1) return;
    if (!fall.fading) {
      if (prop(state, "WakeInBed") !== false) return;
      safe(() => call(state, "BeginFadeToBlack"));
      if (prop(state, "WakeInBed") !== true) return;
      fall.fading = now;
      log("个人昏睡，准备回医疗舱");
      return;
    }
    if (now - fall.fading < 2500) return;
    fall.done = true;
    safe(() => call(player, "K2_SetActorTransform", destination, false, {}, false));
    // ReceiveStateExit restores the view, including an early teammate revive.
    safe(() => call(player, "ChangeState", 0));
  }
  function sample(now) {
    if (!fall) return false;
    const player = r.pawn;
    if (!valid(player) || name(player) !== fall.owner) {
      fall = null;
      return false;
    }
    const state = safe(() => call(player, "GetCurrentState"));
    if (state === passedOut) {
      if (!fall.down) {
        fall.down = true;
        r.stage?.announce?.("victory");
        log("酒局落败，进入原版昏睡");
      }
      fall.awake = 0;
      ownBed(player, now);
      return true;
    }
    if (!fall.down) {
      if (now - fall.start < 1500) return true;
      log("当前角色未进入昏睡状态");
      fall = null;
      return false;
    }
    if (state !== 0) {
      fall.awake = 0;
      if (now - fall.start > 120000) fall = null;
      return !!fall;
    }
    // Wait for the rig's fade and first person camera to come back.
    if (!fall.awake) fall.awake = now;
    if (now - fall.awake < 1750) return true;
    fall = null;
    r.stage?.announce?.("invite");
    log("原版昏睡结束，邀请再战");
    return false;
  }
  return {
    sample,
    begin(now) {
      if (fall || !localCharacter(r.pawn, api) || safe(() => call(r.pawn, "GetCurrentState")) !== 0)
        return false;
      fall = {
        owner: name(r.pawn),
        start: now,
        down: false,
        awake: 0,
        shared: r.multi,
        check: now + 5000,
        fading: 0,
        done: false,
      };
      safe(() => call(r.pawn, "ChangeState", passedOut));
      return sample(now);
    },
  };
}
// Only glasses spawned for this table can acquire an outline. Use the
// rig's existing stencil pass and keep a fallback light on the coaster for
// low effects settings. The board owns the three local lights, never a mug.
const amber = { R: 1, G: 0.54, B: 0.14, A: 1 };
const aqua = { R: 0.04, G: 1, B: 0.82, A: 1 };
const glow = {
  preview: [amber, 5],
  ready: [amber, 0.85],
  take: [amber, 5],
  target: [aqua, 2.1],
  locked: [aqua, 9],
};
export function cupLights(r, { valid, prop, call, find, safe, log, transform }) {
  const pads = padCenters.map(() => ({}));
  function outline(pad, cup) {
    const old = pad.mesh;
    if (valid(old) && prop(old, "CustomDepthStencilValue") === 1) {
      call(old, "SetRenderCustomDepth", false);
      call(old, "SetCustomDepthStencilValue", pad.stencil);
    }
    pad.mesh = null;
    if (!valid(cup?.actor)) return;
    const mesh = call(cup.actor, "GetComponentByClass", find("/Script/Engine.SkeletalMeshComponent"));
    if (!valid(mesh) || prop(mesh, "bRenderCustomDepth") !== false) return;
    const stencil = prop(mesh, "CustomDepthStencilValue");
    if (!Number.isInteger(stencil)) return;
    pad.mesh = mesh;
    pad.stencil = stencil;
    call(mesh, "SetCustomDepthStencilValue", 1);
    call(mesh, "SetRenderCustomDepth", true);
  }
  function create(i) {
    const cls = find("/Script/Engine.PointLightComponent");
    if (!valid(cls)) return null;
    const p = { X: r.pos.X + padCenters[i], Y: r.pos.Y + 13, Z: r.pos.Z + 4 };
    const lamp = call(r.actor, "AddComponentByClass", cls, true, transform(p, false), false);
    if (!valid(lamp)) return null;
    call(lamp, "SetVisibility", false, false);
    call(lamp, "SetCastShadows", false);
    call(lamp, "SetIntensityUnits", 2); // lumens
    call(lamp, "SetAttenuationRadius", 27);
    call(lamp, "SetSourceRadius", 4);
    call(lamp, "SetSpecularScale", 0.1);
    call(lamp, "K2_SetWorldLocation", p, false, {}, true);
    return lamp;
  }
  return (i, cup, cue) => {
    const pad = pads[i];
    const style = cup && glow[cue];
    // Custom depth draws through the card. Let the coaster and corners
    // carry the highlight while the card crosses the glass.
    const next = style && r.cast?.target !== i ? cup : null;
    if (pad.cup !== next) safe(() => outline(pad, next));
    pad.cup = next;
    if (pad.style === style) return;
    pad.style = style;
    try {
      if (style && pad.light === undefined) pad.light = create(i);
      if (!valid(pad.light)) return;
      if (style) {
        call(pad.light, "SetLightColor", style[0], true);
        call(pad.light, "SetIntensity", style[1]);
      }
      call(pad.light, "SetVisibility", !!style, false);
    } catch (e) {
      if (valid(pad.light)) safe(() => call(pad.light, "SetVisibility", false, false));
      pad.light = null;
      log("杯垫灯不可用，保留选中标记 " + e);
    }
  };
}

// Vanilla pickup equips a replicated ITM_BarGlass. In co-op a peer cannot
// own a server item backed by a private recipe. Put the same filled mug on
// the original FP socket, run the original montages and leave inventory alone.
const path = "/Game/CharacterStructure/Gear_Drink/FP/1P_Drink_";
const socket = "Dwarf_HandR_AttachSocket";

export function localDrinks(r, { call, valid, prop, safe, find, asset, log }) {
  let hand = null,
    keys = null,
    useDown = false,
    fireDown = false,
    clicked = false;
  function bindings() {
    const maps = prop(find("/Script/Engine.Default__InputSettings"), "ActionMappings") || [];
    const keysFor = (action, fallback) => {
      const codes = maps
        .filter((m) => m.ActionName === action && m.Key?.KeyName && m.Key.KeyName !== "None")
        .map((m) => m.Key.KeyName);
      return (codes.length ? [...new Set(codes)] : fallback).map((KeyName) => ({ KeyName }));
    };
    return {
      use: keysFor("Use", ["E", "Gamepad_FaceButton_Left"]),
      fire: keysFor("Fire", ["LeftMouseButton", "Gamepad_RightTrigger"]),
    };
  }
  function finishTake() {
    const { anim, clip } = hand;
    hand.clip = null;
    if (valid(anim) && valid(clip))
      safe(() => {
        if (call(anim, "Montage_IsPlaying", clip)) call(anim, "Montage_Stop", 0.09, clip);
      });
  }
  function start(take) {
    // Montage_Play(...,false) can overlay a running dynamic idle in DRG.
    // Stop only our own previous take, never the pawn's other slots.
    finishTake();
    const { anim } = hand;
    const clip = asset(path + take + "_A_Montage", "AnimMontage");
    if (!valid(clip)) return 0;
    const length = call(anim, "Montage_Play", clip, 1, 0, 0, false);
    if (length > 0) hand.clip = clip;
    return length || 0;
  }
  function stop() {
    if (!hand) return;
    const { actor } = hand;
    finishTake();
    hand = null;
    if (valid(actor)) safe(() => call(actor, "K2_DestroyActor"));
  }
  function grab(slot, i, now) {
    if (hand || !valid(slot?.actor)) return false;
    const actor = slot.actor;
    try {
      const anim = call(r.pawn, "GetFPAnimInstance"),
        arm = valid(anim) && call(anim, "GetOwningComponent");
      const mesh = call(actor, "GetComponentByClass", find("/Script/Engine.SkeletalMeshComponent"));
      if (!valid(anim) || !valid(arm) || !valid(mesh) || !call(arm, "DoesSocketExist", socket))
        throw Error("找不到第一人称右手或杯子");
      call(actor, "SetActorEnableCollision", false);
      call(slot.use, "SetCanUse", false);
      if (call(mesh, "K2_AttachToComponent", arm, socket, 2, 2, 2, false) === false)
        throw Error("挂载酒杯失败");
      hand = { i, actor, mesh, anim, full: true, rest: 0, clip: null };
      const duration = safe(() => start("GrabMug")) || 0;
      hand.rest = now + Math.max(40, duration * 1000 - 90);
      return true;
    } catch (e) {
      log("本地拿杯失败 " + e);
      return false;
    }
  }
  function update(now, menu, cardInput = false) {
    clicked = false;
    if (!r.multi && !hand && !cardInput) {
      useDown = fireDown = false;
      keys = null;
      return false;
    }
    keys ??= bindings();
    const down = (k) => call(r.pc, "IsInputKeyDown", k) === true;
    const pressed = (k) => call(r.pc, "WasInputKeyJustPressed", k) === true;
    const use = keys.use.some(down),
      // A button already held when grabbing the mug is not a new sip.
      fire = keys.fire.some(down);
    const pick = !menu && !useDown && (use || keys.use.some(pressed));
    const trigger = !menu && !fireDown && (fire || keys.fire.some(pressed));
    clicked = cardInput && trigger && !hand;
    const drink = hand?.full && trigger;
    useDown = use;
    fireDown = fire || trigger;
    if (hand && (!valid(hand.actor) || !valid(hand.anim) || !valid(hand.mesh))) stop();
    if (hand && drink) {
      hand.full = false;
      hand.rest = 0;
      hand.sip = now;
      safe(() => start("Drinking"));
    } else if (hand?.full && now >= hand.rest && hand.rest) {
      hand.rest = 0;
      finishTake();
      safe(() => {
        const idle = asset(path + "Idle_A", "AnimSequence");
        const playing =
          valid(idle) &&
          call(
            hand.anim,
            "PlaySlotAnimationAsDynamicMontage",
            idle,
            "DefaultSlot",
            0.09,
            0.1,
            1,
            100000,
            -1,
            0,
          );
        if (valid(playing)) hand.clip = playing;
      });
    } else if (hand?.sip && now - hand.sip > 1680) {
      hand.sip = 0;
      safe(() => call(hand.mesh, "SetPosition", 0, false));
    }
    return pick && r.multi;
  }
  return {
    grab,
    update,
    clicked: () => clicked,
    stop,
    current: () => (hand ? { i: hand.i, full: hand.full, foreign: false } : null),
  };
}
