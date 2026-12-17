import test from "node:test";
import assert from "node:assert/strict";
import { barAudio, musicLists, musicTier, tierFor, blendLevels } from "../js/sound.js";
import { show } from "./show-fixture.mjs";

function rig(
  t,
  {
    busy = false,
    paused = false,
    streamer = false,
    missing = "",
    noBox = false,
    random = () => 0,
    fastMs,
    noMusic = false,
  } = {},
) {
  const media = show(),
    events = [],
    pool = new Map(),
    logs = [];
  function object(name, x = {}) {
    return {
      GetName() {
        return name;
      },
      ...x,
    };
  }
  function emitter(name, wave = null, state = 1) {
    return object(name, {
      Sound: wave,
      state,
      floats: {},
      waves: {},
      VolumeMultiplier: 0.83,
      SoundClassOverride: object("Music_JukeBox"),
    });
  }
  const prior = object("Original"),
    root = emitter("JukeBox_Random_Cue", prior, busy ? (paused ? 2 : 0) : 1);
  const bed = emitter("Ambient", object("Ambience_Music_Cue"), 0);
  const ambient = object("AMB_Music", { AudioComponent: bed });
  const screen = object("Panel");
  const box = object("Box", {
    MusicIndex: busy ? 2 : -1,
    JukeBox_Random_Cue: root,
    Widget_Display: object("Widget"),
  });
  const options = object("Settings", {
    volumeCharacterVoice: 100,
    volumeSFX: 100,
    bJukeboxStreamerMode: streamer,
  });
  const guest = object("Guest"),
    spawned = [];
  let now = 0;
  function call(o, method, ...args) {
    events.push({ o, method, args, now });
    const [a, b] = args;
    switch (method) {
      case "GetAudioTimeSeconds":
        return now / 1000;
      case "GetFSDGameUserSettings":
        return options;
      case "GetActorOfClass":
        return options.noBox ? null : box;
      case "GetPlayState":
        return o.state;
      case "IsPlaying":
        return o.state !== 1;
      case "SetPaused":
        o.state = a ? 2 : 0;
        return;
      case "SetVolumeMultiplier":
        o.VolumeMultiplier = a;
        return;
      case "Stop":
        o.state = 1;
        return;
      case "K2_DestroyComponent":
        o.dead = true;
        return;
      case "GetUserWidgetObject":
        return screen;
      case "SetIsPlaying":
        screen.active = a;
        return;
      case "ToggleSpeakerRocking":
        o.rocking = a;
        return;
      case "SetSound":
        o.Sound = a;
        return;
      case "SetFloatParameter":
        o.floats[a] = b;
        return;
      case "SetWaveParameter":
        o.waves[a] = b;
        return;
      case "FadeIn":
        o.state = 0;
        o.offset = args[2];
        return;
      case "SpawnSoundAttached": {
        const e = emitter("Source" + spawned.length, a, 0);
        e.parent = b;
        e.VolumeMultiplier = args[7];
        e.attenuation = args[10];
        spawned.push(e);
        return e;
      }
      default:
        throw Error("unexpected method " + method);
    }
  }
  if (fastMs) media.music.find((t) => t.name === "bgm100").ms = fastMs;
  if (noMusic) media.music = [];
  const api = {
    random,
    find: (name) => object(name),
    valid: (o) => !!o && !o.dead,
    prop: (o, k) => o?.[k] ?? null,
    log: (x) => logs.push(x),
    call,
    asset: (key) => {
      const unavailable = typeof missing === "function" ? missing() : missing;
      if (unavailable && key.includes(unavailable)) throw Error("missing " + key);
      if (!pool.has(key)) pool.set(key, object(key.split("/").pop()));
      return pool.get(key);
    },
  };
  const old = { FindAllOf: globalThis.FindAllOf, SetProperty: globalThis.SetProperty };
  globalThis.FindAllOf = () => [ambient];
  globalThis.SetProperty = (o, k, v) => (o[k] = v);
  t.after(() => {
    for (const [k, v] of Object.entries(old))
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
  });
  const sound = barAudio({ pc: object("PC"), lib: object("Gameplay") }, guest, api, media);
  options.noBox = noBox;
  const game = { you: 0, bot: 0 },
    meta = { booking: false };
  const update = (time, sample = {}) => {
    now = time;
    return sound.update(game, meta, sample, time);
  };
  const calls = (name) => events.filter((x) => x.method === name);
  const talk = (priority) => ({ voice: { priority, clip: media.voices[0] } });
  return {
    game,
    meta,
    update,
    calls,
    talk,
    sound,
    root,
    bed,
    box,
    prior,
    options,
    screen,
    guest,
    spawned,
    logs,
    object,
  };
}

test("music thresholds follow the current player limit across the 99 battles", () => {
  assert.deepEqual(
    [-2, 0, 5, 6, 11, 12, 16, 17, 31].map((n) => tierFor(n)),
    [0, 0, 0, 1, 1, 2, 2, 2, 2],
  );
  const media = show();
  const { round, bar } = musicLists(media.music);
  assert.deepEqual(
    [0, 15, 16, 31, 32, 47].map((v) => tierFor(v, 48)),
    [0, 0, 1, 1, 2, 2],
  );
  assert.deepEqual(
    [0, 12, 24, 36, 48].map((v) => musicTier(round[5], v, 48)),
    [0, 1, 2, 3, 3],
  );
  assert.equal(round.length, 9);
  assert.equal(bar.length, 8);
  assert.deepEqual(
    round[4].map((t) => t.name),
    ["bgm060_1", "bgm060_2", "bgm060_4"],
  );
  assert.deepEqual(
    round[5].map((t) => t.name),
    ["bgm070", "bgm080", "bgm090", "bgm100"],
  );
  assert.deepEqual(
    round.slice(6).map(([t]) => t.name),
    ["bgm150_2", "bgm180", "bgm200"],
  );
  assert.deepEqual(
    bar.map(([t]) => t.name.slice(3)),
    ["010", "110", "120", "130", "140", "170", "190", "210"],
  );
  const tracks = new Set(
    round
      .flat()
      .concat(bar.flat())
      .map((t) => t.name),
  );
  assert.equal(tracks.size, 30);
  assert.ok(!tracks.has("bgm160"));
  assert.deepEqual(
    [0, 4, 5, 8, 9, 12, 13, 16, 18].map((n) => musicTier(round[5], n)),
    [0, 0, 1, 1, 2, 2, 3, 3, 3],
  );
  assert.throws(() => musicLists(media.music.slice(1)), /Missing/);
  assert.throws(() => musicLists(media.music.concat(media.music[0])), /Duplicate/);
  round[3][0].ms++;
  assert.throws(() => musicLists(media.music), /Mismatched/);
  let gains = [1, 0, 0];
  for (const n of [1, 2, 0, 2, 1])
    for (const t of [0, 0.12, 0.45, 0.75, 1]) {
      gains = blendLevels(gains, n, t);
      assert.ok(Math.abs(gains.reduce((a, x) => a + x * x, 0) - 1) < 1e-6);
      assert.ok(gains.every((v) => v > 0));
    }
});
test("one jukebox cue keeps its play head through both crossfades and restores the rig", (t) => {
  const a = rig(t);
  a.update(0);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.ok(a.screen.active && a.box.rocking);
  assert.equal(a.bed.state, 2);
  assert.equal(a.root.floats.FSGain1, 1);
  assert.equal(a.calls("SetWaveParameter").length, 3);
  a.game.bot = 22;
  a.game.you = 5;
  a.update(1000);
  assert.equal(a.root.floats.FSGain1, 1);
  a.game.you = 6;
  a.update(1200);
  a.update(1580);
  assert.ok(Math.abs(a.root.floats.FSGain2 - Math.SQRT1_2) < 0.001);
  a.game.you = 12;
  a.update(1710);
  a.update(2470);
  assert.equal(a.root.floats.FSGain4, 1);
  assert.equal(a.calls("FadeIn").length, 1);
  assert.equal(a.calls("SetWaveParameter").length, 3);
  a.update(3600, null);
  assert.equal(a.root.state, 1);
  assert.equal(a.root.Sound, a.prior);
  assert.equal(a.root.VolumeMultiplier, 0.83);
  assert.ok(Object.values(a.root.waves).every((w) => w === null));
  assert.equal(a.bed.state, 0);
  assert.ok(!a.box.rocking && !a.screen.active);
  assert.equal(a.box.MusicIndex, -1);
});
test("lobby and battle lists do not repeat until exhausted, short visits remain quiet", (t) => {
  const a = rig(t);
  a.meta.booking = true;
  a.update(0);
  a.update(1799);
  assert.equal(a.root.Sound, a.prior);
  a.update(1801);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.match(a.root.waves.FSWave1.GetName(), /^FSM/);
  a.meta.booking = false;
  a.update(2200);
  const first = () => a.root.waves.FSWave1;
  const played = new Set([first()]);
  for (let i = 1; i < 9; i++) {
    a.root.state = 1;
    a.update(2200 + i * 12000);
    played.add(first());
  }
  assert.equal(played.size, 9);
  const last = first();
  a.root.state = 1;
  a.update(110200);
  assert.notEqual(last, first());
  a.root.state = 1;
  a.update(111100);
  a.update(132000);
  assert.equal(a.root.Sound, a.prior);
  assert.equal(a.bed.state, 0);
});
test("line playback, ducking, menu pause, position, mute and streamer mode use native channels", (t) => {
  const a = rig(t);
  a.update(0);
  const full = a.root.VolumeMultiplier;
  a.update(350, { ...a.talk(1), fx: "FocusGlass" });
  const [speech, glass] = a.spawned;
  assert.equal(speech.parent, a.guest);
  assert.equal(glass.parent, a.guest);
  assert.equal(speech.attenuation.GetName(), "ATT_Floor");
  assert.equal(a.update(510), 2);
  assert.ok(a.root.VolumeMultiplier < full);
  assert.ok(a.sound.speaking);
  a.meta.menu = true;
  a.update(520);
  assert.equal(speech.state, 2);
  assert.equal(a.root.state, 2);
  a.meta.menu = false;
  assert.equal(a.update(4520), 2);
  assert.equal(a.root.state, 0);
  assert.equal(speech.state, 0);
  a.update(4590, a.talk(0));
  assert.equal(a.spawned.length, 2);
  a.update(4650, a.talk(3));
  assert.equal(a.spawned.length, 3);
  assert.equal(speech.state, 1);
  a.spawned.at(-1).state = 1;
  a.update(5800);
  a.update(6800);
  assert.equal(a.root.VolumeMultiplier, full);
  a.options.bJukeboxStreamerMode = true;
  a.update(7500);
  assert.equal(a.root.Sound, a.prior);
  assert.equal(a.bed.state, 0);
  a.options.bJukeboxStreamerMode = false;
  a.update(8500);
  assert.ok(Math.abs(a.root.offset - 3.5) < 1e-6);
  a.meta.muted = true;
  a.update(9600);
  assert.equal(a.root.state, 1);
  assert.equal(a.bed.state, 0);
  a.meta.muted = false;
  a.update(10000);
  assert.ok(Math.abs(a.root.offset - 4.6) < 1e-6);
  a.sound.stop(true);
  a.update(12000);
  assert.ok(Math.abs(a.root.offset - 4.6) < 1e-6);
});

test("a paid song resumes on its own component, an already paused song stays paused", (t) => {
  for (const paused of [false, true]) {
    const a = rig(t, { busy: true, paused });
    a.update(0);
    const aux = a.spawned[0];
    assert.equal(aux.parent, a.root);
    assert.equal(aux.Sound.GetName(), "SC_ShiftMix");
    assert.equal(a.root.state, 2);
    assert.equal(a.root.Sound, a.prior);
    assert.equal(a.root.VolumeMultiplier, 0.83);
    assert.equal(a.box.MusicIndex, 2);
    assert.equal(a.calls("ToggleSpeakerRocking").length, 0);
    a.update(1100, null);
    assert.ok(aux.dead);
    assert.equal(a.root.state, paused ? 2 : 0);
    assert.equal(a.root.Sound, a.prior);
    assert.equal(a.bed.state, 0);
  }
});
test("streamer mode still allows voices, no audio on muted channels and no takeover of a newly selected track", (t) => {
  const a = rig(t, { streamer: true });
  a.update(0, a.talk(1));
  assert.equal(a.spawned.length, 1);
  assert.equal(a.root.Sound, a.prior);
  assert.equal(a.bed.state, 0);
  a.options.volumeCharacterVoice = 0;
  a.options.volumeSFX = 0;
  a.update(620, { ...a.talk(4), fx: "Drinking" });
  assert.equal(a.spawned[0].state, 1);
  assert.equal(a.spawned.length, 1);
  a.options.bJukeboxStreamerMode = false;
  a.update(1200);
  const other = a.object("PlayerChoice");
  a.root.Sound = other;
  a.root.VolumeMultiplier = 0.62;
  a.box.MusicIndex = 5;
  a.update(1500);
  a.update(4500);
  a.sound.stop();
  assert.equal(a.root.Sound, other);
  assert.equal(a.root.state, 0);
  assert.equal(a.root.VolumeMultiplier, 0.62);
  assert.equal(a.box.MusicIndex, 5);
});
test("missing music leaves gameplay and speech alive, failed playback restores the bed", (t) => {
  for (const config of [{ missing: "SC_ShiftMix" }, { missing: "FSM0" }, { busy: true, missing: "FSM0" }]) {
    const a = rig(t, config);
    a.update(20, a.talk(2));
    a.update(3600);
    assert.equal(a.root.Sound, a.prior);
    assert.equal(a.bed.state, 0);
    assert.equal(a.root.state, config.busy ? 0 : 1);
    assert.equal(a.spawned[0].state, 0);
    assert.equal(a.logs.length, 1);
    assert.match(a.logs[0], /点唱机/);
  }
});
test("a delayed audio asset retries without muting the rig or repeatedly logging the failure", (t) => {
  let missing = "SC_ShiftMix";
  const a = rig(t, { missing: () => missing });
  a.update(0);
  a.update(5000);
  assert.equal(a.logs.length, 1);
  assert.equal(a.bed.state, 0);
  assert.equal(a.root.Sound, a.prior);
  missing = "";
  a.update(14999);
  assert.equal(a.calls("FadeIn").length, 0);
  a.update(15000);
  assert.equal(a.calls("FadeIn").length, 1);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.equal(a.bed.state, 2);
  a.sound.stop();
  assert.equal(a.bed.state, 0);
});
test("pause the rig's holiday playlist while dueling and only resume what this table paused", (t) => {
  const a = rig(t);
  const christmas = a.object("Ambience_Music_Christmas_Cue", {
    GetFullName: () =>
      "SoundCue /Game/Audio/Music/SpaceRigMusic/Ambience_Music_Christmas_Cue.Ambience_Music_Christmas_Cue",
  });
  a.bed.Sound = christmas;
  a.update(0);
  assert.equal(a.bed.state, 2);
  assert.equal(a.root.state, 0);
  a.sound.stop();
  assert.equal(a.bed.Sound, christmas);
  assert.equal(a.bed.state, 0);
  a.bed.state = 2;
  a.update(20);
  a.sound.stop();
  assert.equal(a.bed.state, 2);
  a.bed.state = 0;
  a.update(40);
  a.bed.Sound = a.object("Ambience_Music_Christmas_Cue", {
    GetFullName: () => "SoundCue /Game/OtherMod/Ambience_Music_Christmas_Cue.Ambience_Music_Christmas_Cue",
  });
  a.sound.stop();
  assert.equal(a.bed.state, 2);
});
test("a late seasonal switch pauses only the native music bed, preserving another mod's cue", (t) => {
  const a = rig(t);
  a.bed.Sound = a.object("Ambience_Music_Christmas_Cue", {
    GetFullName: () => "SoundCue /Game/OtherMod/Ambience_Music_Christmas_Cue.Ambience_Music_Christmas_Cue",
  });
  a.update(0);
  assert.equal(a.bed.state, 0);
  a.bed.Sound = a.object("ArcadeGameMusicIdle_Cue");
  a.update(1800);
  assert.equal(a.bed.state, 0);
  a.bed.Sound = a.object("Ambience_Music_New_Season_Cue");
  a.update(3400);
  assert.equal(a.bed.state, 2);
  a.update(3700, null);
  assert.equal(a.bed.state, 0);
});
test("an absent jukebox uses a temporary speaker and hands off at the same musical position", (t) => {
  const a = rig(t, { noBox: true });
  a.update(20, a.talk(2));
  const [speech, local] = a.spawned;
  assert.equal(speech.state, 0);
  assert.equal(local.parent, a.guest);
  assert.equal(local.Sound.GetName(), "SC_ShiftMix");
  assert.equal(local.state, 0);
  assert.equal(a.bed.state, 2);
  assert.equal(a.root.Sound, a.prior);
  a.game.you = 12;
  a.update(500);
  a.update(1300);
  assert.equal(local.floats.FSGain4, 1);
  a.options.noBox = false;
  a.update(1720);
  assert.ok(local.dead);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.ok(Math.abs(a.root.offset - 1.7) < 1e-6);
  assert.equal(a.root.floats.FSGain4, 1);
  a.sound.stop();
  assert.equal(a.bed.state, 0);
  assert.equal(a.root.Sound, a.prior);
});
test("a disappearing music component hands the same song to the bar and back mid-round", (t) => {
  const a = rig(t);
  a.update(0);
  const track = a.root.waves.FSWave1;
  a.box.JukeBox_Random_Cue = null;
  a.update(3200);
  const [local] = a.spawned;
  assert.equal(a.root.Sound, a.prior);
  assert.equal(local.waves.FSWave1, track);
  assert.ok(Math.abs(local.offset - 3.2) < 1e-6);
  assert.equal(a.bed.state, 2);
  a.box.JukeBox_Random_Cue = a.root;
  a.update(5000);
  assert.equal(a.root.waves.FSWave1, track);
  assert.ok(Math.abs(a.root.offset - 5) < 1e-6);
  assert.ok(local.dead);
  a.sound.stop();
  assert.equal(a.bed.state, 0);
});
test("a missing music component cannot hijack a holiday prop or interrupt a late paid song", (t) => {
  const a = rig(t);
  a.box.JukeBox_Random_Cue = null;
  a.box.RootComponent = a.object("Holiday");
  a.update(0);
  assert.equal(a.calls("GetComponentByClass").length, 0);
  assert.equal(a.spawned[0].parent, a.box.RootComponent);
  a.box.JukeBox_Random_Cue = a.root;
  a.root.state = 0;
  a.update(2000);
  a.update(6000);
  assert.equal(a.bed.state, 0);
  assert.ok(a.spawned[0].dead);
  assert.equal(a.root.state, 0);
  assert.equal(a.root.Sound, a.prior);
  assert.equal(a.root.VolumeMultiplier, 0.83);
  assert.equal(a.calls("FadeIn").length, 1);
});

test("single tracks keep the silent-safe mix cue across fallback, return and pause", (t) => {
  for (const [index, expected] of [
    [6, "FSM0024"],
    [7, "FSM0027"],
    [8, "FSM0029"],
  ]) {
    const a = rig(t, { noBox: true, random: () => (index + 0.5) / 9 });
    a.update(0);
    const temp = a.spawned[0];
    assert.equal(temp.Sound.GetName(), "SC_ShiftMix");
    assert.equal(temp.waves.FSWave1.GetName(), expected);
    assert.equal(temp.waves.FSWave2, null);
    assert.equal(temp.waves.FSWave4, null);
    a.options.noBox = false;
    a.game.you = 16;
    a.update(2200);
    assert.ok(temp.dead);
    assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
    assert.equal(a.root.waves.FSWave1.GetName(), expected);
    assert.equal(a.root.floats.FSGain1, 1);
    assert.equal(a.root.offset, 2.2);
    a.meta.paused = true;
    a.update(3100, null);
    a.meta.paused = false;
    a.update(5000);
    assert.ok(Math.abs(a.root.offset - 3.1) < 1e-6);
    assert.equal(a.root.waves.FSWave1.GetName(), expected);
  }
});
test("a fast purchase waits for the playing TALK even beyond its file length, without stopping it or taking the jukebox", (t) => {
  const r = rig(t, { busy: true }),
    a = r.sound,
    native = r.root;
  r.meta.menu = true;
  const service = (event, time) => a.service(r.meta, event, time);
  service("talk", 100);
  const start = r.spawned[0];
  assert.equal(start.parent, r.guest);
  assert.equal(start.attenuation.GetName(), "ATT_Floor");
  service("serve", 101);
  service("", 2750);
  assert.equal(r.spawned.length, 1);
  assert.equal(start.state, 0);
  assert.equal(r.calls("Stop").length, 0);
  start.state = 1;
  service("", 2880);
  assert.equal(r.spawned.length, 2);
  assert.match(r.logs[0], /talk talk-\d+/);
  assert.match(r.logs[1], /serve (pour|cheers)-\d+/);
  assert.equal(native.Sound, r.prior);
  assert.equal(native.state, 0);
  assert.equal(r.bed.state, 0);
  assert.equal(r.calls("GetActorOfClass").length, 0);
  assert.equal(r.calls("Stop").length, 0);
  r.spawned[1].state = 1;
  service("", 3100);
  service("talk", 3300);
  service("cancel", 3310);
  assert.equal(r.spawned.length, 3);
  assert.notEqual(r.spawned[2].Sound, start.Sound);
  r.spawned[2].state = 1;
  service("", 4100);
  assert.equal(r.spawned.length, 4);
  assert.match(r.logs.at(-1), /cancel cancel-\d+/);
  service("", 6000);
  assert.equal(r.spawned.length, 4);
});
test("floor talk remains at the counter with room-scale attenuation, mute and theme changes clear queued lines", (t) => {
  const r = rig(t),
    s = r.sound;
  s.service(r.meta, "floor", 100);
  assert.equal(r.spawned[0].parent, r.guest);
  assert.equal(r.spawned[0].attenuation.GetName(), "ATT_Floor");
  assert.match(r.logs[0], /舞池 talk talk-\d+/);
  s.service(r.meta, "cancel", 150);
  r.meta.muted = true;
  s.service(r.meta, "talk", 200);
  assert.equal(r.spawned[0].state, 1);
  r.meta.muted = false;
  s.service(r.meta, "", 3800);
  assert.equal(r.spawned.length, 1);
  s.service(r.meta, "talk", 4300);
  s.service(r.meta, "serve", 4400);
  s.stop();
  s.service(r.meta, "", 6400);
  assert.equal(r.spawned.length, 2);
  assert.equal(r.calls("GetActorOfClass").length, 0);
});
test("070 through 100 share a slot; match musical position into and out of the shorter track", (t) => {
  const a = rig(t, { random: () => 0.62, fastMs: 9000 });
  a.update(0);
  assert.equal(a.root.waves.FSWave1.GetName(), "FSM0016");
  a.game.you = 9;
  a.update(300);
  a.update(1110);
  assert.equal(a.root.floats.FSGain4, 1);
  assert.equal(a.calls("FadeIn").length, 1);
  a.game.you = 13;
  a.update(9800);
  a.update(9950);
  assert.ok(a.root.VolumeMultiplier < 0.2);
  a.update(10000);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.equal(a.root.waves.FSWave1.GetName(), "FSM0019");
  assert.equal(a.root.waves.FSWave2, null);
  assert.equal(a.root.floats.FSGain1, 1);
  assert.ok(Math.abs(a.root.offset - 7.5) < 0.0001);
  assert.equal(a.root.waves.FSWave4, null);
  a.meta.paused = true;
  a.update(10300, null);
  a.meta.paused = false;
  a.update(12800);
  assert.ok(Math.abs(a.root.offset - 7.8) < 0.0001);
  a.game.you = 11;
  a.update(12900);
  a.update(13100);
  assert.equal(a.root.Sound.GetName(), "SC_ShiftMix");
  assert.equal(a.root.floats.FSGain4, 1);
  assert.ok(Math.abs(a.root.offset - 10.8) < 0.0001);
  a.sound.stop();
  assert.equal(a.root.Sound, a.prior);
});
test("one voice survives leaving the table, follows native end time, and clears immediately when muted", (t) => {
  const a = rig(t);
  a.update(100, a.talk(2));
  const line = a.sound.line;
  assert.ok(line);
  assert.equal(line.at, 100);
  a.sound.stop(true, true);
  assert.equal(a.sound.line, line);
  assert.equal(a.root.Sound, a.prior);
  a.sound.service(a.meta, "", 340);
  assert.equal(a.spawned.length, 1);
  assert.equal(a.spawned[0].state, 0);
  a.spawned[0].state = 1;
  a.sound.service(a.meta, "", 490);
  assert.equal(a.sound.line, null);
  a.sound.service(a.meta, "floor", 580);
  assert.notEqual(a.sound.line, line);
  a.meta.muted = true;
  a.sound.service(a.meta, "", 625);
  assert.equal(a.sound.line, null);
  assert.equal(a.spawned[1].state, 1);
});
test("a frozen line keeps the mouth and radio on the playback clock", (t) => {
  const a = rig(t);
  a.update(100, a.talk(2));
  const line = a.sound.line;
  a.meta.menu = true;
  a.update(280);
  assert.equal(a.sound.line, null);
  a.meta.menu = false;
  a.update(2280);
  assert.equal(a.sound.line, line);
  assert.equal(line.at, 2100);
  assert.equal(a.spawned.length, 1);
});

test("independent victory and invite roles reach the far voice channel", (t) => {
  const r = rig(t);
  const a = r.sound;
  for (let i = 0; i < 6; i++) {
    const time = 100 + i * 12000;
    a.service(r.meta, "victory", time);
    assert.equal(a.line.clip.name, "victory-0");
    assert.equal(a.line.at, time);
    assert.equal(r.spawned.at(-1).attenuation.GetName(), "ATT_Floor");
    r.spawned.at(-1).state = 1;
    a.service(r.meta, "", time + 1600);
    a.service(r.meta, "invite", time + 9000);
    assert.equal(a.line.clip.name, "invite-0");
    assert.equal(a.line.at, time + 9000);
    assert.equal(r.spawned.at(-1).attenuation.GetName(), "ATT_Floor");
    r.spawned.at(-1).state = 1;
    a.service(r.meta, "", time + 10700);
  }
  assert.equal(r.spawned.length, 12);
  assert.equal(r.calls("Stop").length, 0);
  r.meta.muted = true;
  a.service(r.meta, "victory", 73000);
  a.service(r.meta, "invite", 80500);
  assert.equal(r.spawned.length, 12);
});

test("an arrival uses the independent greeting bank, then lets the order queue run", (t) => {
  const { sound, meta, spawned, calls } = rig(t);
  sound.service(meta, "greet", 80);
  assert.equal(sound.line.clip.name, "greet-0");
  sound.service(meta, "talk", 150);
  sound.service(meta, "serve", 160);
  assert.equal(spawned.length, 1);
  spawned[0].state = 1;
  sound.service(meta, "", 610);
  assert.match(sound.line.clip.name, /^talk-/);
  spawned[1].state = 1;
  sound.service(meta, "", 1400);
  assert.match(sound.line.clip.name, /^(pour|cheers)-/);
  assert.equal(calls("Stop").length, 0);
});

test("a greeting reaches native completion across a fast board start even without theme music", (t) => {
  const { sound, meta, update, spawned, calls, root, prior, talk, logs } = rig(t, { noMusic: true });
  sound.service(meta, "greet", 80);
  const greeting = sound.line;
  sound.stop(true, true);
  update(900, talk(3));
  update(2400, talk(3));
  assert.equal(sound.line, greeting);
  assert.equal(spawned.length, 1);
  assert.equal(calls("Stop").length, 0);
  spawned[0].state = 1;
  update(3000, talk(3));
  assert.notEqual(sound.line, greeting);
  assert.equal(spawned.length, 2);
  assert.equal(root.Sound, prior);
  assert.deepEqual(
    logs.filter((x) => x.includes("点唱机")),
    [],
  );
});
