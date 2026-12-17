import {
  padCenters,
  boardCenter,
  guestCenter,
  cardCount,
  cardWidth,
  cardHeight,
  cardDepth,
  tipWidth,
  tipHeight,
} from "../js/controls.js";
// The ink and the blackened brass housing share the same score plane.
const tau = Math.PI * 2;
export const models = {};
let mesh;
function start(name) {
  mesh = models[name] = [];
}
const add = (a, b) => a.map((v, i) => v + b[i]);
const mul = (a, k) => a.map((v) => v * k);
const sub = (a, b) => add(a, mul(b, -1));
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const norm = (a) => mul(a, 1 / Math.hypot(...a));
const tri = (a, b, c, col) => mesh.push([col, ...[...a, ...b, ...c].map((v) => Math.round(v * 1000) / 1000)]);
const quad = (a, b, c, d, col) => {
  tri(a, b, c, col);
  tri(a, c, d, col);
};
function prism(a, b, r, R, c, n = 12, caps = true) {
  const z = norm(sub(b, a)),
    x = norm(cross(Math.abs(z[2]) > 0.97 ? [0, 1, 0] : [0, 0, 1], z)),
    y = cross(z, x);
  function v(i) {
    const t = ((i + 0.5) * tau) / n;
    return add(mul(x, Math.cos(t)), mul(y, Math.sin(t)));
  }
  for (let j = 0; j < n; j++) {
    const p = v(j),
      q = v(j + 1),
      u = add(a, mul(p, r)),
      v0 = add(a, mul(q, r)),
      w = add(b, mul(q, R)),
      t = add(b, mul(p, R));
    quad(u, v0, w, t, c);
    if (caps) {
      tri(a, v0, u, c);
      tri(b, t, w, c);
    }
  }
}
function disk(x, y, z, r, h, c, n = 12, R = r) {
  prism([x, y, z], [x, y - h, z], r, R, c, n);
}
function box(x, y, z, w, d, h, c, b = 0, tilt = 0, spin = 0) {
  b = Math.min(b, w * 0.499, h * 0.499);
  const face = b
    ? [
        [b, 0],
        [w - b, 0],
        [w, b],
        [w, h - b],
        [w - b, h],
        [b, h],
        [0, h - b],
        [0, b],
      ]
    : [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ];
  const vert = ([i, k], j) => {
    const a = i - w * 0.5,
      f = k - h * 0.5;
    const r = a * Math.cos(tilt) - f * Math.sin(tilt),
      s = a * Math.sin(tilt) + f * Math.cos(tilt);
    return [x + r * Math.cos(spin) - j * Math.sin(spin), y + r * Math.sin(spin) + j * Math.cos(spin), z + s];
  };
  const l = face.map((v) => vert(v, -d / 2)),
    r = face.map((v) => vert(v, d / 2));
  for (let j = 0; j < face.length; j++) {
    const k = (j + 1) % face.length;
    quad(l[j], r[j], r[k], l[k], c);
    if (j && k) {
      tri(l[0], l[j], l[k], c);
      tri(r[0], r[k], r[j], c);
    }
  }
}

const ebony = "110d13",
  plum = "23141f",
  shade = "140e17",
  brass = "734933",
  edge = "3d2730";
start("Board");
// A narrow stem and a folded handle leave a dark silhouette around the two columns.
box(0, 0.8, 1.1, 22, 8, 2.1, ebony, 0.75);
box(0, 0.6, 2, 18.5, 6.4, 1.1, edge, 0.46);
box(0, 0.4, 7, 5.4, 4.5, 10, shade, 0.6);
box(0, 0.5, 9.6, 13, 5, 2.75, ebony, 0.86);
for (const side of [-1, 1]) {
  const k = side;
  box(k * 7.5, 1, 58.3, 2.1, 2, 7.2, ebony, 0.3);
  box(k * 5.65, 1, 61.7, 5.9, 2.1, 2.1, ebony, 0.49, -k * 0.43);
  box(k * 7.5, -0.3, 56.4, 3.5, 2.5, 1.4, edge, 0.13);
}
box(0, 1, 62.85, 7.5, 2.1, 2.07, ebony, 0.28);
box(0, 0.3, 34, 46, 5, 47.6, shade, 1.4);
box(0, -1.94, 34, 45.5, 1.3, 46.9, edge, 0.85);
box(0, -2.88, 34, 44.8, 1.1, 46.2, ebony, 0.46);
box(0, -3.37, 34, 43.3, 0.22, 45.45, "090609", 0.18);
for (const k of [-1, 1]) {
  // Side channels hold the two coloured gauges. Only the tiny glass endcaps glow.
  box(k * 22.18, -1.5, 34, 1.9, 3, 43, plum, 0.6);
  box(k * 22.1, -3.03, 34, 0.59, 0.23, 39, edge, 0.19);
  box(k * 22.14, 0.12, 34, 1.8, 1.5, 41, ebony, 0.5);
  for (const v of [-1, 1]) {
    box(k * 21.56, -3.2, 34 + v * 21.3, 1.96, 0.78, 1.9, edge, 0.24);
    disk(k * 21.5, -3.59, 34 + v * 21.3, 0.34, 0.14, brass, 7);
    box(k * 19.19, -3.53, 34 + v * 17.18, 2.47, 0.14, 0.26, k === -1 ? "!633044" : "!205047", 0.025);
  }
  box(k * 11.55, 3.11, 34, 18.21, 0.95, 44.2, ebony, 0.5);
}
start("Card");
// A straight, paper-thin portrait rectangle. No metal tabs, captions or lip.
box(0, 0, 0, cardWidth, 0.28, cardHeight, ebony, 0.14);
box(0, -0.13, 0, cardWidth - 0.055, 0.09, cardHeight - 0.055, "4b3036", 0.11);
box(0, -0.17, 0, cardWidth - 0.17, 0.055, cardHeight - 0.17, "120b10", 0.085);
const yaw = (24 * Math.PI) / 180;
export const fixture = {
  Board: [boardCenter[0] + 3.68 * Math.sin(yaw), boardCenter[1] + 3.68 * Math.cos(yaw), 0],
};
export const screens = {
  Guest: [...guestCenter, 30, 30],
  Score: [...boardCenter, 41, 45],
  Tip: [0, -76, 0, tipWidth, tipHeight],
  DuelMenu: [0, -76, 0, 94, 41],
};
for (let i = 0; i < 3; i++) screens["Tag" + i] = [padCenters[i], 0, 38, 20, 18];
for (let i = 0; i < cardCount; i++) {
  // All six start hidden. JS seats the visible subset at the player's side of the counter.
  fixture["Card" + i] = [0, -73, -4];
  screens["CardFace" + i] = [0, -cardDepth, 0, 16, 28.3];
}
