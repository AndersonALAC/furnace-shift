import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../js/game.js";
import { direction } from "../js/variants.js";
import { table } from "./table-fixture.mjs";
import { TIERS, ACTIVE_CARDS, RULES } from "../js/balance.js";
import { custom, house, resident, revealDuration } from "../js/guest.js";
import { panel } from "../js/session.js";
import {
  parseShow,
  acts,
  performer,
  trick,
  frameAt,
  showDuration,
  sipAt,
  reactionAt,
  mouthPose,
  effectRoles,
  musicIds,
} from "../js/show.js";
import { articulation } from "../tools/theme/Show.mjs";
import { clips as packClips, effects as packEffects, music as packMusic } from "../tools/theme/ShowSlots.mjs";
import { manifest, show } from "./show-fixture.mjs";

test("the authoring slot lists match the runtime show roles", () => {
  assert.deepEqual(acts, packClips);
  assert.deepEqual(effectRoles, packEffects);
  assert.deepEqual(musicIds, packMusic);
});

const play = () => ({
  ...table({ level: 8, turn: 3, hand: ["kiss"], rules: ["tax"], offer: ["ice", "giant", "worm"] }),
  lastCard: "check",
});
const stage = [0, 5, 12, 19, 26, 33];
function scaled(level, bot, turn) {
  const i = stage[level];
  return { level: i, turn, bot: Math.round((bot * TIERS[i - 1].limit) / (22 + level)) };
}
const meta = () => ({ ...panel(), theme: custom, fullShow: true });
const rnd = () => 0;

test("71 semantic clips map to distinct names; timestamps and audio entries are bounded", () => {
  const data = manifest(),
    bank = show();
  assert.equal(acts.length, 71);
  assert.deepEqual(Object.keys(bank.clips).sort(), [...new Set(acts)].sort());
  assert.equal(bank.voices.length, data.voices.length);
  assert.equal(new Set(bank.voices).size, bank.voices.length);
  assert.equal(bank.lips.size, 30);
  const a = bank.clips.BOW_A;
  assert.equal(frameAt(a, 99), a.steps[0].key);
  assert.equal(frameAt(a, 100), a.steps[1].key);
  assert.equal(frameAt(a, 99999), a.steps[2].key);
  for (const change of [
    (d) => delete d.clips.BOW_A,
    (d) => (d.clips.BOW_A = []),
    (d) => (d.clips.BOW_A[1][1] = 0),
    (d) => (d.clips["../BOW_A"] = [[0, 100]]),
    (d) => (d.voices[1].name = d.voices[0].name),
    (d) => (d.voices[0].name = "../bad"),
    (d) => (d.voices[0].roles = []),
    (d) => (d.voices[0].roles = ["welcome", "welcome"]),
    (d) => (d.voices[0].roles = ["Bad"]),
    (d) => (d.effects.pop()),
    (d) => (d.music[0].name = "../bgm100"),
    (d) => (d.effects[0].ms = null),
    (d) => (d.voices[0].speech = "0124"),
    (d) => (d.voices[0].ms = 1),
  ]) {
    const invalid = structuredClone(data);
    change(invalid);
    assert.equal(parseShow(JSON.stringify(invalid)), null);
  }
  const noSpeech = structuredClone(data);
  delete noSpeech.voices[0].speech;
  assert.ok(parseShow(JSON.stringify(noSpeech)));
  delete data.lipRoles;
  assert.equal(parseShow(JSON.stringify(data)).lips, null);
  assert.equal(parseShow("bad"), null);
});

test("voices are grouped by explicit roles and can serve more than one role", () => {
  const data = manifest();
  const line = data.voices.find((v) => v.roles.includes("talk"));
  line.roles = ["talk", "cancel"];
  const bank = parseShow(JSON.stringify(data));
  const shared = bank.voices.find((x) => x.name === line.name);
  assert.ok(bank.groups.talk.includes(shared));
  assert.ok(bank.groups.cancel.includes(shared));
  assert.equal(bank.groups.story, undefined);
  assert.ok(bank.groups.talk.length >= 3);
  assert.ok(bank.groups.welcome.length > 0);
});
test("booking uses standalone banter without a repeated cup hover", () => {
  const f = performer(show(), rnd),
    s = play(),
    m = meta();
  m.booking = true;
  assert.equal(f.sample(s, m, 100).voice.clip.name, "again-0");
  assert.equal(f.sample(s, m, 9800).voice.clip.name, "talk-0");
  assert.equal(f.sample(s, m, 10960).voice, null);
  m.booking = false;
  m.focus = "cup:1";
  assert.equal(f.sample(s, m, 11000).voice, null);
  assert.equal(f.sample(s, m, 11320).cue, "idle");
  assert.match(f.sample(s, m, 11510).voice.clip.name, /^select-/);
  assert.equal(f.sample(s, m, 17000).voice, null);
  f.notify("use");
  const x = f.sample(s, m, 17100);
  assert.equal(x.cue, "card");
  assert.ok(x.layer);
  assert.equal(x.voice.priority, 3);
  assert.equal(f.sample(s, { ...m, menu: true }, 17200), undefined);
  assert.equal(f.sample(s, m, 21700).cue, "card");
  assert.equal(f.sample(s, m, 24900).layer, null);
  assert.equal(f.sample(s, { ...m, paused: true }, 28000), null);
  assert.equal(f.sample(s, { ...m, alert: "busy" }, 28500), null);
});
test("all 71 clips are accounted for and gameplay never samples the unused key-drink clip", () => {
  const data = show(),
    f = performer(data, rnd);
  const names = new Map(Object.entries(data.clips).flatMap(([id, c]) => c.steps.map((t) => [t.key, id])));
  const done = new Set();
  function sample(s, m, t, id) {
    const before = JSON.stringify(s);
    if (id) f.notify(id);
    const frame = f.sample(s, m, t);
    assert.equal(JSON.stringify(s), before);
    if (frame) {
      assert.ok(names.has(frame.frame));
      done.add(names.get(frame.frame));
      if (frame.layer) {
        assert.ok(names.has(frame.layer));
        done.add(names.get(frame.layer));
      }
    }
    return frame;
  }
  const s = play(),
    m = meta();
  sample(s, { ...m, booking: true }, 0);
  sample(s, { ...m, booking: true }, 1450);
  f.reset();
  sample({ ...s, phase: "pour" }, m, 20);
  for (const hand of ACTIVE_CARDS) {
    for (const forced of [null, ...Object.keys(RULES)]) {
      f.reset();
      assert.ok(acts.includes("FLIP_TRICK_TYPE-" + trick(hand, forced)));
      sample({ ...s, lastCard: hand, rules: forced ? [forced] : [] }, m, 30, "use");
    }
  }
  sample(s, m, 40, "force");
  for (const bot of [0, 14, 21]) {
    f.reset();
    const state = { ...s, bot };
    for (let t = 0; t < 2400 * 27; t += 40) sample(state, m, t);
    f.reset();
    sample(state, { ...m, focus: "cup:1" }, 66000);
    sample(state, { ...m, focus: "cup:1" }, 66340);
    sample(state, m, 68000, "use");
    for (const outcome of ["", "win", "draw", "loss"]) {
      f.reset();
      const start = 70000;
      const held = { ...state, phase: "held" };
      for (let t = 0; t < 2500; t += 50) sample(held, m, start + t);
      const result = { ...state, bot: bot + 5, phase: "reveal", outcome, report: { delta: [3, 5] } };
      const duration = revealDuration(result, m),
        reveal = { ...m, due: start + 3000 + duration };
      assert.equal(duration, showDuration(result));
      assert.equal(revealDuration(result, { ...m, theme: resident }), 4200);
      assert.equal(
        revealDuration(result, { ...m, theme: house }),
        revealDuration(result, { ...m, fullShow: false }),
      );
      for (let t = 0; t < duration; t += 30) {
        const x = sample(result, reveal, start + 3000 + t);
        assert.equal(x.cue, t < sipAt ? "cheers" : t < reactionAt ? "drink" : outcome || "reaction");
      }
    }
  }
  for (const id of ["quote:100", "back", "order", "force", "use"]) {
    f.reset();
    const choice = { ...m, booking: id === "back" || id.startsWith("quote:") };
    sample(s, choice, 0, id);
    sample(s, choice, 1190);
  }
  for (const [bot, hit, expected] of [
    [21, 6, 10],
    [14, 9, 14],
    [15, 8, 7],
    [23, 3, 15],
    [20, 2, 4],
    [20, 3, 11],
    [18, 1, 12],
    [16, 1, 13],
    [16, 2, 2],
    [20, 6],
    [18, 5],
    [9, 7],
  ]) {
    f.reset();
    const state = {
      ...s,
      phase: "reveal",
      lastCard: expected === 10 ? "bless" : "reset",
      played: true,
      bot,
      report: { delta: [1, hit] },
    };
    for (let t = reactionAt; t < showDuration(state); t += 25) {
      const x = sample(state, { ...m, due: showDuration(state) }, t);
      if (expected && t - reactionAt >= 700)
        assert.equal(names.get(x.frame), "STANDBY_A_TYPEA_" + String(expected).padStart(2, "0"));
    }
  }
  for (const [level, bot, turn] of [
    [1, 0, 1],
    [2, 5, 2],
    [2, 20, 3],
    [3, 13, 3],
    [3, 21, 5],
    [4, 10, 5],
    [5, 11, 10],
    [5, 23, 7],
  ]) {
    const state = { ...s, ...scaled(level, bot, turn) };
    const cap = TIERS[state.level - 1].limit;
    f.reset();
    sample({ ...state, phase: "proposal", proposal: ["water"] }, m, 0);
    sample({ ...state, phase: "accepted" }, m, 980);
    sample({ ...state, phase: "accepted" }, m, 1900);
    sample({ ...state, phase: "pour" }, m, 2420);
    sample({ ...state, phase: "held" }, m, 3100);
    sample({ ...state, phase: "held" }, m, 4180);
    for (const hit of [1, 6]) {
      for (const [outcome, total] of [
        ["", state.bot + hit],
        ["win", cap],
        ["win", cap + 10],
      ]) {
        f.reset();
        const v = { ...state, phase: "reveal", bot: total, outcome, report: { delta: [2, hit] } };
        const due = showDuration(v);
        for (const t of [10, 2800, 5100, 6050, 7100]) if (t < due) sample(v, { ...m, due }, t);
      }
    }
  }
  assert.deepEqual(
    acts.filter((name) => !done.has(name)),
    [direction(1, 0)["Event.DrinkKey"]],
  );
});
test("voice envelopes open only the matching mouth and keep comic overlays intact", () => {
  const b = Buffer.alloc(44 + 3840 * 6);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(b.length - 44, 40);
  for (let i = 0; i < 3840; i++) {
    b.writeInt16LE(2000, 44 + 2 * (3840 + i));
    b.writeInt16LE(-9000, 44 + 2 * (7680 + i));
  }
  assert.equal(articulation(b), "012");
  assert.throws(() => articulation(b.subarray(0, 80)));
  const bank = show(),
    clip = bank.clips.STANDBY_A_TYPEA_01;
  const x = { frame: frameAt(clip, 100) };
  assert.deepEqual(mouthPose(bank, x, 2), { key: "mouth-STANDBY_A_TYPEA_01-2", y: 0 });
  assert.equal(mouthPose(bank, x, 0), null);
  assert.equal(mouthPose(bank, { ...x, layer: "cut" }, 1), null);
  assert.equal(mouthPose(bank, { frame: frameAt(bank.clips.BOW_A, 0) }, 1), null);
});
test("panning across cups is silent, dwelling prompts only once, pickup and controls have no debounce", () => {
  const f = performer(show(), rnd),
    s = play(),
    m = meta();
  const at = (now, focus) => f.sample(s, { ...m, focus }, now);
  for (let t = 0; t < 4100; t += 40) {
    let x = at(t, "cup:" + (Math.floor(t / 160) % 3));
    assert.equal(x.cue, "idle");
    assert.equal(x.voice, null);
    assert.equal(x.fx, null);
  }
  at(4140, "");
  at(4200, "cup:1");
  assert.equal(at(4519, "cup:1").cue, "idle");
  assert.equal(at(4520, "cup:1").fx, "FocusGlass");
  const held = at(4610, "");
  assert.equal(held.cue, "idle");
  assert.match(at(4690, "cup:2").voice.clip.name, /^select-/);
  const swap = at(4970, "cup:0");
  assert.equal(swap.cue, "idle");
  assert.equal(swap.frame, frameAt(show().clips.STANDBY_A_TYPEA_01, 4970 % 720));
  assert.equal(swap.fx, null);
  assert.equal(swap.voice, null);
  assert.equal(at(5500, "").cue, "idle");
  assert.equal(at(5660, "cup:2").cue, "idle");
  assert.equal(at(6400, "cup:2").cue, "idle");
  f.reset();
  at(7100, "cup:2");
  assert.equal(f.sample({ ...s, phase: "held" }, m, 7110).cue, "cheers");
});
test("routine looks, blinks and conversation never draw event faces, even at the tipsy tier", () => {
  const bank = show();
  const names = new Map(Object.entries(bank.clips).flatMap(([id, c]) => c.steps.map((t) => [t.key, id])));
  for (const bot of [0, 10, 16, 22]) {
    const f = performer(bank, () => 0.917),
      s = { ...play(), bot },
      m = meta();
    const seen = new Set();
    for (let t = 0; t < 120000; t += 73) {
      const x = f.sample(s, m, t, t % 10000 < 3200);
      assert.match(names.get(x.frame), /^STANDBY_A_TYPEA_(01|02|05|MABATAKI|CLOSE)$/);
      seen.add(names.get(x.frame));
      assert.equal(x.layer, null);
    }
    for (const n of ["01", "02", "05"]) assert.ok(seen.has("STANDBY_A_TYPEA_" + n));
  }
});
test("blushing, side-eye and big reactions roll at most once per event and respect cooldown", () => {
  const bank = show(),
    m = meta(),
    s = play();
  const marks = (x, n) =>
    bank.clips["STANDBY_A_TYPEA_" + String(n).padStart(2, "0")].steps.some((t) => t.key === x.frame);
  for (const [roll, expect] of [
    [0.079, 9],
    [0.081, 1],
  ]) {
    const f = performer(bank, () => roll);
    f.notify("use");
    f.sample(s, m, 0);
    for (let t = 1000; t < 2100; t += 37) assert.ok(marks(f.sample(s, m, t), expect));
    f.notify("force");
    f.sample(s, m, 2500);
    assert.ok(marks(f.sample(s, m, 3500), 1));
  }
  for (const [number, bot, hit] of [
    [13, 16, 1],
    [8, 17, 4],
    [10, 21, 6],
    [14, 13, 9],
  ]) {
    const f = performer(bank, () => 0.7),
      state = { ...s, phase: "reveal", bot, played: true, lastCard: "bless", report: { delta: [1, hit] } };
    const x = f.sample(state, { ...m, due: showDuration(state) }, reactionAt + 14);
    assert.ok(!marks(x, number), "ordinary face expected instead of " + number);
  }
});
test("an occasional Type C vignette stays whole, yields instantly to pickup and never retriggers on a tick", () => {
  const bank = show(),
    m = { ...meta(), muted: true },
    s = { ...play(), bot: 18 };
  const f = performer(bank, () => 0);
  const names = new Map(Object.entries(bank.clips).flatMap(([id, c]) => c.steps.map((t) => [t.key, id])));
  f.sample(s, m, 0);
  assert.equal(f.sample(s, m, 13995).layer, null);
  assert.equal(f.sample(s, m, 13997, true).layer, null);
  const start = f.sample(s, m, 14560);
  assert.equal(names.get(start.layer), "STANDBY_A_TYPEC_04");
  assert.equal(names.get(start.frame), "STANDBY_A_TYPEC_01");
  for (let t = 16500; t < 44500; t += 39) assert.equal(f.sample(s, m, t).layer, null);
  const second = f.sample(s, m, 44600);
  assert.equal(names.get(second.frame), "STANDBY_A_TYPEC_07");
  assert.equal(names.get(second.layer), "STANDBY_A_TYPEC_05");
  const held = f.sample({ ...s, phase: "held" }, m, 44700);
  assert.equal(held.cue, "cheers");
  assert.equal(held.layer, null);
});
test("frequencies over a long neutral wait stay dominated by neutral looks, never by comedy reactions", () => {
  let seed = 81;
  const next = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const bank = show(),
    m = { ...meta(), muted: true },
    s = { ...play(), bot: 10 },
    f = performer(bank, next);
  const names = new Map(Object.entries(bank.clips).flatMap(([id, c]) => c.steps.map((t) => [t.key, id])));
  const counts = { usual: 0, c: 0, uncommon: 0 };
  for (let i = 0; i < 36000; i++) {
    const id = names.get(f.sample(s, m, 100 * i).frame);
    assert.doesNotMatch(id, /TYPEA_(04|07|10|14|15)$/);
    counts[/TYPEA_(01|02|05|MABATAKI|CLOSE)$/.test(id) ? "usual" : /TYPEC/.test(id) ? "c" : "uncommon"]++;
  }
  assert.ok(counts.usual / 36000 > 0.97);
  assert.ok(counts.c > 0 && counts.c / 36000 < 0.01);
  assert.ok(counts.uncommon > 0 && counts.uncommon / 36000 < 0.02);
});
test("the performer's own meter raises the Type C chance while a sober host keeps both feet on the floor", () => {
  const bank = show(),
    m = { ...meta(), muted: true };
  for (const [bot, chance] of [
    [0, 0],
    [9, 0.025],
    [15, 0.12],
    [21, 0.26],
  ]) {
    for (const roll of [0, 0.024, 0.025, 0.119, 0.12, 0.259, 0.26, 0.9]) {
      const f = performer(bank, () => roll),
        s = { ...play(), bot, you: 16 };
      f.sample(s, m, 0);
      const x = f.sample(s, m, 14500);
      assert.equal(
        x.layer !== null ||
          /^STANDBY_A_TYPEC_/.test(
            Object.entries(bank.clips).find(([, clip]) => clip.steps.some((v) => v.key === x.frame))?.[0],
          ),
        roll < chance,
      );
    }
  }
});
test("the hand and glass can each play as their own tipsy standby clip, with no extra sprite", () => {
  const bank = show(),
    f = performer(bank, () => 0),
    s = { ...play(), bot: 10 },
    m = { ...meta(), muted: true };
  f.sample(s, m, 0);
  for (const [t, id] of [
    [15000, "05"],
    [45500, "06"],
  ]) {
    const x = f.sample(s, m, t);
    assert.equal(x.layer, null);
    assert.equal(x.frame, bank.clips["STANDBY_A_TYPEC_" + id].steps[0].key);
    assert.equal(x.cue, "idle");
  }
});
test("deal-specific idle, offer and acknowledgement come from the sheet, not the player's aim", () => {
  const bank = show(),
    m = { ...meta(), muted: true };
  const ids = new Map(Object.entries(bank.clips).flatMap(([id, clip]) => clip.steps.map((t) => [t.key, id])));
  for (const [level, bot, turn, expected] of [
    [1, 0, 1, "TYPEA_01"],
    [1, 13, 2, "TYPEA_03"],
    [2, 19, 4, "TYPEB_02"],
    [3, 13, 3, "TYPEB_02"],
    [3, 22, 5, "TYPEB"],
    [4, 0, 1, "TYPEC_03"],
    [4, 16, 4, "TYPEC_01"],
    [5, 8, 10, "TYPEC_03"],
    [5, 8, 11, "TYPEA_03"],
    [5, 24, 20, "TYPEC_01"],
  ]) {
    const s = { ...play(), ...scaled(level, bot, turn) };
    const g = performer(bank, () => 0.99),
      h = performer(bank, () => 0.99);
    const plan = direction(
      level,
      Math.round((s.bot * [0, 18, 36, 54, 72, 72][level]) / TIERS[s.level - 1].limit),
      turn % 10 === 0,
    );
    for (const x of [g, h]) {
      const deal = { ...s, phase: "proposal", proposal: ["double"] };
      assert.equal(ids.get(x.sample(deal, m, 0).frame), plan.Suggest);
      assert.equal(ids.get(x.sample({ ...s, phase: "accepted" }, m, 1030).frame), plan["Suggest.Yes"]);
      x.sample({ ...s, phase: "pour" }, m, 2090);
      assert.equal(ids.get(x.sample(s, m, 3200).frame), "STANDBY_A_" + expected);
    }
    for (let t = 3220; t < 16000; t += 40) {
      const a = g.sample(s, { ...m, focus: "cup:" + (Math.floor(t / 120) % 3) }, t);
      const b = h.sample(s, m, t);
      assert.equal(a.cue, "idle");
      assert.equal(a.frame, b.frame);
      assert.equal(a.layer, b.layer);
    }
    g.notify("use");
    g.sample(s, m, 17000);
    const after = g.sample(s, m, 18000);
    assert.match(ids.get(after.frame), /TYPEA_(01|02|05)$/);
  }
});
test("leaving a glass or finishing a line never cashes in a deferred reaction", () => {
  const bank = show(),
    s = { ...play(), bot: 21 },
    m = { ...meta(), muted: true };
  for (const blocked of ["cup:2", "card:1", "speech"]) {
    const f = performer(bank, () => 0);
    f.sample(s, m, 0);
    const busied = blocked === "speech" ? m : { ...m, focus: blocked };
    f.sample(s, busied, 14000, blocked === "speech");
    for (let t = 14016; t < 27999; t += 41) assert.equal(f.sample(s, m, t).layer, null);
    assert.ok(f.sample(s, m, 28000).layer);
  }
});

test("a raised glass holds for the player, the sip holds until scoring and the same result loops through drawing and discarding", () => {
  const bank = show(),
    f = performer(bank, () => 0.99),
    s = play(),
    m = meta();
  const sample = (t) => f.sample(s, m, t);
  s.phase = "held";
  assert.equal(sample(0).cue, "cheers");
  const raised = sample(1700).frame;
  m.focus = "cup:2";
  assert.equal(sample(14500).frame, raised);
  s.phase = "reveal";
  s.bot = 11;
  s.report = { delta: [1, 5], strong: true };
  const now = 15000;
  m.due = now + showDuration(s);
  assert.equal(sample(now).frame, raised);
  assert.equal(sample(now + sipAt - 1).frame, raised);
  const sip = sample(now + sipAt);
  assert.equal(sip.cue, "drink");
  assert.equal(sip.fx, "Drinking");
  const last = sample(now + reactionAt - 582);
  assert.notEqual(last.frame, sip.frame);
  assert.equal(sample(now + reactionAt - 1).frame, last.frame);
  const t = now + reactionAt,
    first = sample(t);
  assert.equal(first.cue, "reaction");
  const second = sample(t + 160);
  assert.notEqual(first.frame, second.frame);
  assert.equal(sample(t + 720).frame, first.frame);
  s.phase = "draw";
  s.drawn = ["check"];
  const arrived = sample(t + 880);
  assert.equal(arrived.frame, second.frame);
  assert.equal(arrived.fx, "TakeTrickCard");
  assert.equal(sample(t + 910).fx, null);
  s.phase = "discard";
  assert.equal(sample(t + 720 * 6 + 160).frame, second.frame);
  assert.equal(sample(t + 720 * 7).frame, first.frame);
  s.phase = "mix";
  s.turn++;
  assert.equal(sample(t + 720 * 8).cue, "menu");
});
test("a result receipt does not restart the victory or switch back to a greeting", () => {
  for (const outcome of ["win", "loss"]) {
    const f = performer(show(), () => 0.94),
      m = meta(),
      s = play();
    Object.assign(s, { phase: "reveal", outcome, bot: 12, report: { delta: [1, 5], strong: true } });
    m.due = showDuration(s);
    assert.equal(f.sample(s, m, reactionAt).cue, outcome);
    const first = f.sample(s, m, reactionAt + 720);
    s.phase = "result";
    m.recap = m.booking = true;
    const result = f.sample(s, m, reactionAt + 720 * 6);
    assert.equal(result.cue, outcome);
    assert.equal(result.frame, first.frame);
    assert.equal(result.fx, null);
    assert.equal(result.voice, null);
    assert.notEqual(f.sample(s, m, reactionAt + 720 * 6 + 200).frame, result.frame);
  }
});

test("two-hand does not drop the toast or repeat its voice between the first and second picked glasses", () => {
  const f = performer(show(), () => 0.94),
    m = meta(),
    s = play();
  s.phase = "held";
  s.final = { id: "two", rank: 1 };
  assert.equal(f.sample(s, m, 0).cue, "cheers");
  const raised = f.sample(s, m, 2800).frame;
  s.taken = [0];
  for (const [phase, t] of [
    ["second", 3500],
    ["play", 6800],
    ["held", 14000],
  ]) {
    s.phase = phase;
    m.focus = "cup:1";
    const h = f.sample(s, m, t);
    assert.equal(h.cue, "cheers");
    assert.equal(h.voice, null);
    assert.equal(h.frame, raised);
  }
});
