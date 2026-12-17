// Build a complete local theme from a generic Theme Pack. The pack manifest
// maps the package's own media files to semantic roles. No archive or external
// game is read here; the author supplies every asset.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, copyFileSync, lstatSync } from "node:fs";
import { join, resolve, isAbsolute, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { openSoundPak, encodeWave } from "./soundpack.mjs";
import { clips as clipSlots, effects as effectSlots, music as musicSlots, cardIds, duelSounds, voiceRoles } from "./ShowSlots.mjs";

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
  if (!samples?.length || rate !== 48000 || ![1, 2].includes(channels) || samples.length % (2 * channels))
    throw Error("Unrecognized speech format");
  const width = 3840 * channels,
    powers = [];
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

function readManifest(source) {
  const file = join(source, "theme-pack.json");
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw Error("Theme Pack requires theme-pack.json");
  }
  const manifest = JSON.parse(text);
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
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 32 || stat.size > max)
    throw Error("Invalid media file for " + label);
  return file;
}

function pngSize(file) {
  const b = readFileSync(file);
  if (
    b.length < 26 ||
    b.readUInt32BE(0) !== 0x89504e47 ||
    b.readUInt32BE(4) !== 0x0d0a1a0a ||
    b[25] !== 6
  )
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
    "fps=" +
    fps +
    ",scale=854:480:force_original_aspect_ratio=decrease:flags=area,format=rgba,pad=854:480:(ow-iw)/2:(oh-ih)/2:color=0x00000000";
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

async function buildAudio(ff, source, out, performance) {
  const effects = performance.effects,
    music = performance.music,
    list = performance.voices ?? [];
  if (!effects || typeof effects !== "object" || Array.isArray(effects) || !music || typeof music !== "object" || Array.isArray(music))
    throw Error("performance.effects and performance.music maps are required");
  if (
    Object.keys(effects).length !== effectSlots.length ||
    !effectSlots.every((k) => typeof effects[k] === "string") ||
    Object.keys(music).length !== musicSlots.length ||
    !musicSlots.every((k) => typeof music[k] === "string")
  )
    throw Error("The full audio map must contain every required effect and music slot");
  if (!Array.isArray(list)) throw Error("performance.voices must be an array");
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
      throw Error("Invalid voice entry");
    names.add(v.name);
    voices.push({ ...v, phase: v.phase ?? 999, path: sourceFile(source, v.file, "voice " + v.name) });
  }
  const bank = openSoundPak(join(out, "theme.pending"));
  try {
    const musicOut = [];
    for (let i = 0; i < musicSlots.length; i += 4) {
      const chunk = musicSlots.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map((name) => encodeWave(ff, sourceFile(source, music[name], "music " + name), true)),
      );
      for (const [j, name] of chunk.entries()) musicOut.push({ name, ms: bank.push("FSM" + pad(i + j, 4), waves[j]) });
    }
    const effectsOut = [];
    for (let i = 0; i < effectSlots.length; i += 4) {
      const chunk = effectSlots.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map((name) => encodeWave(ff, sourceFile(source, effects[name], "effect " + name), false)),
      );
      for (const [j, name] of chunk.entries()) effectsOut.push({ name, ms: bank.push("FSX" + pad(i + j, 4), waves[j]) });
    }
    for (let i = 0; i < voices.length; i += 4) {
      const chunk = voices.slice(i, i + 4);
      const waves = await Promise.all(
        chunk.map(async (v) => ({
          ogg: await encodeWave(ff, v.path, false),
          speech: articulation(readFileSync(v.path)),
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
  if (!sounds || typeof sounds !== "object" || Array.isArray(sounds) || Object.keys(sounds).length !== duelSounds.length || !duelSounds.every((k) => typeof sounds[k] === "string"))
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
        records.push([name, bank.push("FSX" + pad(100 + i + j, 4), waves[j])]);
      }
    }
    bank.finish();
  } finally {
    bank.close();
  }
  writeFileSync(join(out, "duel.json"), JSON.stringify({ version: 1, faces: 49, effects: records }), { flag: "wx" });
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
  if (
    Object.keys(performance.clips).length !== clipSlots.length ||
    !clipSlots.every((role) => Object.hasOwn(performance.clips, role))
  )
    throw Error("The full performance clip map must contain every required role");
  const clips = {};
  console.log("Converting " + clipSlots.length + " clips...");
  for (const role of clipSlots) {
    clips[role] = convertClip(ff, source, out, role, performance.clips[role], fps);
    if (Object.keys(clips).length % 12 === 0) console.log("Clip " + Object.keys(clips).length + "/" + clipSlots.length);
  }
  const lipRoles = [];
  if (performance.mouth != null) {
    if (typeof performance.mouth !== "object" || Array.isArray(performance.mouth))
      throw Error("performance.mouth must map clip roles to three PNG files");
    for (const role of Object.keys(performance.mouth)) {
      if (!clipSlots.includes(role)) throw Error("Unknown mouth role " + role);
      const files = performance.mouth[role];
      if (!Array.isArray(files) || files.length !== 3) throw Error("Mouth role " + role + " needs shape files 0, 1 and 2");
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
  if (performance.captions != null) {
    const path = sourceFile(source, performance.captions, "captions");
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (data?.version !== 1 || data.language !== "zh-Hans" || !data.lines || Array.isArray(data.lines))
      throw Error("Invalid captions file");
    copyFileSync(path, join(out, "captions.zh-Hans.json"));
  }
  console.log("Preparing audio...");
  const audio = await buildAudio(ff, source, out, performance);
  console.log("Preparing duel assets...");
  await buildDuel(ff, source, out, performance.duel);
  const show = { version: 2, clips, voices: audio.voices, effects: audio.effects, music: audio.music, stand };
  if (lipRoles.length) show.lipRoles = lipRoles;
  writeFileSync(join(out, "show.json"), JSON.stringify(show), { flag: "wx" });
  console.log(
    "Theme: " + clipSlots.length + " clips, " + audio.voices.length + " voices, " + audio.music.length + " music, " + audio.effects.length + " effects",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 5) throw Error("Expected source, new set folder and FFmpeg path");
  await buildShow(process.argv[2], process.argv[3], process.argv[4]);
}
