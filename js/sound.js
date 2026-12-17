// Native SoundWave files live only in the locally authored, optional PAK.
// Music runs on the space rig's jukebox, speech and small effects at the bar.
// Nothing here handles input, orders, the jukebox's credit action or RNG.
import { PLAYER } from "./balance.js";
import { regularPlaylist, jukeboxClass } from "./playlist.js";
const layers = [1, 2, 4];
// The jukebox sits behind the listener with its own class and distance loss.
// Restore the component's exact previous gain when we give it back.
const musicGain = 1.64,
  dialogueBed = 0.72,
  speechGain = 0.68;
const zero = { X: 0, Y: 0, Z: 0 },
  rot = { Pitch: 0, Yaw: 0, Roll: 0 };

const clamp = (x) => Math.max(0, Math.min(1, x));
export const tierFor = (points, cap = PLAYER) => Math.min(2, Math.floor((3 * Math.max(0, points)) / cap));
// Interpolate power, including when a second change arrives during a ramp.
export function blendLevels(from, target, t) {
  const amount = (1 - Math.cos(Math.PI * clamp(t))) / 2;
  return layers.map((_, i) =>
    Math.max(0.0001, Math.sqrt((1 - amount) * from[i] ** 2 + (i === target ? amount : 0))),
  );
}
// A take is never an extra lottery ticket. 160 is the bad ending and has
// no automatic playback path, including when the player opens a new table.
export function musicLists(bank) {
  const byName = new Map(bank.map((x) => [x.name, x]));
  if (byName.size !== bank.length) throw Error("Duplicate music variant");
  const get = (id) => {
    const clip = byName.get("bgm" + id);
    if (!clip || !(clip.ms > 0)) throw Error("Missing music variant " + id);
    return clip;
  };
  const sync = (names) => {
    const clips = names.map(get);
    if (!clips.every((t) => t.ms === clips[0].ms)) throw Error("Mismatched music variants");
    return clips;
  };
  const round = [];
  for (let i = 2; i <= 6; i++) round.push(sync(layers.map((k) => "0" + i + "0" + (i === 6 ? "_" : "-") + k)));
  round.push([...sync(["070", "080", "090"]), get("100")]);
  const singles = (names) => names.map((n) => [get(n)]);
  round.push(...singles(["150_2", "180", "200"]));
  return { round, bar: singles(["010", "110", "120", "130", "140", "170", "190", "210"]) };
}
export function musicTier(song, points, cap = PLAYER) {
  if (song.length === 1) return 0;
  return song.length === 4 ? Math.min(3, Math.floor((4 * Math.max(0, points)) / cap)) : tierFor(points, cap);
}
// 100 has the same phrase structure as 070–090 but a faster tempo. Store
// progress in the first take's time base when pausing or switching tempos.
const duration = (song, fast) => song[fast ? 3 : 0].ms / 1000;
function playlist(list, random = Math.random) {
  let last = null,
    remaining = [];
  return () => {
    if (!remaining.length) remaining = list.slice();
    let at = Math.floor(random() * remaining.length);
    if (remaining.length > 1 && remaining[at] === last) at = (at + 1) % remaining.length;
    return (last = remaining.splice(at, 1)[0]);
  };
}
const setting = (v) => (Number.isFinite(v) ? clamp(v / 100) : 1);
export function barAudio(r, part, api, show) {
  const { find, valid, prop, call, asset, log } = api;
  const play = show.music.length ? musicLists(show.music) : { round: [], bar: [] },
    pick = { round: playlist(play.round, api.random), bar: playlist(play.bar, api.random) };
  const safe = (fn) => {
    try {
      return fn();
    } catch {
      return null;
    }
  };
  const name = (o) => (valid(o) ? safe(() => o.GetName()) : "");
  const identity = (o) => safe(() => o.GetFullName()) || name(o);
  const same = (a, b) => {
    if (a === b) return true;
    if (!valid(a) || !valid(b)) return false;
    const path = identity(a);
    return !!path && path === identity(b);
  };
  const playing = (o) => valid(o) && call(o, "IsPlaying") === true;
  const paused = (o) => valid(o) && call(o, "GetPlayState") === 2;
  const pause = (o, v) => {
    if (valid(o)) safe(() => call(o, "SetPaused", v));
  };
  const time = () => safe(() => call(r.lib, "GetAudioTimeSeconds", r.pc)) ?? Date.now() / 1000;
  const wave = (clip) => asset("/Game/FurnaceSound/" + clip.id, "SoundWave");
  const regular = regularPlaylist(r, api, play.bar.flat());
  const serviceLines = [];
  const sfx = new Map(show.effects.map((x) => [x.name, x]));
  // Menu and dance floor share one shuffled bag. A TALK is a single take,
  // independent of phase, file suffix or neighbouring recordings.
  const greeting = playlist(show.groups?.talk ?? []);
  const arrival = show.groups?.greet?.length
    ? playlist(show.groups.greet, api.random)
    : show.groups?.welcome?.length
      ? playlist(show.groups.welcome, api.random)
      : greeting;
  const cancel = playlist(show.groups?.cancel ?? []);
  // The local theme can tag independent win and invite lines explicitly.
  const victory = playlist(show.groups?.victory ?? []);
  const invite = playlist(show.groups?.invite ?? []);
  const responses = [show.groups?.pour, show.groups?.cheers].filter((a) => a?.length);
  const answers = responses.map((list) => playlist(list)),
    reply = playlist(answers.map((_, i) => i));
  let source = null,
    voice = null,
    fx = null,
    voicePriority = -1,
    lineClip = null,
    greetingInProgress = false,
    transmission = null,
    pausedVoiceAt = 0,
    voiceAt = 0,
    fxAt = -Infinity;
  let mode = "",
    song = null,
    cursor = 0,
    started = 0,
    muted = false,
    frozen = false,
    disabled = false,
    retryAt = 0,
    failures = 0;
  let settings = null,
    streamer = true,
    checkAt = 0,
    voiceGain = 1,
    effectGain = 1;
  let lineCheck = 0;
  let barAt = 0,
    abandoned = false;
  function options(now) {
    if (now < checkAt) return;
    checkAt = now + 500;
    if (!valid(settings))
      settings = safe(() => call(find("/Script/FSD.Default__FSDGameUserSettings"), "GetFSDGameUserSettings"));
    // The user's jukebox/streamer preference always wins.
    streamer = prop(settings, "bJukeboxStreamerMode") !== false;
    const vg = setting(prop(settings, "volumeCharacterVoice")),
      eg = setting(prop(settings, "volumeSFX"));
    if (vg !== voiceGain && valid(voice)) safe(() => call(voice, "SetVolumeMultiplier", speechGain * vg));
    if (eg !== effectGain && valid(fx)) safe(() => call(fx, "SetVolumeMultiplier", 0.43 * eg));
    voiceGain = vg;
    effectGain = eg;
  }
  function atBar(clip, gain, floor = false) {
    if (!clip || gain <= 0) return null;
    return call(
      r.lib,
      "SpawnSoundAttached",
      wave(clip),
      part,
      "None",
      zero,
      rot,
      0,
      true,
      gain,
      1,
      0,
      asset(floor ? "/Game/FurnaceShift/ATT_Floor" : "/Game/FurnaceShift/ATT_Counter", "SoundAttenuation"),
      null,
      true,
    );
  }
  function finishLine(component) {
    if (valid(component)) safe(() => call(component, "Stop"));
  }
  function lines(sample, now) {
    // Poll native components on cues and at 10 Hz, independently of the frame rate.
    if (!sample.voice && !sample.fx && now < lineCheck) return;
    lineCheck = now + 100;
    if (voice && (!playing(voice) || voiceGain === 0)) {
      if (voiceGain === 0) finishLine(voice);
      lineClip = transmission = null;
      voice = null;
      greetingInProgress = false;
      voicePriority = -1;
    }
    if (fx && !effectGain) finishLine(fx);
    if (fx && !playing(fx)) fx = null;
    const line = sample.voice;
    if (
      line &&
      !greetingInProgress &&
      (line.priority > voicePriority ||
        !voice ||
        (line.priority === voicePriority && line.priority >= 2 && now - voiceAt > 850)) &&
      (line.priority >= 3 || voicePriority === 0 || now - voiceAt >= 420 || !voice)
    ) {
      finishLine(voice);
      voice = atBar(line.clip, speechGain * voiceGain, true);
      lineClip = valid(voice) ? line.clip : null;
      transmission = lineClip ? { clip: lineClip, at: now } : null;
      voicePriority = voice ? line.priority : -1;
      voiceAt = now;
    }
    if (sample.fx && now - fxAt > 220) {
      finishLine(fx);
      fx = atBar(sfx.get(sample.fx), 0.43 * effectGain);
      fxAt = now;
    }
  }
  function hardware(a, on) {
    if (!a.footprint) return;
    const panel = prop(a.box, "Widget_Display");
    const widget = valid(panel) && safe(() => call(panel, "GetUserWidgetObject"));
    if (valid(widget)) safe(() => call(widget, "SetIsPlaying", on));
    safe(() => call(a.box, "ToggleSpeakerRocking", on));
  }
  // Seasonal events change the cue on the rig's own AMB_Music component.
  // Ignore game machines, other mods' ambience and songs paused by the player.
  function pauseRigMusic(a, now) {
    if (now < a.bedCheck || !playing(a.output)) return;
    a.bedCheck = now + 1500;
    if (!valid(a.ambient)) {
      a.ambient = safe(() => FindAllOf("AmbientSound").find((o) => name(o) === "AMB_Music"));
    }
    const c = prop(a.ambient, "AudioComponent") || prop(a.ambient, "RootComponent");
    if (!valid(c)) return;
    const cue = prop(c, "Sound");
    const path = safe(() => cue.GetFullName());
    // Prefer the native asset folder. Builds without full names can still
    // identify the ordinary and seasonal Ambience_Music family.
    const rigTrack = path
      ? path.includes(" /Game/Audio/Music/SpaceRigMusic/")
      : /^Ambience_Music(?:_[A-Za-z0-9-]+)*_Cue$/.test(name(cue));
    if (!rigTrack || !playing(c) || paused(c)) return;
    pause(c, true);
    a.bed = c;
    a.previousBed = cue;
  }
  function speaker() {
    const cls = find(jukeboxClass);
    const box = valid(cls) && safe(() => call(r.lib, "GetActorOfClass", r.pc, cls));
    if (!valid(box)) return {};
    const main = prop(box, "JukeBox_Random_Cue");
    return { box, main: valid(main) ? main : null };
  }
  function open(now, { box, main } = speaker()) {
    const busy = playing(main) || paused(main);
    const a = (source = {
      box,
      main,
      output: main,
      prior: prop(main, "Sound"),
      originalGain: prop(main, "VolumeMultiplier") ?? 1,
      previousIndex: prop(box, "MusicIndex"),
      footprint: !!main && !busy,
      local: !main,
      checkSpeakerAt: now + 1500,
      bedCheck: 0,
      own: null,
      bed: null,
      waiting: false,
      aux: false,
    });
    // Do not lose the playback head of a song somebody already paid for.
    // A second component, attached to the same speaker, carries this table.
    // A streamed-out or decorated box can temporarily lose its music component.
    // Never borrow a random effect component from a seasonal prop.
    if (busy || !main) {
      const root = prop(box, "RootComponent");
      const anchor = main || (valid(root) ? root : part);
      const aux = call(
        r.lib,
        "SpawnSoundAttached",
        wave(show.effects[0] || show.music[0]),
        anchor,
        "None",
        zero,
        rot,
        0,
        true,
        0.0001,
        1,
        0,
        prop(main, "AttenuationSettings"),
        null,
        false,
      );
      if (!valid(aux)) throw Error("无法创建本机音乐组件");
      a.output = aux;
      a.aux = true;
      a.originalGain = 1;
      call(aux, "Stop");
      const mixer = prop(main, "SoundClassOverride");
      if (valid(mixer)) SetProperty(aux, "SoundClassOverride", mixer);
      const att = prop(main, "AttenuationOverrides");
      if (att && prop(main, "bOverrideAttenuation")) safe(() => call(aux, "AdjustAttenuation", att));
      a.waiting = busy && !paused(main);
      if (a.waiting) pause(main, true);
    }
    return a;
  }
  function owned(a) {
    return valid(a.output) && (!a.own || same(prop(a.output, "Sound"), a.own));
  }
  function clearMix(a) {
    for (const n of layers) {
      safe(() => call(a.output, "SetWaveParameter", "FSWave" + n, null));
      safe(() => call(a.output, "SetFloatParameter", "FSGain" + n, 0));
    }
  }
  function position(a) {
    return Math.max(0, (frozen ? a.pauseTime : time()) - started) + cursor;
  }
  function bookmark(a) {
    const length = duration(song, a.fast);
    return ((position(a) % length) * duration(song, false)) / length;
  }
  function restoreMusic(remember = false) {
    const a = source;
    source = null;
    if (!a) return;
    if (remember && song && a.own) cursor = bookmark(a);
    else cursor = 0;
    const out = a.output;
    if (owned(a)) {
      if (a.own) {
        safe(() => call(out, "Stop"));
        clearMix(a);
        if (!a.aux) {
          safe(() => call(out, "SetSound", valid(a.prior) ? a.prior : null));
          safe(() => call(out, "SetVolumeMultiplier", a.originalGain));
        }
        hardware(a, false);
      }
    }
    if (a.aux && valid(out)) safe(() => call(out, "K2_DestroyComponent", a.box || r.actor));
    if (a.waiting && same(prop(a.main, "Sound"), a.prior) && paused(a.main)) pause(a.main, false);
    if (a.bed && same(prop(a.bed, "Sound"), a.previousBed) && paused(a.bed)) pause(a.bed, false);
  }
  function levels(a, target, now, reset = false) {
    if (reset || a.tier !== target) {
      a.from = reset ? blendLevels([0, 0, 0], target, 1) : a.gains;
      a.tier = target;
      a.ramp = reset ? now - 760 : now;
    }
    if (!reset && a.stable && a.ramp + 760 < now) return;
    const next = blendLevels(a.from, target, (now - a.ramp) / 760);
    for (let i = 0; i < 3; i++)
      if (reset || next[i] !== a.gains[i]) call(a.output, "SetFloatParameter", "FSGain" + layers[i], next[i]);
    a.gains = next;
    a.stable = now - a.ramp >= 760;
  }
  function begin(a, now, tier) {
    a.fast = tier === 3;
    a.switchAt = 0;
    if (a.fast) cursor *= duration(song, true) / duration(song, false);
    // A raw wave can be culled at the counter before the native speaker
    // finishes fading in. The mix cue keeps the timeline alive when quiet.
    a.adaptive = song.length >= 3 && !a.fast;
    const cue = asset("/Game/FurnaceShift/SC_ShiftMix", "SoundCue");
    const waves = a.adaptive ? song.slice(0, 3).map(wave) : [wave(song[a.fast ? 3 : 0])];
    if (a.own) call(a.output, "Stop");
    call(a.output, "SetSound", cue);
    a.own = cue;
    for (let i = 0; i < layers.length; i++)
      call(a.output, "SetWaveParameter", "FSWave" + layers[i], waves[i] ?? null);
    levels(a, a.adaptive ? tier : 0, now, true);
    a.duck = voice ? dialogueBed : 1;
    a.volumeAt = now;
    a.startAt = now;
    a.probeAt = now + 200;
    started = time();
    call(a.output, "SetVolumeMultiplier", a.originalGain * musicGain * a.duck);
    call(a.output, "FadeIn", 0.32, 1, cursor, 0);
    pauseRigMusic(a, now);
    hardware(a, true);
    log(
      (a.local ? "点唱机暂未就绪，吧台播放 " : "点唱机 ") +
        song.map((t) => t.name).join(" / ") +
        " @ " +
        cursor.toFixed(2) +
        "s",
    );
  }
  function music(s, m, now) {
    const next = m.booking ? "bar" : "round";
    if (!play[next].length) return;
    if (mode !== next) {
      mode = next;
      song = null;
      cursor = 0;
      barAt = now;
    }
    if (streamer) {
      if (source) restoreMusic(true);
      return;
    }
    if (abandoned) return;
    // Don't start an intro just to cut it off when starting a quick game.
    if (next === "bar" && now - barAt < 1800) return;
    const tier = song ? musicTier(song, s.you, s.cap) : 0;
    // No bridge calls on an idle tick. Recheck ownership before every write.
    const changing =
      source &&
      song &&
      (source.switchAt ||
        source.fast !== (tier === 3) ||
        (source.adaptive && (!source.stable || source.tier !== tier)) ||
        source.duck !== (voice ? dialogueBed : 1));
    if (source && song && !changing && now < source.probeAt) return;
    // Preserve the play head when a streamed actor vanishes. A real song
    // selected on a live jukebox still takes precedence over the table.
    const disconnected =
      source &&
      (!valid(source.output) ||
        (source.box && !valid(source.box)) ||
        (source.main && (!valid(source.main) || !same(source.main, prop(source.box, "JukeBox_Random_Cue")))));
    if (
      source &&
      !disconnected &&
      (!owned(source) ||
        prop(source.box, "MusicIndex") !== source.previousIndex ||
        (source.aux && source.main && !same(prop(source.main, "Sound"), source.prior)))
    ) {
      restoreMusic();
      abandoned = true;
      return;
    }
    if (disconnected || (source?.local && now >= source.checkSpeakerAt)) {
      source.checkSpeakerAt = now + 1500;
      const nextSpeaker = speaker();
      if (disconnected || nextSpeaker.main) {
        restoreMusic(true);
        if (playing(nextSpeaker.main) || paused(nextSpeaker.main)) {
          abandoned = true;
          return;
        }
        open(now, nextSpeaker);
      }
    }
    const a = source || open(now);
    const check = now >= a.probeAt;
    if (check) {
      a.probeAt = now + 200;
      pauseRigMusic(a, now);
    }
    if (check && a.own && song && now - a.startAt > 650 && !playing(a.output) && !paused(a.output)) {
      // A real song finishing advances the playlist. Never loop a failed
      // load or wrest control back from another jukebox user.
      if (position(a) < duration(song, a.fast) - 1.2) {
        restoreMusic();
        abandoned = true;
        return;
      }
      song = null;
      cursor = 0;
    }
    if (!song || !a.own) {
      song = song || pick[mode]();
      begin(a, now, musicTier(song, s.you, s.cap));
    } else {
      if (a.fast !== (tier === 3)) {
        // Dip for a fraction of a beat before seeking. The fast take is
        // shorter, so a fourth synchronized channel would run dry early.
        if (!a.switchAt) a.switchAt = now + 165;
        const left = clamp((a.switchAt - now) / 165);
        if (left > 0) call(a.output, "SetVolumeMultiplier", a.originalGain * musicGain * a.duck * left);
        else {
          cursor = bookmark(a);
          begin(a, now, tier);
        }
        return;
      }
      if (a.switchAt) {
        a.switchAt = 0;
        call(a.output, "SetVolumeMultiplier", a.originalGain * musicGain * a.duck);
      }
      if (a.adaptive) levels(a, tier, now);
      const target = voice ? dialogueBed : 1;
      const dt = Math.max(0, now - a.volumeAt);
      a.volumeAt = now;
      if (a.duck !== target) {
        a.duck += Math.sign(target - a.duck) * Math.min(Math.abs(target - a.duck), dt / (voice ? 230 : 980));
        call(a.output, "SetVolumeMultiplier", a.originalGain * musicGain * a.duck);
      }
    }
  }
  function freeze(on, now) {
    if (on === frozen) return;
    frozen = on;
    if (on) pausedVoiceAt = now;
    else {
      voiceAt += Math.max(0, now - pausedVoiceAt);
      if (transmission) transmission.at = voiceAt;
    }
    if (source && owned(source)) {
      source.probeAt = 0;
      pause(source.output, on);
      if (!on && source.switchAt) source.switchAt += Math.max(0, now - pausedVoiceAt);
      if (on) source.pauseTime = time();
      else started += Math.max(0, time() - source.pauseTime);
    }
    pause(voice, on);
    pause(fx, on);
  }
  function stop(remember = false, finishSpeech = false) {
    serviceLines.length = 0;
    if (!finishSpeech || frozen) {
      finishLine(voice);
      voice = lineClip = transmission = null;
      greetingInProgress = false;
      voicePriority = -1;
    }
    finishLine(fx);
    fx = null;
    restoreMusic(remember);
    frozen = false;
    abandoned = false;
    retryAt = failures = 0;
    checkAt = lineCheck = 0;
    if (!remember) {
      song = null;
      mode = "";
      cursor = 0;
    }
  }
  return {
    stop,
    catalog(now, m) {
      options(now);
      if (play.bar.length) regular.update(now, !streamer && !m.muted);
    },
    restoreCatalog: regular.clear,
    get line() {
      return frozen ? null : transmission;
    },
    get speaking() {
      return !!voice && !frozen;
    },
    service(m, event, now) {
      if (disabled) return;
      if (m.muted) {
        if (voice || fx || serviceLines.length) stop(true);
        return;
      }
      if (!event && !voice && !fx && !serviceLines.length) return;
      options(now);
      // Preserve the opening line even if OnShown and purchase arrived on
      // the same frame. Rely on native playback completion, not WAV length.
      if (event && voiceGain > 0) {
        // Bound the backlog if the menu is rapidly opened over and over.
        // Keep the current exchange and the latest one in order.
        if (event === "talk" && serviceLines.length >= 4) serviceLines.splice(-2);
        serviceLines.push(event);
      }
      if (!voiceGain) serviceLines.length = 0;
      try {
        lines({}, now);
        if (voice || !serviceLines.length) return;
        const next = serviceLines.shift();
        const floor = next === "floor";
        const clip =
          next === "greet"
            ? arrival()
            : next === "victory"
              ? victory()
              : next === "invite"
                ? invite()
                : next === "talk" || floor
                  ? greeting()
                  : next === "cancel"
                    ? cancel()
                    : next === "serve"
                      ? answers[reply()]?.()
                      : null;
        if (!clip) return;
        lines({ voice: { clip, priority: 2 } }, now);
        greetingInProgress = !!voice && next === "greet";
        if (voice)
          log(
            (next === "greet"
              ? "入场招呼"
              : floor
                ? "舞池 talk"
                : next === "victory" || next === "invite"
                  ? "酒局 " + next
                  : "普通点酒 " + next) +
              " " +
              clip.name,
          );
      } catch (e) {
        disabled = true;
        serviceLines.length = 0;
        log("语音包不可用 " + e);
      }
    },
    update(s, m, sample, now) {
      if (m.muted || sample === null) {
        if (!muted || source || voice || fx) stop(m.muted || m.paused);
        muted = true;
        return;
      }
      muted = false;
      if (m.menu || sample === undefined) {
        freeze(true, now);
        return;
      }
      freeze(false, now);
      options(now);
      if (!disabled)
        try {
          lines(sample, now);
        } catch (e) {
          disabled = true;
          log("语音包不可用 " + e);
        }
      if (now >= retryAt)
        try {
          music(s, m, now);
          if (source?.own) failures = 0;
        } catch (e) {
          restoreMusic(true);
          if (!failures) log("点唱机暂时不可用，稍后重试 " + e);
          retryAt = now + Math.min(30000, 5000 * 2 ** Math.min(failures, 3));
          failures++;
        }
      if (lineClip?.speech && voice && !frozen) {
        const tick = Math.floor(Math.max(0, now - voiceAt) / 80);
        return Number(lineClip.speech[tick] || 0);
      }
      return 0;
    },
  };
}
