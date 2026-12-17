import { padCenters } from "./controls.js";

export const shuffleMs = 2950;
const clamp = (n) => Math.min(1, Math.max(0, n));
const smooth = (n) => n * n * (3 - 2 * n);

// The motion knows only the three display slots, never the shuffled deal.
// The returning cup takes the front lane. Each orbit ends at a pad, so
// pausing, low FPS and reopening a paid table cannot change the outcome.
export function shufflePose(index, elapsed, reverse = false) {
  const t = clamp(elapsed / shuffleMs);
  const lift = smooth(clamp(t / 0.19)) * smooth(clamp((0.96 - t) / 0.16));
  const sweep = 3 * clamp((t - 0.17) / 0.63);
  const pass = Math.min(2, Math.floor(sweep));
  const u = smooth(sweep - pass),
    bow = Math.sin(Math.PI * u);
  const dir = reverse ? -1 : 1;
  const from = (index + pass * dir + 3) % 3;
  const to = (from + dir + 3) % 3;
  const front = Math.abs(to - from) === 2;
  const end = clamp((t - 0.96) / 0.04);
  return {
    x: padCenters[from] * (1 - u) + padCenters[to] * u,
    y: (front ? -23 : 14) * bow,
    z: lift * 27 + bow * (front ? 14 : 5) + 3.2 * end * (1 - end),
    yaw: -90 + dir * 360 * (pass + u),
    roll: dir * (front ? -7 : 5) * bow,
    concealed: t >= 0.13,
  };
}

export function surfaceHeight(elapsed) {
  const t = clamp(elapsed / 420);
  return -25 * (1 - smooth(clamp(t / 0.78))) + 1.5 * Math.sin(Math.PI * clamp((t - 0.65) / 0.35));
}
