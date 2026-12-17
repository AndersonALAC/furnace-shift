// Presentation-only stage directions for a complete local theme pack. All
// keys are semantic role names; packs map their own media to these roles.
import { animationLevel, RULES } from "./balance.js";
import { current, targetable, open } from "./game.js";
import { variantLevel } from "./variants.js";
const pad = (n, k = 2) => String(n).padStart(k, "0");
const expressions = Array.from({ length: 15 }, (_, i) => "STANDBY_A_TYPEA_" + pad(i + 1));
const b = "STANDBY_A_TYPEB",
  c = "STANDBY_A_TYPEC_";
const stagger = [c + "01", "FLIP_" + c + "02", c + "03"];
const juggle = [c + "05", c + "06", c + "07"];
const blink = "STANDBY_A_TYPEA_MABATAKI",
  eyes = "STANDBY_A_TYPEA_CLOSE";
const tricks = [
  "BOTTLE",
  "CARD",
  "RULE",
  "BOTTLE-BOTTLE",
  "BOTTLE-CARD",
  "BOTTLE-RULE",
  "CARD-CARD",
  "RULE-CARD",
  "RULE-RULE",
];
const trickClip = (t) => "FLIP_TRICK_TYPE-" + t;
const resultClips = (n) => ["FLIP_RESULT_A_TYPE" + n + "_01", "RESULT_A_TYPE" + n + (n === "C" ? "" : "_02")];
const toast = [
  ["CHEERS_A_TYPEA", "CHEERS_A_TYPEA_Still", "FLIP_CHEERS_A_TYPEA"],
  ["CHEERS_A_TYPEB"],
  ["CHEERS_A_TYPEC_01", "CHEERS_A_TYPEC_02"],
];
const drinks = [
  ["DRINK_A_TYPEA_01", "DRINK_A_TYPEA_02"],
  ["DRINK_B_TYPEA_01", "DRINK_B_TYPEA_02"],
  ["DRINK_A_TYPEC_01", "DRINK_A_TYPEC_02"],
  ["DRINK_A_KEY"],
];
const stumble = ["FLIP_PUKE_A_01", "FLIP_PUKE_A_02", "PUKE_A_03", "PUKE_A_04", "PUKE_A_05"];
export const acts = [
  "BOW_A",
  "SHUFFLE_A_TYPEB",
  ...expressions,
  blink,
  eyes,
  b,
  b + "_02",
  ...stagger,
  ...juggle,
  c + "04",
  ...toast.flat(),
  ...drinks.flat(),
  ...stumble,
  "PUKE_A_06",
  "RULE_CUTIN",
  "FLIP_WIN_A_TYPEA",
  "WIN_A_TYPEB",
  ...["A", "B", "C"].flatMap((n) => ["SUGGEST_A_TYPE" + n, "YES_A_TYPE" + n, ...resultClips(n)]),
  ...tricks.map(trickClip),
];
export const effectRoles = [
  "BottleChange",
  "CheersReaction",
  "Drinking",
  "FocusGlass",
  "TrickCardServe",
  "GainCoins",
  "PutGlass",
  "TrickBottle",
  "TrickCard",
  "TrickRule",
  "TrickCombo1",
  "TrickCombo2",
  "SealRule",
  "TakeTrickCard",
  "SelectGlass",
];
export const musicIds = [
  "bgm010",
  "bgm020-1",
  "bgm020-2",
  "bgm020-4",
  "bgm030-1",
  "bgm030-2",
  "bgm030-4",
  "bgm040-1",
  "bgm040-2",
  "bgm040-4",
  "bgm050-1",
  "bgm050-2",
  "bgm050-4",
  "bgm060_1",
  "bgm060_2",
  "bgm060_4",
  "bgm070",
  "bgm080",
  "bgm090",
  "bgm100",
  "bgm110",
  "bgm120",
  "bgm130",
  "bgm140",
  "bgm150_2",
  "bgm160",
  "bgm170",
  "bgm180",
  "bgm190",
  "bgm200",
  "bgm210",
];
const code = {
  check: "BOTTLE",
  two: "RULE",
  calm: "CARD",
  bless: "BOTTLE",
  bell: "RULE",
  break: "BOTTLE",
  dope: "CARD",
  flip: "BOTTLE",
  kiss: "RULE",
  reset: "CARD",
};
export function trick(hand, forced) {
  const left = code[hand] || RULES[hand]?.kind,
    right = RULES[forced]?.kind;
  if (!left || !right) return left || right;
  return tricks.includes(left + "-" + right) ? left + "-" + right : right + "-" + left;
}
const roleName = /^[a-z0-9][a-z0-9-]{0,31}$/;
const voiceId = /^[A-Za-z0-9_-]{1,64}$/;
function audioList(data, slots, tag) {
  if (Array.isArray(data) && data.length === 0) return [];
  if (!Array.isArray(data) || data.length !== slots.length) throw Error("audio count");
  const seen = new Set();
  return data.map((item, i) => {
    if (!item || typeof item !== "object") throw Error("audio item");
    const { name, ms } = item;
    if (
      typeof name !== "string" ||
      !slots.includes(name) ||
      seen.has(name) ||
      !Number.isInteger(ms) ||
      ms < 25 ||
      ms > 300000
    )
      throw Error("audio entry");
    seen.add(name);
    return { id: "FS" + tag + pad(i, 4), name, ms };
  });
}
function lipMap(clips, roles) {
  if (roles == null) return null;
  if (!Array.isArray(roles)) throw Error("lip roles");
  const lips = new Map();
  for (const role of roles) {
    if (!acts.includes(role) || !clips[role]) throw Error("lip role");
    for (const { key } of clips[role].steps) lips.set(key, { base: "mouth-" + role + "-" });
  }
  return lips;
}
export function mouthPose(show, sample, mouth) {
  const pose = !sample.layer && mouth && show?.lips?.get(sample.frame);
  return pose ? { key: pose.base + mouth, y: 0 } : null;
}
export function parseShow(raw) {
  try {
    if (typeof raw !== "string" || raw.length > 4000000) return null;
    const d = JSON.parse(raw);
    if (d?.version !== 2 || !d.clips || Array.isArray(d.clips)) return null;
    const entries = Object.entries(d.clips);
    if (d.fallbackClip !== undefined && !acts.includes(d.fallbackClip)) return null;
    if (!entries.length || entries.length > acts.length) return null;
    const clips = Object.create(null);
    for (const [name, frames] of entries) {
      if (
        !acts.includes(name) ||
        clips[name] ||
        !Array.isArray(frames) ||
        frames.length < 1 ||
        frames.length > 240
      )
        return null;
      let ms = 0,
        prev = -1;
      const steps = frames.map(([no, end]) => {
        if (
          !Number.isInteger(no) ||
          no <= prev ||
          no > 239 ||
          !Number.isInteger(end) ||
          end <= ms ||
          end > 15000
        )
          throw Error("frame");
        prev = no;
        ms = end;
        return { until: end, key: "clip-" + name + "-" + pad(no, 3) };
      });
      clips[name] = { steps, ms };
    }
    const missing = new Set(acts.filter((name) => !clips[name]));
    if (missing.size && !clips[d.fallbackClip]) return null;
    for (const name of missing) clips[name] = clips[d.fallbackClip];
    if (!Array.isArray(d.voices)) return null;
    const groups = Object.create(null),
      voices = [],
      seen = new Set();
    for (const [i, item] of d.voices.entries()) {
      if (!item || typeof item !== "object") return null;
      const { name, ms, roles, phase = 999, speech = null } = item;
      if (
        typeof name !== "string" ||
        !voiceId.test(name) ||
        seen.has(name) ||
        !Number.isInteger(ms) ||
        ms < 25 ||
        ms > 300000 ||
        !Array.isArray(roles) ||
        !roles.length ||
        roles.length > 12 ||
        roles.some((role) => typeof role !== "string" || !roleName.test(role)) ||
        new Set(roles).size !== roles.length ||
        !Number.isInteger(phase) ||
        phase < -1 ||
        phase > 999
      )
        return null;
      if (
        speech != null &&
        (typeof speech !== "string" || !/^[012]+$/.test(speech) || Math.abs(speech.length * 80 - ms) > 80)
      )
        return null;
      seen.add(name);
      const voice = { id: "FSV" + pad(i, 4), name, ms, roles: roles.slice(), phase, speech };
      voices.push(voice);
      for (const role of roles) (groups[role] ??= []).push(voice);
    }
    const effects = audioList(d.effects, effectRoles, "X");
    const music = audioList(d.music, musicIds, "M");
    const lips = lipMap(clips, d.lipRoles);
    return {
      clips,
      groups,
      effects,
      music,
      voices,
      lips,
      missing,
      stand: d.stand === true,
      radio: d.radio !== false,
    };
  } catch {
    return null;
  }
}
export function frameAt(clip, ms) {
  const f = clip.steps;
  let lo = 0,
    hi = f.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f[mid].until <= ms) lo = mid + 1;
    else hi = mid;
  }
  return f[lo].key;
}
function sequence(clips, list, elapsed, limit = 0, loop = false) {
  const total = list.reduce((sum, n) => sum + clips[n].ms, 0);
  let t = Math.max(0, elapsed);
  if (loop) t %= limit || total;
  if (limit) t = (t * total) / limit;
  for (const key of list) {
    if (t < clips[key].ms) return frameAt(clips[key], t);
    t -= clips[key].ms;
  }
  const last = clips[list[list.length - 1]];
  return frameAt(last, last.ms);
}
function variety(random) {
  const bags = new Map();
  return (key, list) => {
    if (!list?.length) return;
    let bag = bags.get(key);
    if (!bag) bags.set(key, (bag = { last: null }));
    if (!bag.items?.length) bag.items = list.slice();
    let i = Math.floor(random() * bag.items.length);
    if (bag.items.length > 1 && bag.items[i] === bag.last) i = (i + 1) % bag.items.length;
    return (bag.last = bag.items.splice(i, 1)[0]);
  };
}
function dialogue(groups, draw) {
  return (role, drunk, priority = 1) => {
    const all = groups[role];
    if (!all?.length) return;
    if (role === "talk") return { clip: draw(role, all), priority };
    const phase = drunk >= 0.86 ? 40 : drunk >= 0.62 ? 30 : drunk >= 0.4 ? 20 : drunk >= 0.2 ? 10 : 0;
    const exact = all.filter((t) => t.phase === phase || t.phase === 999);
    const local = exact.length && exact.length < all.length;
    // Include the remaining takes in rotation even on consistently short tables.
    const bucket = local && draw("accent-" + role, [true, true, false]) ? "-" + phase : "";
    const clip = draw(role + bucket, bucket ? exact : all);
    return clip ? { clip, priority } : null;
  };
}
// Start the sip once the player has actually raised and drained the mug.
export const sipAt = 1530,
  reactionAt = 5080;
export function showDuration(s) {
  return (
    reactionAt +
    (s.outcome === "win"
      ? 4200
      : s.outcome
        ? 2400
        : s.bot >= current(s).limit * 0.62 || s.report?.delta?.[1] >= 6
          ? 1400
          : 840)
  );
}
// Filter presentation only. A fast pan must never delay pickup, targeting
// or the native E interaction. A deal has at most one glass cue.
export function cupAttention() {
  let candidate = -1,
    since = 0,
    lastSeen = 0,
    started = null,
    done = false;
  function reset() {
    candidate = -1;
    started = null;
    done = false;
  }
  return {
    reset,
    shift(ms) {
      since += ms;
      lastSeen += ms;
      if (started !== null) started += ms;
    },
    sample(index, now) {
      if (done) return false;
      if (index !== candidate) {
        candidate = index;
        since = now;
      }
      if (index >= 0) lastSeen = now;
      if (started === null) {
        if (index < 0 || now - since < 320) return false;
        started = now;
      }
      if (now - lastSeen >= 520 || now - started >= 1500) done = true;
      return !done;
    },
  };
}
const faceId = (n) => expressions[n - 1];
// Only a resolved drink can trigger the comic reactions. In particular,
// no face can give away the value of a cup before the reveal.
function afterSip(s, ratio) {
  const hit = s.report.delta[1];
  const forcedStrong = s.played && ["bell", "break", "bless", "kiss", "flip"].includes(s.lastCard);
  if (hit >= 6 && forcedStrong && ratio >= 0.85) return 10;
  if (hit >= 9) return 14;
  if (s.bot === current(s).limit - 1) return 15;
  if (hit >= 8) return 7;
  if (ratio >= 0.8 && hit <= 2) return 4;
  if (ratio >= 0.72 && hit <= 2) return 12;
  if (ratio >= 0.8 && hit === 3) return 11;
  if (ratio >= 0.62 && hit <= 2) return hit === 1 ? 13 : 2;
  if (ratio >= 0.67) return hit >= 6 ? "juggle" : "stagger";
  if (hit >= 6) return "surprise";
  return 0;
}
// Two seconds per cell. Repeated cells are one continuous expression.
// Use only frames with mouth patches here. Reserve silhouettes, shock and
// the shadowed eyes for one-shot actions, never a loop.
const idleFaces = [
  [1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 5, 1],
  [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 1, 5, 5, 1],
  [2, 2, 1, 1, 1, 5, 5, 1, 1, 1, 1, 2, 2, 2],
  [2, 2, 1, 1, 5, 5, 2, 2, 1, 1, 1, 2, 2, 2],
];
const asides = [
  [3, 6, 8, 9],
  [3, 8, 13],
  [3, 11, 12, 13],
  [4, 11, 12, 13],
];
export function performer(show, random = Math.random) {
  const { clips } = show,
    draw = variety(random),
    say = dialogue(show.groups, draw);
  let mode = "",
    entered = 0,
    action = "",
    pausedAt = null;
  const attention = cupAttention();
  let toastClip = "",
    drawStamp = "",
    chatAt = 0,
    selectionSpoken = false,
    selectedAt = null,
    overlay = null,
    skillUntil = 0,
    skill = "";
  let response = null,
    reaction = 0,
    expressiveAt = -Infinity,
    glanceAt = Infinity;
  // One draw on an event edge, never per tick or per phrase. Let unusual
  // expressions breathe even if the player uses several actions in a row.
  function accent(now, chance) {
    if (now < expressiveAt || random() >= chance) return false;
    expressiveAt = now + 21000;
    return true;
  }
  function reset() {
    mode = action = toastClip = drawStamp = "";
    skillUntil = 0;
    overlay = response = null;
    reaction = 0;
    expressiveAt = -Infinity;
    glanceAt = Infinity;
    pausedAt = null;
    attention.reset();
    selectedAt = null;
    selectionSpoken = false;
    chatAt = 0;
  }
  // The two hand-only takes intentionally duck below the counter.
  // Reserve the composited fall and juggle for bigger reactions.
  function glance(now, stage, quiet, standby) {
    if (mode !== "idle" || now < glanceAt || now < expressiveAt) return;
    // Never save a skipped flourish for the instant the reticle leaves a
    // glass, the voice stops, or an overlay disappears.
    glanceAt = now + 14000;
    if (!quiet) return;
    const roll = random();
    const typeC = [0, 0.025, 0.12, 0.26][stage];
    if (roll >= typeC + [0.075, 0.12, 0.16, 0.22][stage]) return;
    const event =
      roll < typeC
        ? draw(
            stage === 1 ? "hands" : "type-c",
            stage === 1 ? ["wave", "toss"] : ["stagger", "juggle", "wave", "toss"],
          )
        : draw(
            "aside-" + stage + standby,
            standby === faceId(1) || standby === faceId(3) ? asides[stage] : [standby, ...asides[stage]],
          );
    const ms =
      event === "wave"
        ? clips[juggle[0]].ms
        : event === "toss"
          ? clips[juggle[1]].ms
          : typeof event === "string"
            ? 1850
            : 1150;
    response = { face: event, start: now, until: now + ms };
    expressiveAt = now + 30000;
    chatAt = Math.max(chatAt, response.until + 850);
  }
  function face(n, t) {
    const clip = clips[faceId(n)];
    return frameAt(clip, t % clip.ms);
  }
  function idle(t, speaking, stage) {
    // Use complete two-second breathing cycles. The three calm portraits
    // all support lips, so conversation never has to pick a new face.
    const beat = t % 28000;
    const i = Math.floor(beat / 2000);
    const id = idleFaces[stage][i];
    if (id !== 1) return face(id, t);
    if (!speaking) {
      if (beat >= 6000 - clips[blink].ms && beat < 6000)
        return frameAt(clips[blink], beat - 6000 + clips[blink].ms);
      if (beat >= 17917 && beat < 18000) return frameAt(clips[eyes], 0);
    }
    return face(1, t);
  }
  return {
    reset,
    notify(id) {
      action = id;
    },
    sample(s, m, now, speaking = false) {
      if (m.menu) {
        if (pausedAt === null) pausedAt = now;
        return undefined;
      }
      if (pausedAt !== null) {
        const d = now - pausedAt;
        entered += d;
        skillUntil += d;
        chatAt += d;
        attention.shift(d);
        if (selectedAt !== null) selectedAt += d;
        expressiveAt += d;
        glanceAt += d;
        if (response) {
          response.start += d;
          response.until += d;
        }
        if (overlay) overlay.start += d;
        pausedAt = null;
      }
      if (m.paused || m.error || m.alert || (!m.booking && !open(s))) {
        reset();
        return null;
      }
      const event = action;
      action = "";
      const report = s.report,
        ms = s.phase === "reveal" ? Math.max(0, showDuration(s) - Math.max(0, m.due - now)) : 0;
      const receipt = m.booking && m.recap && s.phase === "result";
      const settling = s.phase === "draw" || s.phase === "discard" || receipt;
      const points =
        m.booking && !receipt ? 0 : s.bot - (s.phase === "reveal" && ms < reactionAt ? report.delta[1] : 0);
      const ratio = points / current(s).limit;
      const stage = ratio >= 0.85 ? 3 : ratio >= 0.62 ? 2 : ratio >= 0.34 ? 1 : 0;
      const tier = m.booking && !receipt ? 1 : animationLevel(s.level);
      const plan = variantLevel(tier, points, current(s).limit, s.turn);
      const strong = !!report && (report.strong ?? report.delta[1] >= 5);
      const finalSip = !!report && tier >= 4 && s.outcome === "win";
      let voice = null,
        fx = null;
      function speak(role, priority = 1) {
        const v = say(role, ratio, priority);
        if (v && (!voice || voice.priority <= priority)) voice = v;
      }
      function cut(name, span = 1300) {
        if (!show.missing?.has(name)) overlay = { name, start: now, span };
      }
      if (s.phase === "draw" && s.drawn.length) {
        const stamp = s.roundId + "/" + s.turn + "/" + s.draws;
        if (stamp !== drawStamp) fx = "TakeTrickCard";
        drawStamp = stamp;
      }
      if (event === "resume") speak("resume", 3);
      if (event === "mute" || event === "theme") speak("settings", 2);
      if (event === "back") speak("cancel", 2);
      if (["deposit", "cash", "cashAll"].includes(event)) speak("confirm", 2);
      if (event === "order") {
        skill = "order";
        skillUntil = now + 950;
        fx = "BottleChange";
        speak("pour", 2);
      }
      if (event === "force") {
        fx = "SealRule";
        speak("cancel", 2);
      }
      if (event === "use") {
        skill = "use";
        skillUntil = now + 900;
        const key = trick(s.lastCard, s.rules?.[0]);
        if (key) cut(trickClip(key), 1130);
        speak(s.lastCard, 3);
      }
      const index = m.focus.startsWith("cup:") ? Number(m.focus.slice(4)) : -1;
      const aimed = targetable(s, index);
      if (m.booking || s.phase === "pour" || s.phase === "reveal") {
        attention.reset();
        selectedAt = null;
        selectionSpoken = false;
      }
      if (event) {
        const portrait = ["deposit", "cash", "cashAll"].includes(event)
          ? 5
          : event === "back"
            ? 6
            : event === "order"
              ? 3
              : event === "force"
                ? 8
                : event === "use"
                  ? 9
                  : 0;
        const start = Math.max(now, skillUntil);
        response =
          portrait && accent(now, portrait === 5 ? 0.16 : 0.08)
            ? { face: portrait, start, until: start + 1200 }
            : null;
      }
      let next;
      if (settling) next = s.outcome || "reaction";
      else if (m.booking) next = "welcome";
      else if (s.phase === "pour") next = "pour";
      else if (
        s.phase === "held" ||
        s.phase === "second" ||
        (s.phase === "play" && s.final?.id === "two" && s.taken.length)
      )
        next = "cheers";
      else if (s.phase === "proposal") next = "offer";
      else if (s.phase === "accepted") next = "accept";
      else if (s.phase === "mix" && skillUntil <= now) next = "menu";
      else if (s.phase === "reveal")
        next = ms < sipAt ? "cheers" : ms < reactionAt ? "drink" : s.outcome || "reaction";
      else if (skillUntil > now) next = "card";
      else next = "idle";

      const edge = next !== mode || (next === "offer" && event === "force");
      if (edge) {
        // Start free choice with the level-specific pose exactly once per
        // deal. Returning from a card, moving or aiming cannot replay it.
        if (mode === "pour" && next === "idle" && plan.Idle !== faceId(1)) {
          response = {
            face: plan.Idle,
            start: now,
            until: now + Math.max(1500, clips[plan.Idle].ms),
          };
        }
        mode = next;
        entered = s.phase === "reveal" && ms >= reactionAt ? now - (ms - reactionAt) : now;
        if (!["card", "idle", "welcome"].includes(mode)) response = null;
        chatAt = now + 9500;
        glanceAt = now + 14000;
        if (mode === "welcome") speak(s.turn ? "again" : "welcome");
        if (mode === "menu" && event.startsWith("start:")) speak("start", 2);
        if (mode === "pour") {
          overlay = null;
          speak("pour", 2);
        }
        if (mode === "offer") {
          overlay = null;
          const [a, b] = s.proposal,
            tag = RULES[a].kind;
          fx = b
            ? draw("combo", ["TrickCombo1", "TrickCombo2"])
            : "Trick" + tag[0].toUpperCase() + tag.slice(1).toLowerCase();
          speak("rival-" + (b ? draw("pair-" + a + "-" + b, [a, b, "combo"]) : a), 3);
        }
        if (mode === "accept") {
          if (!show.missing?.has("RULE_CUTIN"))
            overlay = { name: "RULE_CUTIN", start: now + 680, span: 1050 };
          speak("confirm", 2);
        }
        if (mode === "cheers") {
          // A held glass may stay on screen indefinitely. Never restart a
          // toast or change takes when the outcome is computed on consume.
          toastClip = finalSip
            ? plan.FinalCheers
            : plan.Cheers === "CHEERS_A_TYPEA" && s.turn === 1
              ? "FLIP_CHEERS_A_TYPEA"
              : plan.Cheers;
          overlay = null;
          if (s.phase === "held") {
            fx = draw("pick", ["CheersReaction", "SelectGlass"]);
            speak(draw("clink", ["cheers", "cheers", "confirm"]), 3);
          }
        }
        if (mode === "drink") {
          const spiked = ["bless", "bell", "kiss", "flip"].includes(s.lastCard);
          speak(spiked ? "spiked" : strong ? "heavy" : "light", 3);
          fx = "Drinking";
        }
        if (["win", "draw", "loss", "reaction"].includes(mode)) {
          overlay = null;
          reaction = 0;
          if (mode === "reaction") {
            const face = afterSip(s, ratio);
            const chance =
              face === 10 || face === 14
                ? 0.35
                : typeof face === "string"
                  ? [0.09, 0.2, 0.32, 0.5][stage]
                  : [0.06, 0.1, 0.15, 0.26][stage];
            reaction = face && accent(now, chance) ? face : 0;
          }
          if (!settling) {
            if (mode === "draw") speak("draw", 4);
            if (mode === "win") speak("puke", 4);
            fx = mode === "win" ? "GainCoins" : "PutGlass";
          }
        }
      }

      // A bottle may prompt a sound after a deliberate dwell. It never
      // switches the portrait, restarts breathing or triggers Suggest.
      const selecting = mode === "idle" && attention.sample(aimed ? index : -1, now);
      if (selecting && selectedAt === null) {
        selectedAt = now;
        fx = "FocusGlass";
      }
      if (selecting && aimed && now - selectedAt >= 160 && !selectionSpoken) {
        if (!voice && !speaking) speak("select");
        selectionSpoken = true;
      }
      const dt = Math.max(0, now - entered);
      glance(now, stage, !m.focus && !speaking && !voice && !overlay, plan.Idle);
      if (
        !voice &&
        !speaking &&
        !m.muted &&
        !selecting &&
        (mode === "idle" || mode === "welcome") &&
        now >= chatAt
      ) {
        speak(mode === "idle" ? draw("pause", ["idle", "talk", "talk"]) : "talk", 0);
        chatAt = now + (voice?.clip.ms || 4000) + 12000;
      }

      let frame,
        layer = null;
      const play = (key, t, span = 0) =>
        span ? sequence(clips, [key], t, span) : frameAt(clips[key], Math.max(0, t));
      const finish = ["reaction", "loss", "win", "draw"].includes(mode);
      if (mode === "welcome" && dt < clips.BOW_A.ms) frame = play(plan.Bow, dt);
      else if (mode === "pour") frame = play(plan.Shuffle, dt);
      else if (mode === "offer") frame = play(plan.Suggest, dt);
      else if (mode === "accept") frame = play(plan["Suggest.Yes"], dt);
      else if (mode === "card") frame = skill === "order" ? play(plan.Shuffle, dt) : play(plan.Idle, dt);
      else if (mode === "cheers") {
        const span = clips[toastClip].ms;
        frame =
          toastClip === "CHEERS_A_TYPEA" && dt >= span
            ? play(plan["Cheers.1frame"], 0)
            : play(toastClip, dt, Math.min(sipAt - 100, span));
      } else if (mode === "drink") {
        const take = finalSip ? plan.FinalDrink : plan[strong ? "Drink.Strong" : "Drink.Weak"];
        const span = Math.min(clips[take].ms, reactionAt - sipAt - 460);
        frame = play(take, ms - sipAt, span);
      } else if (finish) {
        // Draw/discard/receipt share the same loop clock. Animating a
        // received card must not interrupt the portrait or replay its cue.
        const result = finalSip ? plan.FinalResult : plan[strong ? "Result.Strong" : "Result.Weak"];
        if (mode === "loss") {
          const intro = plan["Win.A"];
          frame =
            dt < clips[intro].ms
              ? play(intro, dt)
              : sequence(clips, [plan["Win.B"]], dt - clips[intro].ms, 0, true);
        } else if (mode === "win" || mode === "draw") {
          const take = s.bot >= current(s).limit + 10 ? plan["Overkill.Puke"] : plan.Puke;
          // The knockout is a single take. After it, keep the matching
          // result on the receipt until the next deal.
          const span = Math.min(clips[take].ms, showDuration(s) - reactionAt);
          frame = dt < span ? play(take, dt, span) : sequence(clips, [result], dt - span, 0, true);
        } else if (reaction) {
          frame = flourish(reaction, dt % 1650, 1650);
        } else frame = sequence(clips, [result], dt, 0, true);
      } else if (response && now >= response.start && now < response.until) {
        frame = flourish(response.face, now - response.start, response.until - response.start);
      } else {
        frame = idle(
          Math.max(0, dt - (mode === "welcome" ? clips.BOW_A.ms : 0)),
          !m.muted && (speaking || !!voice),
          stage,
        );
      }
      function flourish(which, t, span) {
        if (which === "wave" || which === "toss") return play(juggle[which === "wave" ? 0 : 1], t);
        if (which === "juggle") {
          layer = sequence(clips, juggle.slice(0, 2), t, span);
          return play(juggle[2], t, span);
        }
        if (which === "stagger") {
          layer = play(c + "04", t, span);
          return sequence(clips, stagger, t, span);
        }
        if (which === "surprise") return sequence(clips, [b, b + "_02"], t, span);
        if (typeof which === "string") return play(which, t, span);
        return face(which || 1, t);
      }
      if (overlay) {
        const t = now - overlay.start;
        if (t >= overlay.span) overlay = null;
        else if (t >= 0) layer = play(overlay.name, t, overlay.span);
      }
      return { cue: mode, frame, layer, voice, fx };
    },
  };
}
