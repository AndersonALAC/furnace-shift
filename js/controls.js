// Bar-local centimetres. X goes right, Y goes into the bar, Z goes up.
export const padCenters = [-75, -25, 25];
export const boardCenter = [82, 12, 34];
export const tillBase = [73, -7, 0];
export const jarCenter = [-159, -1, 13];
export const guestCenter = [-5, 57, 41];
export const cardCount = 6,
  cardWidth = 16.4,
  cardHeight = 29,
  cardDepth = 0.23;
export const tipWidth = 36,
  tipHeight = 12.6;
export const liftMs = 160;
export const castMs = 340;
const rad = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a, b, d) => [a[0] + b[0] * d, a[1] + b[1] * d, a[2] + b[2] * d];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export function facePlayer(bar, eye) {
  const x = eye.X - bar.X - guestCenter[0],
    y = eye.Y - bar.Y + guestCenter[1],
    z = eye.Z - bar.Z - guestCenter[2];
  return { Yaw: Math.atan2(y, x) / rad, Pitch: Math.atan2(z, Math.hypot(x, y)) / rad, Roll: 0 };
}
export const localEye = (bar, eye) => [eye.X - bar.X, bar.Y - eye.Y, eye.Z - bar.Z];
// The stock DanceSphere has a 480 cm radius. Test its whole footprint,
// including the rear of the jukebox, plus the walkway to the counter.
// Leave a little room for camera bob and for jumping on the dance floor.
export const floorEdge = (bar, eye) => Math.hypot(eye.X - bar.X - 38, eye.Y - bar.Y - 829) - 492;
export function inPlayArea(bar, eye) {
  const x = eye.X - bar.X,
    y = eye.Y - bar.Y;
  if (Math.abs(eye.Z - bar.Z) > 165 || y < -16) return false;
  return (Math.abs(x) <= 335 && y <= 829) || floorEdge(bar, eye) <= 0;
}
// When walking away, leave the hand at the counter. Blend just outside
// arm's reach so the card's visual and pick geometry agree at every seat.
export function tableView(bar, eye) {
  const distance = Math.hypot(eye.X - bar.X, eye.Y - bar.Y);
  if (distance <= 265) return eye;
  const t = clamp((distance - 265) / 70, 0, 1),
    u = t * t * (3 - 2 * t);
  return {
    X: eye.X + (bar.X - eye.X) * u,
    Y: eye.Y + (bar.Y + 173 - eye.Y) * u,
    Z: eye.Z + (bar.Z + 46 - eye.Z) * u,
  };
}
// The fan follows the player's standing position, never their look direction.
// Its normal points to the eye. Cards share a plane and overlap like real paper.
export function handPlane(bar, eye) {
  const pos = localEye(bar, eye);
  const dx = -6 - pos[0],
    dy = Math.max(22, -pos[1]);
  const dist = Math.max(32, Math.hypot(dx, dy));
  const yaw = Math.atan2(dx, dy);
  const pitch = clamp(Math.atan2(pos[2], dist) + 14.4 * rad, 14 * rad, 56 * rad);
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    sp = Math.sin(pitch),
    cp = Math.cos(pitch);
  const right = [c, -s, 0],
    up = [s * sp, c * sp, cp],
    normal = [-s * cp, -c * cp, sp];
  // Keep the far corner in front of the counter lip even for an oblique seat.
  const reach = clamp(
    Math.min(dist * 0.53, (dy - 51) / Math.max(0.32, c + Math.abs(s) * 0.42 + sp * 0.18)),
    19,
    115,
  );
  const depth = reach / cp,
    // Constant angle at the eye, including when stepping up to the counter.
    scale = depth / 96;
  const origin = plus(pos, normal, -depth);
  const point = (x, y, z) => plus(plus(plus(origin, right, scale * x), up, scale * y), normal, scale * z);
  return { origin, right, up, normal, point, scale, pitch: pitch / rad, yaw: yaw / rad };
}
export function handPoses(plane, hand, lifts = []) {
  const count = hand.filter(Boolean).length;
  const spacing = 11.9;
  let index = 0;
  return hand.map((card, i) => {
    if (!card) return null;
    const j = index++,
      offset = j - (count - 1) / 2;
    // An armed card stays out of the fan while the player aims at a mug.
    // Use this pose for hit testing too, even after leaving the card.
    const amount = (card.chosen ? 0.8 : 0) + clamp(lifts[i] || 0, 0, 1) * (card.chosen ? 0.2 : 1);
    const roll = -offset * 7.8 * (1 - amount * 0.86);
    const a = roll * rad,
      c = Math.cos(a),
      s = Math.sin(a);
    const right = plane.right.map((n, k) => c * n + s * plane.up[k]);
    const up = plane.up.map((n, k) => c * n - s * plane.right[k]);
    const owned = card.chosen || card.fresh;
    const x = offset * spacing,
      y = 1.35 - 0.78 * offset ** 2 + (owned ? 1.65 : 0) + amount * 6;
    const z = j * 0.44 + amount * 4.4;
    const center = plane.point(x, y, z);
    const scale = plane.scale * (1 + amount * 0.13 + (card.chosen ? 0.045 : 0));
    return {
      i,
      halfSpan: (count - 1) * spacing * 0.5,
      center,
      right,
      up,
      normal: plane.normal,
      pitch: plane.pitch,
      yaw: plane.yaw,
      roll,
      scale,
      x,
      y,
      z,
    };
  });
}
// The spent card has already left the hand and has no hit area. Move its
// visual from the actual lifted pose into the selected glass. Untargeted
// effects turn up over the middle of the table instead.
export function castPose(plane, cast, now) {
  const t = clamp((now - cast.at) / castMs, 0, 1);
  const u = t * t * (3 - 2 * t),
    arc = 4 * t * (1 - t);
  const { from, target } = cast;
  const start = plane.point(from.x, from.y, from.z);
  const end = target >= 0 ? [padCenters[target], 0, 15] : plane.point(0, 26, -14);
  const center = start.map((v, k) => v + (end[k] - v) * u + plane.up[k] * (7 * plane.scale * arc));
  return {
    center,
    yaw: plane.yaw,
    pitch: plane.pitch - 17 * u,
    roll: from.roll * (1 - u) + (from.x > 0 ? -14 : 14) * arc,
    scale: from.scale * (1 - 0.96 * t ** 1.8),
  };
}
// A short ease-out on both arrival and exit. The active card clears the stack
// early and moves back down before the next target settles.
export function animateFan(progress, focus, elapsed) {
  const step = clamp(elapsed, 0, liftMs) / liftMs;
  for (let i = 0; i < cardCount; i++) {
    progress[i] = clamp((progress[i] || 0) + (focus === "card:" + i ? step : -step * 1.24), 0, 1);
  }
  return progress.map((t) => 1 - (1 - t) ** 3);
}
// A checked glass needs an unobstructed silhouette, even at an end seat.
// Keep the note outside the fan on the side facing the selected glass.
export function cupTipPose(plane, poses, look, preview = false) {
  const yaw = look.Yaw + 90;
  const direction = Math.sin((yaw - plane.yaw) * rad) < 0 ? -1 : 1;
  // The offer buttons occupy 29 units either side of center. A preview
  // note is 40 units wide, so keep its center at least 54 units out.
  const offset = preview ? 54 : (poses[0]?.halfSpan ?? 0) + 34;
  return {
    center: plane.point(direction * offset, 7, 7),
    pitch: -look.Pitch,
    yaw,
    roll: 0,
    scale: plane.scale * 1.12,
  };
}
export function tipPose(plane, pose, look) {
  const pitch = look ? -look.Pitch : plane.pitch,
    yaw = look ? look.Yaw + 90 : plane.yaw;
  if (!pose) return { center: plane.point(0, 3, 6), pitch, yaw, roll: 0, scale: plane.scale };
  // Keep the note just outside the occupied edge. Match the camera plane so
  // its text stays horizontal even when the player looks down from the side.
  const direction = pose.x < 0 ? -1 : 1;
  const x = direction * (pose.halfSpan + 31);
  const center = plane.point(x, 2, 8);
  return { center, pitch, yaw, roll: 0, scale: plane.scale * 0.92 };
}
// UE's generated meshes face -X. Widget components face +X. Card faces are
// parented to their mesh in the blueprint and inherit this entire transform.
export function componentPose(pose, widget = false) {
  const [x, y, z] = pose.center,
    s = pose.scale;
  return {
    location: { X: y, Y: x, Z: z },
    rotation: {
      Pitch: widget ? pose.pitch : -pose.pitch,
      Yaw: pose.yaw + (widget ? 180 : 0),
      Roll: widget ? pose.roll : -pose.roll,
    },
    scale: { X: s, Y: s, Z: s },
  };
}
export const menuPose = (plane, strip = false) => ({
  center: plane.point(0, strip ? -5 : 6.5, strip ? -1.4 : 12.5),
  pitch: plane.pitch,
  yaw: plane.yaw,
  roll: 0,
  scale: plane.scale,
});
export function sight(bar, eye, look, visible = [], poses, previous = "", layout = null) {
  const pos = localEye(bar, eye);
  // Keep a running round when the player turns away inside the play area.
  const near = Math.hypot(pos[0], pos[1]) <= 265 && Math.abs(pos[2]) <= 165 && pos[1] <= 16;
  if (!near) return { near: false, focus: "" };
  const yaw = look.Yaw * rad,
    pitch = look.Pitch * rad;
  const ray = [Math.cos(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
  let focus = "",
    nearest = 337;
  function hit(label, c, n, right, up, w, h) {
    const denom = dot(ray, n);
    if (denom >= -0.04) return;
    const d = (dot(c, n) - dot(pos, n)) / denom;
    if (d < 0 || d >= nearest) return;
    const off = pos.map((v, i) => v + d * ray[i] - c[i]);
    if (Math.abs(dot(off, right)) > w / 2 || Math.abs(dot(off, up)) > h / 2) return;
    nearest = d;
    focus = label;
  }
  const a = 24 * rad;
  // Keep the lower lip of the coin drawer separate from the scoreboard.
  const [tx, ty] = tillBase;
  hit(
    "till",
    [tx - 4 * Math.sin(a), ty - 4 * Math.cos(a), 7],
    [-Math.sin(a), -Math.cos(a), 0],
    [Math.cos(a), -Math.sin(a), 0],
    [0, 0, 1],
    32,
    16,
  );
  hit("jar", jarCenter, [0, -1, 0], [1, 0, 0], [0, 0, 1], 44, 32);
  hit(
    "board",
    boardCenter,
    [-Math.sin(a), -Math.cos(a), 0],
    [Math.cos(a), -Math.sin(a), 0],
    [0, 0, 1],
    45,
    47,
  );
  // Test the body as a cylinder so the handles remain reachable from the side.
  // The gap between the foam and the marker must not capture the interaction.
  for (let i = 0; i < 3; i++) {
    const x = pos[0] - padCenters[i],
      y = pos[1],
      k = ray[0] ** 2 + ray[1] ** 2;
    const u = x * ray[0] + y * ray[1],
      disc = u * u - k * (x * x + y * y - 12.35 ** 2);
    if (k > 1e-6 && disc >= 0 && ray[1] > 0) {
      const enter = (-u - Math.sqrt(disc)) / k,
        leave = (-u + Math.sqrt(disc)) / k;
      const t = ray[2] < 0 ? Math.max(enter, (26 - pos[2]) / ray[2]) : enter;
      const z = pos[2] + t * ray[2];
      if (t > 0 && t <= leave && t < nearest && z >= -1 && z <= 26.01) {
        nearest = t;
        focus = "cup:" + i;
      }
    }
    hit("cup:" + i, [padCenters[i], 0, 38], [0, -1, 0], [1, 0, 0], [0, 0, 1], 13, 16);
  }
  if (layout?.links?.length) {
    const plane = handPlane(bar, eye),
      menu = menuPose(plane, layout.strip);
    // Hit-test in the exact local coordinates of the in-world render target.
    for (const { id, x, y, w, h } of layout.links) {
      const mid = plus(
        plus(menu.center, plane.right, ((x + w / 2 - 940) / 20) * plane.scale),
        plane.up,
        ((410 - y - h / 2) / 20) * plane.scale,
      );
      hit(
        "menu:" + id,
        mid,
        plane.normal,
        plane.right,
        plane.up,
        (w * plane.scale) / 20,
        (h * plane.scale) / 20,
      );
    }
  }
  if (!visible.length) return { near, focus };
  const plane = handPlane(bar, eye),
    rest = handPoses(plane, visible);
  const test = (p) => {
    if (!p) return;
    const front = plus(p.center, p.normal, cardDepth * p.scale);
    hit("card:" + p.i, front, p.normal, p.right, p.up, cardWidth * p.scale, cardHeight * p.scale);
  };
  for (const p of rest) test(p);
  // Retain the original hit area under a rising card. Also allow following it
  // upwards with the crosshair. Other cards remain accessible at their centres.
  if (poses && previous.startsWith("card:")) {
    const i = Number(previous.slice(5));
    if (visible[i] && poses[i]) {
      // Arming moves even the rest pose. Keep the first click valid at
      // the lower edge until the reticle leaves or hits another card.
      if (visible[i].chosen && !focus.startsWith("card:")) {
        const original = visible.slice();
        original[i] = { ...visible[i], chosen: false };
        test(handPoses(plane, original)[i]);
      }
      const held = poses[i];
      if (!focus.startsWith("card:") || focus === previous) test(held);
      else {
        const other = rest[Number(focus.slice(5))];
        const d = (dot(other.center, plane.normal) - dot(pos, plane.normal)) / dot(ray, plane.normal);
        const delta = pos.map((n, k) => n + d * ray[k] - other.center[k]);
        if (Math.abs(dot(delta, other.right)) > cardWidth * 0.32 * other.scale) test(held);
      }
    }
  }
  return { near, focus };
}
