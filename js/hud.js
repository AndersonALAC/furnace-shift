// The rig already owns the scale, bounce and fade. Borrow its local image
// while BeerBuffAnimation runs. Never apply or remove a gameplay buff.
import { CARD_BEER } from "./balance.js";
import { cardLevel, temp } from "./duel.js";

export const drawTime = (count) => (count <= 1 ? 1750 : 1250 * count + 120);

export function awards(s) {
  if (s.phase !== "draw" || !s.drawn.length) return [];
  return s.hand.slice(-s.drawn.length).map((c) => {
    if (c.hidden) return { art: "back", beer: null };
    const rank = temp(c.id) ? c.rank : cardLevel(s, c.id);
    return { art: c.id + "-" + Math.max(1, rank), beer: CARD_BEER[c.id] };
  });
}

export function barHud(r, { call, valid, prop, name, safe, log, rowTexture }) {
  const queue = [];
  let active = null,
    gap = 0,
    retryAt = 0,
    warned = false;
  let hidden = [];
  const localHUD = () =>
    (safe(() => FindAllOf("HUD_SpaceRig_C")) || []).find(
      (h) => valid(h) && call(h, "IsInViewport") && name(call(h, "GetOwningPlayer")) === name(r.pc),
    );
  // The high-priority blank action suppresses ordering just for this
  // player. Hide its otherwise empty E prompt, never the reticle or tips.
  function guard(on) {
    if (on === !!hidden.length) return;
    if (!on) {
      for (const { widget, alpha } of hidden)
        if (valid(widget))
          safe(() => {
            if (call(widget, "GetRenderOpacity") === 0) call(widget, "SetRenderOpacity", alpha);
          });
      hidden = [];
      return;
    }
    const hud = safe(localHUD);
    if (!valid(hud)) return;
    for (const key of ["Usable", "BS_UsableItem_384"]) {
      const widget = prop(hud, key);
      const alpha = valid(widget) && safe(() => call(widget, "GetRenderOpacity"));
      if (!Number.isFinite(alpha) || alpha <= 0) continue;
      hidden.push({ widget, alpha });
      safe(() => call(widget, "SetRenderOpacity", 0));
    }
  }
  function resolve() {
    const hud = localHUD();
    if (!hud) return null;
    const anim = prop(hud, "BeerBuffAnimation"),
      icon = prop(prop(hud, "UI_BeerBuff_Spacerig"), "BuffImage");
    return valid(anim) && valid(icon) ? { hud, anim, icon } : null;
  }
  function owns({ icon, tex }) {
    return valid(icon) && valid(tex) && name(prop(icon, "Brush")?.ResourceObject) === name(tex);
  }
  function release(stop) {
    const old = active;
    active = null;
    if (!old || !valid(old.icon)) return;
    const { hud, anim, icon, original, scale } = old;
    const mine = owns(old);
    if (mine && stop && valid(hud) && valid(anim)) safe(() => call(hud, "StopAnimation", anim));
    if (scale) {
      const current = prop(icon, "RenderTransform")?.Scale;
      if (
        current &&
        Math.abs(current.X - (scale.X * 320) / 566) < 1e-5 &&
        Math.abs(current.Y - scale.Y) < 1e-5
      )
        safe(() => call(icon, "SetRenderScale", scale));
    }
    if (mine) safe(() => call(icon, "SetBrushFromTexture", valid(original) ? original : null, false));
  }
  function reset(unloading = false) {
    queue.length = 0;
    if (unloading) {
      active = null;
      hidden = [];
    } else {
      guard(false);
      release(true);
    }
  }
  function update(now) {
    if (!active && !queue.length) return;
    try {
      if (active) {
        const { hud, anim } = active;
        if (!owns(active)) {
          // The real beer service took over. Never stop its sequence.
          release(false);
          queue.length = 0;
          return;
        }
        if (valid(hud) && valid(anim) && call(hud, "IsAnimationPlaying", anim)) return;
        release(false);
      }
      if (!queue.length || r.meta.menu || now < retryAt) return;
      retryAt = now + 90;
      const ui = resolve();
      if (!ui || call(ui.hud, "IsAnimationPlaying", ui.anim)) return;
      const row = queue.shift();
      const art = r.stage?.cardArt(row.art),
        tex = valid(art) ? art : rowTexture(row);
      if (!valid(tex)) return;
      const { hud, anim, icon } = ui;
      const original = prop(icon, "Brush")?.ResourceObject;
      const scale = valid(art) ? prop(icon, "RenderTransform")?.Scale : null;
      active = { ...ui, original, tex, scale };
      call(icon, "SetBrushFromTexture", tex, false);
      if (scale) call(icon, "SetRenderScale", { X: (scale.X * 320) / 566, Y: scale.Y });
      const start = 0.38,
        length = call(anim, "GetEndTime") || 2.3;
      call(hud, "PlayAnimation", anim, start, 1, 0, Math.max(1, ((length - start) * 1000) / gap), true);
    } catch (e) {
      reset();
      if (!warned) log("获得手牌动画不可用 " + e);
      warned = true;
    }
  }
  return {
    show(s, now) {
      reset();
      queue.push(...awards(s));
      gap = queue.length > 1 ? 1120 : 1550;
      retryAt = now;
    },
    update,
    reset,
    guard,
  };
}
