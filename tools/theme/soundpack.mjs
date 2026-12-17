// Author an independent local audio PAK from supplied audio files. No game
// archive is modified. The 917-byte schema was cooked from a test tone by
// UE 4.27.2 and contains only the package header and non-streaming metadata.
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";
import { readFileSync, openSync, writeSync, closeSync, lstatSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
const schema = readFileSync(new URL("./SoundWave.header", import.meta.url));
const hash = (data, type = "sha1") => createHash(type).update(data).digest();
if (
  hash(schema, "sha256").toString("hex") !==
  "a1f6bd8a8dc25c82f4af0c6be4ee5a935e8cf66b27ca2d5f1e4a5bbb680694fc"
)
  throw Error("Wrong SoundWave schema");
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
};
const string = (s) => Buffer.concat([u32(s.length + 1), Buffer.from(s + "\0", "ascii")]);
const table = Array.from({ length: 256 }, (_, i) => {
  let a = i << 24;
  for (let k = 0; k < 8; k++) a = (a << 1) ^ (a < 0 ? 0x04c11db7 : 0);
  return a;
});
// UE4 serializes both the legacy uppercase ANSI hash and the case-sensitive
// CRC of the four-byte character stream for each name in the table.
function replaceName(bytes, offset, name) {
  if (bytes.readUInt32LE(offset - 4) !== name.length + 1) throw Error("Bad sound name length");
  bytes.write(name, offset, "ascii");
  let old = 0;
  for (const c of name.toUpperCase()) old = (old >>> 8) ^ table[(old ^ c.charCodeAt(0)) & 255];
  const sum = crc32(
    Buffer.from(
      name
        .split("")
        .map((x) => x + "\0\0\0")
        .join(""),
      "ascii",
    ),
  );
  const end = offset + name.length + 1;
  bytes.writeUInt16LE(old & 65535, end);
  bytes.writeUInt16LE(sum & 65535, end + 2);
}
export function wave(name, ogg) {
  if (!/^FS[VMX][0-9]{4}$/.test(name)) throw Error("Unknown sound key");
  const channels = ogg[39];
  let offset = 0,
    count = 0,
    ended = false;
  if (
    ogg.toString("ascii", 29, 35) !== "vorbis" ||
    ogg.readUInt32LE(40) !== 48000 ||
    channels !== (name[2] === "M" ? 2 : 1)
  )
    throw Error("Expected 48 kHz Vorbis");
  while (offset < ogg.length) {
    if (ended || ogg.toString("ascii", offset, offset + 4) !== "OggS") throw Error("Damaged Ogg page");
    ended = !!(ogg[offset + 5] & 4);
    count = Number(ogg.readBigInt64LE(offset + 6));
    const n = ogg[offset + 26];
    let next = offset + 27 + n;
    for (let k = 0; k < n; k++) next += ogg[offset + 27 + k];
    offset = next;
  }
  if (!ended || offset !== ogg.length || count < 1 || count > 48000 * 300)
    throw Error("Invalid Ogg duration");
  const head = Buffer.from(schema),
    tag = hash(Buffer.concat([Buffer.from(name), ogg]), "sha256");
  const meta = head.subarray(0, 753),
    body = head.subarray(753);
  replaceName(meta, 217, "/Game/FurnaceSound/" + name);
  replaceName(meta, 383, name);
  tag.copy(meta, 113, 0, 16);
  tag.copy(meta, 177, 16, 20);
  const length = body.length + ogg.length + 16;
  meta.writeBigInt64LE(BigInt(meta.length + length), 189);
  meta.writeBigInt64LE(BigInt(length), 661);
  body.writeUInt32LE(channels, 25);
  body.writeFloatLE(count / 48000, 83);
  body.writeFloatLE(count, 112);
  body.writeUInt32LE(ogg.length, 148);
  body.writeUInt32LE(ogg.length, 152);
  return {
    meta,
    data: Buffer.concat([body, ogg, tag.subarray(16), meta.subarray(0, 4)]),
    ms: Math.round(count / 48),
  };
}
// Uncompressed UE4 v7 entries. Vorbis is already compressed. Offsets in
// the file headers are zero; directory entries store the absolute offset.
export function openSoundPak(path) {
  const fd = openSync(path, "wx");
  let mark = 0;
  const entries = [];
  const seen = new Set();
  function append(b) {
    for (let p = 0; p < b.length; ) {
      const n = writeSync(fd, b, p, b.length - p);
      if (!n) throw Error("Short write");
      p += n;
    }
    mark += b.length;
  }
  function add(file, data) {
    const size = u64(data.length);
    const entry = Buffer.concat([size, size, u32(0), hash(data), Buffer.alloc(5)]);
    entries.push(string(file), u64(mark), entry);
    append(u64(0));
    append(entry);
    append(data);
  }
  return {
    push(name, ogg) {
      if (seen.has(name)) throw Error("Duplicate sound");
      seen.add(name);
      const item = wave(name, ogg);
      add(name + ".uasset", item.meta);
      add(name + ".uexp", item.data);
      return item.ms;
    },
    finish() {
      const directory = Buffer.concat([
        string("../../../FSD/Content/FurnaceSound/"),
        u32(seen.size * 2),
        ...entries,
      ]);
      const end = Buffer.concat([
        Buffer.alloc(17),
        u32(0x5a6f12e1),
        u32(7),
        u64(mark),
        u64(directory.length),
        hash(directory),
      ]);
      append(directory);
      append(end);
    },
    close() {
      closeSync(fd);
    },
  };
}
export function checkFile(file) {
  const s = lstatSync(file);
  if (!s.isFile() || s.isSymbolicLink() || s.size < 32 || s.size > 100 * 1024 * 1024)
    throw Error("Check media file: " + file);
  return file;
}
export async function encodeWave(ff, file, stereo = false) {
  const r = await run(
    ff,
    [
      "-nostdin",
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-i",
      checkFile(file),
      "-map",
      "0:a:0",
      "-vn",
      "-sn",
      "-map_metadata",
      "-1",
      "-ar",
      "48000",
      "-ac",
      stereo ? "2" : "1",
      "-threads",
      "1",
      "-c:a",
      "libvorbis",
      "-q:a",
      stereo ? "5" : "4",
      "-f",
      "ogg",
      "pipe:1",
    ],
    { encoding: "buffer", windowsHide: true, maxBuffer: 24 * 1024 * 1024 },
  );
  return r.stdout;
}
