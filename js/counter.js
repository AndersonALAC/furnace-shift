// Score pulses share the exact presentation clock with the two columns.
// The drink, score and voice channels must never stop one another.
import { custom } from "./guest.js";
import { duration } from "./session.js";
export function privateSet(raw) {
  try {
    if (!raw || raw.length > 12000) return null;
    const d = JSON.parse(raw);
    if (d?.version !== 1 || d.faces !== 49 || !Array.isArray(d.effects) || d.effects.length !== 38)
      return null;
    const out = new Map();
    for (const [i, [name, ms]] of d.effects.entries()) {
      if (
        !/^[A-Za-z0-9_.-]{1,50}$/.test(name) ||
        !Number.isInteger(ms) ||
        ms <= 0 ||
        ms > 30000 ||
        out.has(name)
      )
        return null;
      out.set(name, "FSX" + String(100 + i).padStart(4, "0"));
    }
    for (let i = 1; i <= 9; i++)
      for (const direction of ["up", "down"]) if (!out.has("score." + direction + "." + i)) return null;
    return out;
  } catch {
    return null;
  }
}
export function shownScore(s, m, now) {
  const target = [s.you, s.bot, s.cap];
  if (s.phase !== "reveal" || !s.report?.old || !m.due || m.paused) return target;
  const t = duration(s, m) - Math.max(0, m.due - now);
  const end = duration(s, m);
  const rival = Math.min(end - 790, 4740);
  const first = Math.min(2470, rival - 745);
  return target.map((v, i) => {
    const start = i === 0 ? first : rival;
    const old = s.report.old[i];
    const n = Math.min(9, Math.abs(v - old));
    if (!n || t < start) return old;
    const steps = Math.min(n, 1 + Math.floor((t - start) / 79));
    return old + Math.round(((v - old) * steps) / n);
  });
}
const specialFX = {
  check: "trick.check",
  calm: "trick.calm",
  two: "trick.two",
  flip: "coin.flip",
  kiss: "trick.kiss",
  reset: "trick.reset",
  bless: "trick.bless",
  dope: "trick.dope",
  break: "trick.break",
};
export function counter(r, api, clips) {
  const { find, prop, valid, call, asset, log } = api;
  let volume = 1,
    optionsAt = 0,
    prior = null;
  const missing = new Set();
  function play(key, now, gain = 0.25, fallback = 0, pitch = 1) {
    const m = r.meta;
    if (m.muted || m.menu || m.paused || m.error) return;
    try {
      if (now >= optionsAt) {
        optionsAt = now + 600;
        const settings = call(find("/Script/FSD.Default__FSDGameUserSettings"), "GetFSDGameUserSettings");
        const v = prop(settings, "volumeSFX");
        volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 1;
      }
      if (!volume) return;
      const id = m.theme === custom && clips?.get(key);
      let wave = null;
      if (id && !missing.has(id)) {
        try {
          wave = asset("/Game/FurnaceSound/" + id, "SoundWave");
        } catch {
          missing.add(id);
          log("缺少本机音效 " + key);
        }
      }
      if (!valid(wave) && fallback) {
        wave = asset(
          "/Game/Audio/SFX/MenusButtonsEtc/MenuesButtons/CleanUISingleG_" + (fallback > 0 ? 1 : 2),
          "SoundWave",
        );
        pitch *= fallback > 0 ? 1.1 : 0.84;
      }
      if (valid(wave)) call(r.lib, "PlaySound2D", r.pc, wave, volume * gain, pitch, 0, null, null, false);
    } catch (e) {
      if (!missing.has("audio")) log("计数音效不可用 " + e);
      missing.add("audio");
    }
  }
  return {
    notify(id, s, now) {
      if (id === "use") {
        const k = s.lastCard === "bell" ? (s.both ? "trick.bell" : "trick.bellFail") : specialFX[s.lastCard];
        if (k) play(k, now, 0.31);
      }
      if (id === "lock") play("challenge.bonus", now, 0.27);
      if (id === "stop" || id === "land") play("coin.settle", now, 0.34);
      if (id === "force" || id.startsWith("skip:")) play("coins.lose", now, 0.24);
      if (id.startsWith("discard:")) play("card.lost", now, 0.3);
      if (id.startsWith("start:")) play("round.start", now, 0.3);
      if (["book", "back", "resume", "theme"].includes(id) || id.startsWith("start:")) prior = null;
    },
    update(s, now) {
      const m = r.meta;
      if (m.menu) return;
      const score = shownScore(s, m, now);
      const before = m.shownScore;
      if (!before || score.some((v, i) => before[i] !== v)) {
        m.shownScore = score;
        if (before) {
          // One effect per changed column, even if a slow frame skipped
          // several steps or both parties drank the same strength.
          if (
            !m.booking &&
            !m.paused &&
            prior?.round === s.roundId &&
            prior.turn === s.turn &&
            prior.draws === s.draws
          ) {
            for (let i = 0; i < 2; i++) {
              const delta = score[i] - before[i];
              if (!delta) continue;
              const amt = s.phase === "reveal" ? score[i] - s.report.old[i] : delta;
              // Large increases occupy the same nine visual beats. Use
              // the beat, not the raw value, so +99 doesn't repeat note 9.
              const size = s.phase === "reveal" ? Math.abs(s.report.delta[i]) : Math.abs(delta);
              const n = Math.max(1, Math.min(9, Math.round((Math.abs(amt) * 9) / Math.max(9, size))));
              play(
                "score." + (delta > 0 ? "up." : "down.") + n,
                now,
                delta > 0 ? 0.34 : 0.12,
                Math.sign(delta),
                i === 0 ? 1.02 : 0.96,
              );
            }
          }
        }
        r.dirty = true;
      }
      if (m.paused || m.booking || m.error) prior = null;
      else if (!prior || prior.round !== s.roundId || prior.turn !== s.turn || prior.draws !== s.draws)
        prior = { round: s.roundId, turn: s.turn, draws: s.draws };
    },
    reset() {
      prior = null;
      r.meta.shownScore = null;
    },
  };
}
