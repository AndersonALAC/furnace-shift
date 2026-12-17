// Build a complete local theme from a generic Theme Pack. The pack manifest
// maps the package's own media files to semantic roles. No archive or external
// game is read here; the author supplies every asset.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, copyFileSync, lstatSync } from "node:fs";
import { join, resolve, isAbsolute, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { openSoundPak, encodeWave } from "./soundpack.mjs";
import {
  clips as clipSlots,
  effects as effectSlots,
  music as musicSlots,
  cardIds,
  duelSounds,
  voiceRoles,
} from "./ShowSlots.mjs";

const ffargs = ["-nostdin", "-v", "error", "-n", "-threads", "1", "-filter_threads", "1"];
const clipFrame = (i, fps) => Math.round(((i + 1) * 1000) / fps);
const pad = (n, k = 2) => String(n).padStart(k, "0");
const still = new Set([".png", ".jpg", ".jpeg"]);
const animated = new Set([".gif", ".apng", ".webm", ".mp4", ".mov"]);
const voicePattern = /^[A-Za-z0-9_-]{1,64}$/;
const rolePattern = /^[a-z0-9][a-z0-9-]{0,31}$/;
const cardKey = /^(?:back|[a-z]+-[1-4])$/;
const validPhase = new Set([-1, 0, 10, 20, 30, 40, 999]);

export function articulation(b) {
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE")
    throw Error("Expected PCM WAV");
  let samples, channels, rate;
  for (let p = 12; p + 8 <= b.length; ) {
    const tag = b.toString("ascii", p, p + 4),
      len = b.readUInt32LE(p + 4),
      start = p + 8;
    if (start + len > b.length) throw Error("Incomplete speech audio");
    if (tag === "fmt ") {
      if (len < 16 || b.readUInt16LE(start) !== 1 || b.readUInt16LE(start + 14) !== 16)
        throw Error("Use 16-bit PCM voices");
      channels = b.readUInt16LE(start + 2);
      rate = b.readUInt32LE(start + 4);
    }
    if (tag === "data") samples = b.subarray(start, start + len);
    p = start + len + (len & 1);
  }
  if (
    !samples?.length ||
    ![44100, 48000].includes(rate) ||
    ![1, 2].includes(channels) ||
    samples.length % (2 * channels)
  )
    throw Error("Unrecognized speech format");
  return envelope(samples, Math.round(rate * 0.08) * channels);
}

function envelope(samples, width) {
  const powers = [];
  const pcm = new Int16Array(samples.buffer, samples.byteOffset, samples.length / 2);
  for (let p = 0; p < pcm.length; p += width) {
    let sum = 0;
    const end = Math.min(pcm.length, p + width);
    for (let i = p; i < end; i++) sum += pcm[i] * pcm[i];
    powers.push(Math.sqrt(sum / (end - p)));
  }
  const sorted = powers.slice().sort((a, b) => a - b);
  const peak = Math.max(220, sorted[Math.floor(0.88 * powers.length)]);
  return powers.map((v) => (v < Math.max(56, peak * 0.095) ? "0" : v < peak * 0.58 ? "1" : "2")).join("");
}

function voiceEnvelope(ff, file) {
  if (extname(file).toLowerCase() === ".wav") {
    try {
      return articulation(readFileSync(file));
    } catch {}
  }
  const decoded = spawnSync(
    ff,
    [
      ...ffargs,
      "-protocol_whitelist",
      "file",
      "-i",
      file,
      "-map",
      "0:a:0",
      "-vn",
      "-sn",
      "-t",
      "301",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-f",
      "s16le",
      "pipe:1",
    ],
    { windowsHide: true, maxBuffer: 30 * 1024 * 1024 },
  );
  if (decoded.status !== 0 || !decoded.stdout?.length) throw Error("Cannot read voice: " + file);
  return envelope(decoded.stdout, 3840);
}

function readManifest(source) {
  const file = join(source, "theme-pack.json");
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw Error("Theme Pack requires theme-pack.json");
  }
  const manifest = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (manifest?.version !== 1) throw Error("theme-pack.json must use version 1");
  return manifest;
}

function sourceFile(root, rel, label, max = 512 * 1024 * 1024) {
  if (typeof rel !== "string" || !rel || rel.includes("\0") || isAbsolute(rel))
    throw Error("Invalid path for " + label);
  const parts = rel.replace(/\\/g, "/").split("/");
  if (parts.some((p) => !p || p === "." || p === "..")) throw Error("Invalid path for " + label);
  const file = resolve(root, ...parts);
  const base = resolve(root) + (process.platform === "win32" ? "\\" : "/");
  if (!file.startsWith(base)) throw Error("Path for " + label + " leaves the Theme Pack");
  let dir = root;
  for (const part of parts.slice(0, -1)) {
    dir = join(dir, part);
    if (lstatSync(dir).isSymbolicLink()) throw Error("Use a local folder for " + label);
  }
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 32 || stat.size > max)
    throw Error("Invalid media file for " + label);
  return file;
}

function pngSize(file) {
  const b = readFileSync(file);
  if (b.length < 26 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a || b[25] !== 6)
    throw Error("Expected an RGBA PNG: " + file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function convertClip(ff, source, out, role, entry, fps) {
  const file = typeof entry === "string" ? entry : entry?.file;
  const ms = typeof entry === "object" && entry ? entry.ms : undefined;
  const ext = extname(file || "").toLowerCase();
  if (still.has(ext)) {
    if (!Number.isInteger(ms) || ms < 25 || ms > 15000)
      throw Error("Still clip " + role + " must declare ms (25-15000)");
  } else if (animated.has(ext)) {
    if (ms !== undefined) throw Error("Clip " + role + ": ms is only for still images");
  } else throw Error("Unsupported clip format for " + role);
  const path = sourceFile(source, file, "clip " + role);
  const pattern = join(out, "clip-" + role + "-%03d.png");
  const vf =
    (still.has(ext) ? "" : "fps=" + fps + ":round=up,") +
    "scale=854:480:force_original_aspect_ratio=decrease:flags=area,format=rgba,pad=854:480:(ow-iw)/2:(oh-ih)/2:color=0x00000000";
  const args = [
    ...ffargs,
    "-protocol_whitelist",
    "file",
    "-i",
    path,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-vf",
    vf,
    "-frames:v",
    still.has(ext) ? "1" : "241",
    "-start_number",
    "0",
    "-compression_level",
    "3",
    pattern,
  ];
  const r = spawnSync(ff, args, { windowsHide: true, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) throw Error("FFmpeg clip " + role + ": " + (r.error || r.stderr).toString().trim());
  const prefix = "clip-" + role + "-";
  const files = readdirSync(out)
    .filter((x) => x.startsWith(prefix) && /^\d{3}\.png$/.test(x.slice(prefix.length)))
    .sort();
  if (!files.length || files.length > 240) throw Error("Clip " + role + " frame count is outside 1-240");
  for (const name of files) {
    const { width, height } = pngSize(join(out, name));
    if (width !== 854 || height !== 480) throw Error("Clip " + role + " is not 854x480");
  }
  if (still.has(ext)) {
    if (files.length !== 1) throw Error("Still clip " + role + " produced " + files.length + " frames");
    return [[0, ms]];
  }
  const frames = files.map((_, i) => [i, clipFrame(i, fps)]);
  if (frames.at(-1)[1] > 15000) throw Error("Clip " + role + " is longer than 15 seconds");
  return frames;
}

function copyPng(source, out, entry, label, expected) {
  const path = sourceFile(source, entry, label);
  if (extname(path).toLowerCase() !== ".png") throw Error(label + " must be a PNG");
  const size = pngSize(path);
  if (expected && (size.width !== expected.width || size.height !== expected.height))
    throw Error(label + " must be " + expected.width + "x" + expected.height);
  return path;
}

// Validate the same timeline that the jukebox uses for its in-place crossfades.
// The fourth take in the last group has its own tempo and can differ in length.
export function validateMusicDurations(tracks) {
  if (!tracks.length) return;
  const durations = new Map(tracks.map(({ name, ms }) => [name, ms]));
  for (const prefix of ["bgm020-", "bgm030-", "bgm040-", "bgm050-", "bgm060_", "bgm0"]) {
    const keys = (prefix === "bgm0" ? ["70", "80", "90"] : ["1", "2", "4"]).map((n) => prefix + n);
    if (!keys.every((k) => durations.has(k) && durations.get(k) === durations.get(keys[0])))
      throw Error(
        "Music layers must have equal lengths (ms): " +
          keys.map((k) => k + "=" + durations.get(k)).join(", "),
      );
  }
}

export function captionData(text, voices) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (
    data?.version !== 1 ||
    data.language !== "zh-Hans" ||
    !data.lines ||
    typeof data.lines !== "object" ||
    Array.isArray(data.lines)
  )
    throw Error("Expected a version 1 zh-Hans captions file with a lines map");
  const names = new Set(voices.map((v) => v?.name));
  for (const [name, value] of Object.entries(data.lines)) {
    if (!names.has(name)) throw Error("Caption has no matching voice name: " + name);
    if (typeof value !== "string" || !value.trim() || value.length > 80 || /[<>\x00-\x1f]/.test(value))
      throw Error("Caption " + name + " must be plain text on one line (1-80 characters, no angle brackets)");
  }
  const encoded = JSON.stringify(data);
  if (encoded.length > 256 * 1024) throw Error("Captions are too long for the game");
  return encoded;
}

async function buildAudio(ff, source, out, performance) {
  const effects = performance.effects,
    music = performance.music,
    list = performance.voices ?? [];
  for (const [key, values, keys] of [
    ["effects", effects, effectSlots],
    ["music", music, musicSlots],
  ]) {
    if (values === undefined) continue;
    if (!values || typeof values !== "object" || Array.isArray(values))
      throw Error("performance." + key + " must be a map");
    const missing = keys.filter((k) => typeof values[k] !== "string");
    const extra = Object.keys(values).filter((k) => !keys.includes(k));
    if (missing.length || extra.length)
      throw Error(
        "performance." +
          key +
          " needs a complete set, or omit this field. Missing: " +
          missing.join(", ") +
          ". Unknown: " +
          extra.join(", "),
      );
  }
  if (!Array.isArray(list) || list.length > 10000)
    throw Error("performance.voices must be an array of up to 10000 entries");
  const names = new Set(),
    voices = [];
  for (const v of list) {
    if (
      !v ||
      typeof v !== "object" ||
      typeof v.name !== "string" ||
      !voicePattern.test(v.name) ||
      names.has(v.name) ||
      !Array.isArray(v.roles) ||
      !v.roles.length ||
      v.roles.length > 12 ||
      v.roles.some((r) => typeof r !== "string" || !rolePattern.test(r) || !voiceRoles.includes(r)) ||
      new Set(v.roles).size !== v.roles.length ||
      !Number.isInteger(v.phase ?? 999) ||
      !validPhase.has(v.phase ?? 999)
    )
      throw Error("Invalid voice entry " + (v?.name ?? voices.length) + ". Check the name, roles and phase.");
    names.add(v.name);
    voices.push({ ...v, phase: v.phase ?? 999, path: sourceFile(source, v.file, "voice " + v.name) });
  }
  if (performance.captions != null) {
    if (!performance.stand) throw Error("performance.captions requires performance.stand");
    const path = sourceFile(source, performance.captions, "captions", 1024 * 1024);
    const encoded = captionData(readFileSync(path, "utf8"), voices);
    writeFileSync(join(out, "captions.zh-Hans.json"), encoded, { flag: "wx" });
  }
  if (!music && !effects && !voices.length) return { effects: [], music: [], voices: [] };
  const bank = openSoundPak(join(out, "theme.pending"));
  try {
    const musicOut = [];
    for (let i = 0; music && i < musicSlots.length; i += 4) {
      const chunk = musicSlots.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map((name) => encodeWave(ff, sourceFile(source, music[name], "music " + name), true)),
      );
      for (const [j, name] of chunk.entries())
        musicOut.push({ name, ms: bank.push("FSM" + pad(i + j, 4), waves[j]) });
    }
    validateMusicDurations(musicOut);
    const effectsOut = [];
    for (let i = 0; effects && i < effectSlots.length; i += 4) {
      const chunk = effectSlots.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map((name) => encodeWave(ff, sourceFile(source, effects[name], "effect " + name), false)),
      );
      for (const [j, name] of chunk.entries())
        effectsOut.push({ name, ms: bank.push("FSX" + pad(i + j, 4), waves[j]) });
    }
    for (const { name, ms } of [...musicOut, ...effectsOut])
      if (ms < 25 || ms > 300000) throw Error("Expected 25-300000 ms for " + name);
    for (let i = 0; i < voices.length; i += 4) {
      const chunk = voices.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map(async (v) => ({
          ogg: await encodeWave(ff, v.path, false),
          speech: voiceEnvelope(ff, v.path),
        })),
      );
      for (const [j, v] of chunk.entries()) {
        const ms = bank.push("FSV" + pad(i + j, 4), waves[j].ogg);
        if (ms < 25 || ms > 300000 || Math.abs(waves[j].speech.length * 80 - ms) > 80)
          throw Error("Voice duration/envelope mismatch for " + v.name);
        if (!Number.isInteger(ms)) throw Error("Invalid voice duration for " + v.name);
        voices[i + j] = { name: v.name, ms, roles: v.roles, phase: v.phase, speech: waves[j].speech };
      }
    }
    bank.finish();
    return { effects: effectsOut, music: musicOut, voices };
  } finally {
    bank.close();
  }
}

async function buildDuel(ff, source, out, duel) {
  if (!duel) return;
  const { cards, sounds } = duel;
  const expected = ["back", ...cardIds.flatMap((id) => [1, 2, 3, 4].map((n) => id + "-" + n))];
  if (
    !cards ||
    typeof cards !== "object" ||
    Array.isArray(cards) ||
    Object.keys(cards).length !== expected.length ||
    !expected.every((k) => typeof cards[k] === "string") ||
    Object.keys(cards).some((k) => !cardKey.test(k))
  )
    throw Error("The full duel card map must contain every card face and back");
  if (
    !sounds ||
    typeof sounds !== "object" ||
    Array.isArray(sounds) ||
    Object.keys(sounds).length !== duelSounds.length ||
    !duelSounds.every((k) => typeof sounds[k] === "string")
  )
    throw Error("The full duel sound map must contain every required role");
  for (const key of expected) {
    const file = copyPng(source, out, cards[key], "card " + key);
    copyFileSync(file, join(out, "card-" + key + ".png"));
  }
  const bank = openSoundPak(join(out, "duel.pending"));
  const records = [];
  try {
    for (let i = 0; i < duelSounds.length; i += 4) {
      const chunk = duelSounds.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map((name) => encodeWave(ff, sourceFile(source, sounds[name], "duel sound " + name), false)),
      );
      for (const [j, name] of chunk.entries()) {
        const ms = bank.push("FSX" + pad(100 + i + j, 4), waves[j]);
        if (ms < 1 || ms > 30000) throw Error("Expected 1-30000 ms for " + name);
        records.push([name, ms]);
      }
    }
    bank.finish();
  } finally {
    bank.close();
  }
  writeFileSync(join(out, "duel.json"), JSON.stringify({ version: 1, faces: 49, effects: records }), {
    flag: "wx",
  });
}

export async function buildShow(source, out, ff) {
  const manifest = readManifest(source),
    performance = manifest.performance;
  if (!performance || typeof performance !== "object" || Array.isArray(performance))
    throw Error("performance must be an object");
  const fps = performance.fps ?? 24;
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw Error("performance.fps must be 1-30");
  if (!performance.clips || typeof performance.clips !== "object" || Array.isArray(performance.clips))
    throw Error("performance.clips map is required");
  const given = Object.keys(performance.clips);
  const unknown = given.filter((role) => !clipSlots.includes(role));
  if (unknown.length) throw Error("Unknown clip role: " + unknown.join(", "));
  const fallback = performance.fallbackClip;
  if (fallback !== undefined && (typeof fallback !== "string" || !given.includes(fallback)))
    throw Error("performance.fallbackClip must name an entry in performance.clips");
  if (fallback === undefined && given.length !== clipSlots.length)
    throw Error(
      "Missing clips (or declare performance.fallbackClip): " +
        clipSlots.filter((role) => !given.includes(role)).join(", "),
    );
  const clips = {};
  console.log("Converting " + given.length + " clips...");
  for (const role of given) {
    clips[role] = convertClip(ff, source, out, role, performance.clips[role], fps);
    if (Object.keys(clips).length % 12 === 0)
      console.log("Clip " + Object.keys(clips).length + "/" + given.length);
  }
  const lipRoles = [];
  if (performance.mouth != null) {
    if (typeof performance.mouth !== "object" || Array.isArray(performance.mouth))
      throw Error("performance.mouth must map clip roles to three PNG files");
    for (const role of Object.keys(performance.mouth)) {
      if (!given.includes(role)) throw Error("Mouth role must have a matching clip: " + role);
      const files = performance.mouth[role];
      if (!Array.isArray(files) || files.length !== 3)
        throw Error("Mouth role " + role + " needs shape files 0, 1 and 2");
      for (const [i, file] of files.entries()) {
        const path = copyPng(source, out, file, "mouth " + role + "-" + i, { width: 854, height: 480 });
        copyFileSync(path, join(out, "mouth-" + role + "-" + i + ".png"));
      }
      lipRoles.push(role);
    }
  }
  let stand = false,
    radio = false;
  if (performance.stand != null) {
    const path = copyPng(source, out, performance.stand, "stand", { width: 618, height: 1200 });
    copyFileSync(path, join(out, "stand.png"));
    stand = true;
  }
  if (performance.radio != null) {
    if (!stand) throw Error("performance.radio requires performance.stand");
    const path = copyPng(source, out, performance.radio, "radio", { width: 256, height: 256 });
    copyFileSync(path, join(out, "radio.png"));
    radio = true;
  }
  console.log("Preparing audio...");
  const audio = await buildAudio(ff, source, out, performance);
  console.log("Preparing duel assets...");
  await buildDuel(ff, source, out, performance.duel);
  const show = {
    version: 2,
    clips,
    voices: audio.voices,
    effects: audio.effects,
    music: audio.music,
    stand,
    radio,
  };
  if (fallback !== undefined) show.fallbackClip = fallback;
  if (lipRoles.length) show.lipRoles = lipRoles;
  const encoded = JSON.stringify(show);
  if (encoded.length > 4000000)
    throw Error("Theme index is too long. Reduce total voice duration or animation frames.");
  writeFileSync(join(out, "show.json"), encoded, { flag: "wx" });
  console.log(
    "Theme: " +
      given.length +
      " clips, " +
      audio.voices.length +
      " voices, " +
      audio.music.length +
      " music, " +
      audio.effects.length +
      " effects",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 5) throw Error("Expected source, new set folder and FFmpeg path");
  await buildShow(process.argv[2], process.argv[3], process.argv[4]);
}
