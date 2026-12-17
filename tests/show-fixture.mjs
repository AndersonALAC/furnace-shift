// Synthetic labels and durations, so clean-room test runs need no media.
import { parseShow } from "../js/show.js";
import { clips, effects, music, voiceRoles } from "../tools/theme/ShowSlots.mjs";

const frames = [
  [0, 100],
  [8, 350],
  [16, 720],
];
const lipRoles = [
  "STANDBY_A_TYPEA_01",
  "STANDBY_A_TYPEA_02",
  "STANDBY_A_TYPEA_03",
  "STANDBY_A_TYPEA_04",
  "STANDBY_A_TYPEA_05",
  "STANDBY_A_TYPEA_06",
  "STANDBY_A_TYPEA_08",
  "STANDBY_A_TYPEA_09",
  "STANDBY_A_TYPEA_10",
  "STANDBY_A_TYPEA_13",
];

function voices() {
  return voiceRoles.flatMap((role) => {
    const count = role === "talk" ? 4 : 1;
    return Array.from({ length: count }, (_, i) => ({
      name: `${role}-${i}`,
      ms: 480,
      roles: [role],
      phase: 999,
      speech: "012100",
    }));
  });
}

export function manifest() {
  return {
    version: 2,
    clips: Object.fromEntries(clips.map((name) => [name, frames.map(([no, end]) => [no, end])])),
    voices: voices(),
    effects: effects.map((name) => ({ name, ms: 500 })),
    music: music.map((name) => ({ name, ms: 12000 })),
    lipRoles,
    stand: false,
  };
}
export const show = () => parseShow(JSON.stringify(manifest()));
