import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  rmSync,
  realpathSync,
  existsSync,
} from "node:fs";
import { parseTheme } from "../js/guest.js";
import { parseShow } from "../js/show.js";
import { clips, effects, music, cardIds, duelSounds, voiceRoles } from "../tools/theme/ShowSlots.mjs";

const runner = fileURLToPath(new URL("../tools/theme/Import-Theme.ps1", import.meta.url));
const run = (cmd, args, timeout = 30000) =>
  spawnSync(cmd, args, { encoding: "utf8", windowsHide: true, timeout });
const canRun =
  process.platform === "win32" &&
  run("pwsh", ["-NoProfile", "-Version"]).status === 0 &&
  run("ffmpeg", ["-version"]).status === 0;

function workDir(t, prefix) {
  const parent = realpathSync(tmpdir()),
    work = mkdtempSync(join(parent, prefix));
  t.after(() => {
    const target = realpathSync(work);
    assert.equal(dirname(target), parent);
    assert.match(basename(target), new RegExp("^" + prefix + "[A-Za-z0-9]+$"));
    rmSync(target, { recursive: true, force: true });
  });
  return work;
}

function importArgs(source, destination, extra = []) {
  return ["-NoProfile", "-File", runner, "-Source", source, "-Output", destination, ...extra];
}

test(
  "offline importer handles a GIF, voice and SFX, icon, audio-only roles and failed updates",
  { skip: !canRun },
  (t) => {
    const work = workDir(t, "furnace-import-");
    const source = join(work, "本地 酒吧"),
      out = join(work, "Theme"),
      index = join(out, "theme.json");
    mkdirSync(source);
    function encode(input, name, opts = []) {
      const a = run("ffmpeg", [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        input,
        ...opts,
        join(source, name),
      ]);
      assert.equal(a.status, 0, a.stderr);
    }
    encode("color=c=blue:s=140x86:d=0.3", "idle.png", ["-frames:v", "1"]);
    encode("testsrc=size=120x120:rate=7:duration=1", "drink.gif");
    encode("sine=frequency=330:duration=1", "drink.voice.wav");
    encode("sine=frequency=510:duration=0.2", "drink.sfx.wav");
    encode("sine=frequency=220:duration=2", "win.wav");
    encode("color=c=red:s=80x120:d=0.2", "icon-fire.png", ["-frames:v", "1"]);
    const files = readdirSync(source).map((k) => [k, readFileSync(join(source, k))]);
    const invoke = (dest = out, ...opts) =>
      run("pwsh", importArgs(source, dest, ["-Name", "吧台测试", ...opts]));
    const result = invoke();
    assert.equal(result.status, 0, result.stderr);
    const raw = readFileSync(index, "utf8"),
      a = parseTheme(raw);
    assert.ok(a, "runtime can read the UTF-8 manifest");
    const base = join(out, a.set);
    assert.ok(a.clips.drink.frames > 1 && a.clips.drink.frames <= 20);
    assert.equal(a.clips.win.frames, 1);
    assert.equal(a.clips.drink.sound, true);
    assert.equal(a.clips.win.sound, true);
    assert.equal(a.rose, false);
    assert.equal(a.name, "吧台测试");
    assert.deepEqual(a.icons, ["fire"]);
    const png = readFileSync(join(base, "idle-00.png"));
    assert.equal(png.readUInt32BE(16), 512);
    assert.equal(png.readUInt32BE(20), 512);
    assert.equal(png[25], 6);
    assert.deepEqual(readFileSync(join(base, "win-00.png")), png);
    assert.equal(readFileSync(join(base, "icon-fire.png")).readUInt32BE(16), 256);
    const wav = readFileSync(join(base, "drink.wav"));
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.ok(wav.length > 80000);
    assert.ok(wav.subarray(100).some((v) => v !== 0));
    assert.notEqual(invoke(join(source, "output")).status, 0);
    for (const [k, b] of files) assert.deepEqual(readFileSync(join(source, k)), b);
    writeFileSync(join(source, "pour.gif"), "broken");
    assert.notEqual(invoke().status, 0);
    assert.equal(readFileSync(index, "utf8"), raw);
  },
);

test(
  "installed mode finds the DRG FSD from a Steam library when -Fsd is omitted",
  { skip: !canRun },
  (t) => {
    const work = workDir(t, "furnace-library-");
    const library = join(work, "steamapps");
    const fsd = join(library, "common", "Deep Rock Galactic", "FSD");
    mkdirSync(join(fsd, "Binaries", "Win64"), { recursive: true });
    writeFileSync(
      join(library, "appmanifest_548430.acf"),
      ['"AppState"', "{", '"appid" "548430"', '"installdir" "Deep Rock Galactic"', "}"].join("\n"),
    );
    writeFileSync(join(fsd, "Binaries", "Win64", "FSD-Win64-Shipping.exe"), "");
    const source = join(work, "empty-source");
    mkdirSync(source);
    const result = run("pwsh", [
      "-NoProfile",
      "-File",
      runner,
      "-Source",
      source,
      "-SteamApps",
      library,
      "-Name",
      "Library",
    ]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /Supply at least one idle/);
  },
);

test(
  "a complete Theme Pack builds one generic presentation and rejects a missing role without replacing the active theme",
  { skip: !canRun },
  (t) => {
    const work = workDir(t, "furnace-pack-");
    const pack = join(work, "pack"),
      out = join(work, "Theme"),
      index = join(out, "theme.json");
    mkdirSync(pack);
    mkdirSync(join(pack, "media"));
    function asset(input, name, opts = []) {
      const a = run("ffmpeg", [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        input,
        "-frames:v",
        "1",
        "-pix_fmt",
        "rgba",
        ...opts,
        join(pack, name),
      ]);
      assert.equal(a.status, 0, a.stderr);
    }
    asset("color=c=blue@0.5:s=64x64:d=0.1", "media/clip.png");
    asset("color=c=blue@0.5:s=64x64:d=0.1", "idle.png");
    asset("color=c=green@0.5:s=618x1200:d=0.1", "media/stand.png");
    asset("color=c=purple@0.5:s=256x256:d=0.1", "media/radio.png");
    for (let i = 0; i < 3; i++) asset("color=c=red@0.5:s=854x480:d=0.1", "media/mouth-" + i + ".png");
    function audio(input, name, extra = []) {
      const a = run("ffmpeg", [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        input,
        "-ar",
        "48000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        ...extra,
        join(pack, name),
      ]);
      assert.equal(a.status, 0, a.stderr);
    }
    audio("sine=frequency=220:duration=0.1", "media/short.wav");
    audio("sine=frequency=330:duration=0.48", "media/voice.wav");
    writeFileSync(
      join(pack, "captions.json"),
      JSON.stringify({ version: 1, language: "zh-Hans", lines: { "welcome-0": "欢迎" } }),
    );
    const cards = { back: "media/clip.png" };
    for (const id of cardIds)
      for (let rank = 1; rank <= 4; rank++) cards[id + "-" + rank] = "media/clip.png";
    const manifest = {
      version: 1,
      name: "Field Test",
      layout: "wide",
      lighting: "stock",
      portraits: true,
      preferred: false,
      duelIcons: true,
      performance: {
        fps: 24,
        clips: Object.fromEntries(clips.map((name) => [name, { file: "media/clip.png", ms: 100 }])),
        voices: voiceRoles.map((role) => ({
          file: "media/voice.wav",
          name: role + "-0",
          roles: [role],
          phase: 999,
        })),
        effects: Object.fromEntries(effects.map((name) => [name, "media/short.wav"])),
        music: Object.fromEntries(music.map((name) => [name, "media/short.wav"])),
        duel: { cards, sounds: Object.fromEntries(duelSounds.map((name) => [name, "media/short.wav"])) },
        mouth: { STANDBY_A_TYPEA_01: ["media/mouth-0.png", "media/mouth-1.png", "media/mouth-2.png"] },
        stand: "media/stand.png",
        radio: "media/radio.png",
        captions: "captions.json",
      },
    };
    writeFileSync(join(pack, "theme-pack.json"), JSON.stringify(manifest));
    const result = run("pwsh", importArgs(pack, out), 180000);
    assert.equal(result.status, 0, result.stderr);
    const raw = readFileSync(index, "utf8"),
      theme = parseTheme(raw);
    assert.ok(theme);
    assert.equal(theme.name, "Field Test");
    assert.equal(theme.performance, true);
    assert.equal(theme.portraits, true);
    assert.equal(theme.preferred, false);
    assert.equal(theme.duelIcons, true);
    assert.equal(theme.rose, false);
    assert.equal(theme.aspect, 4 / 3);
    assert.ok(existsSync(join(out, "FurnaceThemeLocal_P.pak")));
    assert.ok(existsSync(join(out, "FurnaceDuelLocal_P.pak")));
    const set = join(out, theme.set),
      show = parseShow(readFileSync(join(set, "show.json"), "utf8"));
    assert.ok(show);
    assert.equal(Object.keys(show.clips).length, clips.length);
    assert.equal(show.voices.length, voiceRoles.length);
    assert.equal(show.effects.length, effects.length);
    assert.equal(show.music.length, music.length);
    assert.equal(show.stand, true);
    assert.ok(show.groups.welcome.some((v) => v.name === "welcome-0"));
    assert.ok(existsSync(join(set, "stand.png")));
    assert.ok(existsSync(join(set, "radio.png")));
    assert.ok(existsSync(join(set, "captions.zh-Hans.json")));
    assert.ok(existsSync(join(set, "card-back.png")));
    assert.ok(existsSync(join(set, "card-check-1.png")));
    assert.ok(existsSync(join(set, "mouth-STANDBY_A_TYPEA_01-2.png")));
    const bad = structuredClone(manifest);
    delete bad.performance.clips[clips[0]];
    writeFileSync(join(pack, "theme-pack.json"), JSON.stringify(bad));
    const rejected = run("pwsh", importArgs(pack, out), 60000);
    assert.notEqual(rejected.status, 0);
    assert.equal(readFileSync(index, "utf8"), raw);
  },
);
