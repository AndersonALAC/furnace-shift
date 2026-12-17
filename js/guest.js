// Pure theme selection and animation timing. None of this touches the deal,
// the journal, the random number stream or the native wallet.
import { showDuration, cupAttention } from "./show.js";
import { DECK } from "./balance.js";
import { current, targetable } from "./game.js";
export const cues = [
  "idle",
  "pour",
  "select",
  "cheers",
  "drink",
  "tipsy",
  "card",
  "win",
  "loss",
  "draw",
  "welcome",
  "selectTipsy",
  "drinkTipsy",
  "cheersTipsy",
  "pourTipsy",
];
export const resident = "lloyd",
  house = "amber",
  custom = "local";
export const title = (m) => (m.theme === house ? "琥珀" : m.theme === custom ? m.localTitle : "劳埃德");
export function nextTheme(m) {
  if (m.theme === house) return resident;
  if (m.theme === custom) return house;
  return m.localTitle ? custom : house;
}
export function parseTheme(file) {
  try {
    if (typeof file !== "string" || file.length > 8192) return null;
    const x = JSON.parse(file);
    if (
      x?.version !== 1 ||
      !x.clips?.idle ||
      typeof x.name !== "string" ||
      !x.name.trim() ||
      x.name.length > 10 ||
      /[\x00-\x1f<>]/.test(x.name)
    )
      return null;
    // Paths are always built from our own fixed role names, never a manifest URL.
    if (typeof x.set !== "string" || !/^set-[0-9a-f]{12}$/.test(x.set)) return null;
    const clips = {},
      icons = [];
    let total = 0;
    for (const key of cues) {
      const c = x.clips[key];
      if (c == null) continue;
      if (
        !Number.isInteger(c.frames) ||
        c.frames < 1 ||
        c.frames > 90 ||
        !Number.isInteger(c.fps) ||
        c.fps < 1 ||
        c.fps > 30
      )
        return null;
      total += c.frames;
      const end = ["loop", "hold", "idle"].includes(c.end) ? c.end : undefined;
      clips[key] = { frames: c.frames, fps: c.fps, sound: c.sound === true, ...(end ? { end } : {}) };
    }
    // The bundled importer can output 884 frames across 15 cues at 30 fps.
    if (!clips.idle || total > 900) return null;
    for (const k of DECK) if (x.icons?.[k] === true) icons.push(k);
    if (!icons.includes("flint") && x.icons?.blackout === true) icons.push("blackout");
    const aspect = x.layout === "wide" ? 4 / 3 : 1;
    return {
      set: x.set,
      name: x.name.trim(),
      clips,
      icons,
      aspect,
      portraits: x.portraits === true,
      duelIcons: x.duelIcons === 1,
      preferred: x.preferred === true,
      rose: x.lighting === "rose",
      numerals: x.numerals === "brush",
      ...(x.performance === 1 ? { performance: true } : {}),
    };
  } catch {
    return null;
  }
}
export function preferences(raw, local) {
  let o;
  try {
    o = JSON.parse(raw);
  } catch {}
  const picked = o?.theme || (!raw && local?.preferred ? custom : resident);
  return {
    theme: picked === house || (picked === custom && local) ? picked : resident,
    muted: o?.muted === true,
    localTitle: local?.name || "",
  };
}
// The native first-person mug obscures the camera until it is lowered.
export const lowerCupMs = 2800;
const sipStart = lowerCupMs - 100;
const sipEnd = sipStart + 1620;
const affected = (s) => s.bot >= current(s).limit * 0.6 || s.report?.delta?.[1] >= 6;
export function revealDuration(s, m) {
  if (!m.theme || m.theme === resident) return 4200;
  if (m.theme === custom && m.fullShow) return showDuration(s);
  return sipEnd + (s.outcome ? 1650 : affected(s) ? 970 : 90);
}
export function decision(s, m, now, skillUntil = 0) {
  if (!m.theme || m.theme === resident || m.paused || m.error || m.alert) return null;
  if (m.booking) return m.recap && s.phase === "result" ? s.outcome : "idle";
  if (["draw", "discard"].includes(s.phase)) return affected(s) ? "tipsy" : "idle";
  if (
    s.phase === "held" ||
    s.phase === "second" ||
    (s.phase === "play" && s.final?.id === "two" && s.taken.length)
  )
    return "cheers";
  if (["mix", "coin"].includes(s.phase)) return "idle";
  if (["proposal", "accepted"].includes(s.phase)) return "card";
  if (s.phase === "pour") return "pour";
  const strong = s.bot >= current(s).limit * 0.6;
  if (s.phase === "reveal") {
    const ms = revealDuration(s, m) - Math.max(0, m.due - now);
    if (ms < sipStart) return "cheers";
    if (ms < sipEnd) return "drink";
    if (s.outcome) return s.outcome;
    if (affected(s)) return "tipsy";
    return "idle";
  }
  if (s.phase !== "play") return null;
  if (skillUntil > now) return "card";
  if (m.focus.startsWith("cup:") && targetable(s, Number(m.focus.slice(4)))) return "select";
  return strong ? "tipsy" : "idle";
}
export function pose(cue, elapsed) {
  switch (cue) {
    case "select":
    case "card":
      return 1;
    case "cheers":
      return 2;
    case "drink":
      return elapsed < 320 || elapsed >= 1280 ? 3 : 4;
    case "tipsy":
    case "win":
      return 5;
    case "loss":
      return 2;
    case "draw":
      return 0;
    case "pour":
      return elapsed < 650 ? 0 : elapsed < 1850 ? 1 : 2;
    default:
      return 0;
  }
}
export function localFrame(local, cue, elapsed) {
  const role = local.clips[cue] ? cue : cue === "win" && local.clips.tipsy ? "tipsy" : "idle";
  const c = local.clips[role],
    idx = Math.floor((Math.max(0, elapsed) * c.fps) / 1000);
  const end = ["idle", "tipsy", "loss", "win", "draw"].includes(role)
    ? "loop"
    : role === "welcome" && c.end === "idle"
      ? "idle"
      : "hold";
  if (end === "idle" && idx >= c.frames)
    return localFrame(local, "idle", elapsed - (c.frames * 1000) / c.fps);
  const number = end === "loop" ? idx % c.frames : Math.min(c.frames - 1, idx);
  return role + "-" + String(number).padStart(2, "0");
}
export function director() {
  const attention = cupAttention();
  let role = null,
    entered = 0,
    skillUntil = 0,
    welcomeUntil = 0,
    lastSound = -Infinity,
    pausedAt = null,
    lastTheme = null;
  return {
    notify(id, now) {
      if (id.startsWith("start:")) welcomeUntil = now + 1450;
      if (["use", "order", "force"].includes(id)) {
        welcomeUntil = 0;
        skillUntil = now + 790;
      }
    },
    reset() {
      role = null;
      attention.reset();
      pausedAt = null;
      skillUntil = welcomeUntil = 0;
      lastTheme = null;
    },
    sample(s, m, now, local) {
      if (m.menu) {
        if (pausedAt === null) pausedAt = now;
        return undefined;
      }
      if (pausedAt !== null) {
        attention.shift(now - pausedAt);
        entered += now - pausedAt;
        if (skillUntil) skillUntil += now - pausedAt;
        if (welcomeUntil) welcomeUntil += now - pausedAt;
        pausedAt = null;
      }
      let cue = decision(s, m, now, skillUntil);
      if (cue && s.phase === "play" && !m.booking && cue !== "card") {
        const aim = cue === "select" ? Number(m.focus.slice(4)) : -1;
        if (attention.sample(aim, now)) cue = "select";
        else if (aim >= 0) cue = s.bot >= current(s).limit * 0.6 ? "tipsy" : "idle";
      } else attention.reset();
      const customMode = m.theme === custom && !!local;
      if (cue && customMode) {
        if (((m.booking && !m.recap) || (s.phase === "mix" && now < welcomeUntil)) && local.clips.welcome)
          cue = "welcome";
        else {
          const beforeSip = s.phase === "reveal" && cue === "cheers" ? s.report.delta[1] : 0;
          if (s.bot - beforeSip >= current(s).limit * 0.6 && local.clips[cue + "Tipsy"]) cue += "Tipsy";
        }
      }
      if (!cue) {
        this.reset();
        return null;
      }
      const edge = role !== cue || lastTheme !== m.theme;
      if (edge) {
        entered = now;
        role = cue;
        lastTheme = m.theme;
      }
      const elapsed = Math.max(0, now - entered);
      const frame = customMode ? localFrame(local, cue, elapsed) : pose(cue, elapsed);
      const sound = !!(
        customMode &&
        edge &&
        !m.muted &&
        local.clips[cue]?.sound &&
        (cue !== "tipsy" || s.phase === "reveal") &&
        (!cue.startsWith("cheers") || s.phase === "held") &&
        (!cue.startsWith("select") || now - lastSound > 1200)
      );
      if (sound) lastSound = now;
      return { cue, frame, sound };
    },
  };
}
