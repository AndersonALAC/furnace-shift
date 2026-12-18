import { custom, house } from "./guest.js";
import { BEERS, CARDS, TIERS, rankName } from "./balance.js";
import { label, current, visible, signed, tableCup } from "./game.js";
import { bankOpen, tipAmount, walletDelta } from "./exchange.js";
import { factor } from "./duel.js";
import { cupCue } from "./session.js";
// All coordinates refer to the physical render targets, never viewport pixels.
const rgba = (R, G, B, A = 1) => ({ R, G, B, A });
const ink = rgba(0.004, 0.0018, 0.0045),
  plum = rgba(0.024, 0.005, 0.013),
  clear = rgba(0, 0, 0, 0);
const ivory = rgba(1, 0.916, 0.816),
  snow = rgba(1, 0.965, 0.94),
  gold = rgba(0.87, 0.484, 0.25);
const pink = rgba(1, 0.125, 0.358),
  mint = rgba(0.075, 0.91, 0.618),
  aqua = rgba(0.15, 1, 0.91),
  ice = rgba(0.68, 1, 0.96),
  honey = rgba(1, 0.73, 0.29),
  muted = rgba(0.45, 0.304, 0.311);

const line = (key, x, y, w, h, text, size, fg = ivory, paper = clear) => ({
  key,
  x,
  y,
  w,
  h,
  text: String(text),
  size,
  fg,
  paper,
});
const fill = (key, x, y, w, h, paper) => ({ key, x, y, w, h, paper });
const print = (key, mark, x, y, w, h, tint = ivory) => ({ key: key + "-" + mark, mark, x, y, w, h, tint });
export { line, fill, print };
function digits(out, key, n, cx, y, width, height) {
  const str = String(n);
  const fit = Math.min(1, 298 / (width * str.length * 1.05));
  width *= fit;
  y += height * (1 - fit) * 0.5;
  height *= fit;
  const gap = width * 0.066,
    x = cx - (str.length * (width + gap) - gap) / 2;
  for (let i = 0; i < str.length; i++)
    out.push(print(key + i, "D" + str[i], x + i * (width + gap), y, width, height, snow));
}
// This is the whole scoreboard in every state, including results, booking and pause.
// Keep wallet messages, hints, commands and card effects off this surface.
export function display(s, m) {
  const leftTitle = m.theme === custom ? "Guest" : m.theme === house ? "Amber" : "Lloyd";
  const fresh = (m.booking && !m.recap) || s.phase === "dock";
  const values = m.shownScore || [s.you, s.bot, s.cap];
  const out = [
    fill("black", 0, 0, 820, 900, rgba(0.0016, 0.0008, 0.0015)),
    fill("split", 408, 74, 4, 750, rgba(0.18, 0.066, 0.1)),
  ];
  function column(id, heading, value, cap, x, gx, tone) {
    const w = heading === "You" ? 127 : 204;
    const title = heading === "Guest" && m.localTitle;
    if (title && title !== "Guest") {
      const units = Array.from(title).reduce((a, c) => a + (c.charCodeAt(0) < 128 ? 0.67 : 1), 0);
      out.push(line(id + "-title", x - 150, 80, 300, 84, title, Math.min(51, Math.floor(230 / units)), snow));
    } else out.push(print(id + "-header", heading, x - w / 2, 95, w, 58, snow));
    digits(out, id + "-value", value, x, 180, 129, 222);
    out.push(print(id + "-rule", "Rule", x - 149, 432, 298, 31, rgba(0.565, 0.308, 0.322)));
    digits(out, id + "-limit", cap, x, 505, 93, 158);
    const ratio = Math.min(1, Math.max(0, value / cap));
    const top = 115,
      h = 660,
      level = Math.round(h * ratio);
    out.push(
      fill(id + "-glass", gx - 3, top - 3, 47, h + 6, rgba(0.15, 0.068, 0.075)),
      fill(id + "-track", gx, top, 41, h, rgba(tone.R * 0.09, tone.G * 0.09, tone.B * 0.09)),
      // An empty meter is zero pixels tall. The first point grows it
      // in place without moving the glint or the other player's track.
      fill(id + "-meter", gx, top + h - level, 41, level, tone),
      fill(id + "-liquid", gx, top + h - level, 41, Math.min(6, level), snow),
      fill(id + "-glint", gx + 4, top + 1, 5, h - 2, rgba(1, 0.84, 0.85, 0.25)),
    );
  }
  column(
    "l",
    leftTitle,
    fresh ? 0 : values[1],
    fresh ? TIERS[s.tier - 1].limit : current(s).limit,
    232,
    22,
    pink,
  );
  column("r", "You", fresh ? 0 : values[0], fresh ? TIERS[s.tier - 1].player : values[2], 588, 757, mint);
  return out;
}
// Width / height of the two supplied number sets. The halo has its own padding.
const normal = [
  [232, 332],
  [136, 328],
  [208, 344],
  [192, 348],
  [216, 324],
  [188, 336],
  [200, 332],
  [200, 344],
  [208, 332],
  [196, 332],
];
const focus = [
  [317, 418],
  [224, 414],
  [292, 431],
  [280, 433],
  [303, 412],
  [276, 422],
  [287, 417],
  [286, 431],
  [293, 418],
  [282, 418],
];
export function tag(s, i, m, cue = cupCue(s, m, i)) {
  if (!tableCup(s, i)) return [];
  const key = label(s, i);
  const aim = ["preview", "locked", "take"].includes(cue);
  const native = m.theme === custom && m.originalNumbers && key !== "?";
  const rows = [],
    halos = [];
  const cells = Array.from(key, (ch) => {
    const [w, h] =
      ch === "-" ? [135, 35] : native ? normal[Number(ch)] : ch === "?" ? [226, 344] : [160, 252];
    return { ch, w, h };
  });
  const width = cells.reduce((n, c) => n + c.w + 6, 0) - 6;
  // The focus texture has a roughly 43 px halo on each edge. It was
  // drawn for use behind the numeral, with the same central glyph.
  const halo = native && aim;
  const pips = cue === "preview" || cue === "ready" || cue === "take";
  const size = Math.min(
    389 / (width + (halo ? 90 : 0)),
    pips ? 260 / width : Infinity,
    native ? (aim ? 0.829 : 0.815) : (aim ? 299 : 266) / Math.max(...cells.map((c) => c.h)),
  );
  let x = (400 - width * size) / 2;
  for (const { ch, w, h } of cells) {
    const y = (360 - h * size) / 2;
    // Dark pink disappears against the bartender's hair. Enlarge the
    // focused question mark but keep its face as bright as a known value.
    const tint =
      cue === "dim"
        ? muted
        : cue === "target"
          ? ice
          : key.startsWith("-")
            ? mint
            : aim
              ? rgba(1.14, 0.96, 0.94)
              : ivory;
    const source = native ? "digit-" + ch : null;
    if (halo && ch !== "-") {
      const [fw, fh] = focus[Number(ch)];
      halos.push({
        ...print(
          "glow-" + rows.length,
          "D" + ch,
          x + ((w - fw) * size) / 2,
          (360 - fh * size) / 2,
          fw * size,
          fh * size,
          rgba(1.7, 1.35, 1.6),
        ),
        source: "focus-" + ch,
        halo: true,
      });
    }
    if (ch === "-") rows.push(fill("minus", x, y, w * size, h * size, tint));
    else
      rows.push({
        ...print(
          "cup-" + rows.length + "-" + (source || "mod"),
          ch === "?" ? "Query" : "D" + ch,
          x,
          y,
          w * size,
          h * size,
          tint,
        ),
        source,
        number: key,
      });
    x += (w + 6) * size;
  }
  return halos.concat(rows);
}
// Use the same four open corners on the committed card and eligible
// targets. The flanking diamonds only belong to ordinary mug selection.
function corners(out, width, height, inset, span, weight, tone) {
  for (const x of [inset, width - inset - weight]) {
    for (const y of [inset, height - inset - weight]) {
      const k = "corner-" + out.length;
      const a = x === inset ? x : x - span + weight;
      const b = y === inset ? y : y - span + weight;
      out.push(
        { ...fill(k + "h", a, y, span, weight, tone), overlay: true },
        { ...fill(k + "v", x, b, weight, span, tone), overlay: true },
      );
    }
  }
}
export function marker(s, i, m, cue = cupCue(s, m, i)) {
  const rows = tag(s, i, m, cue);
  if (!rows.length) return rows;
  const rim = [];
  if (cue === "locked" || cue === "target") {
    const aimed = cue === "locked";
    corners(rim, 400, 360, aimed ? 26 : 10, aimed ? 99 : 74, aimed ? 29 : 22, aimed ? snow : aqua);
  } else if (cue === "preview" || cue === "ready" || cue === "take") {
    const size = cue === "ready" ? 26 : 44;
    for (const x of [43, 357])
      rim.push({
        ...fill("pip" + x, x - size / 2, 180 - size / 2, size, size, honey),
        angle: 45,
        overlay: true,
      });
  }
  // A dark keyline keeps the shape legible over bright signs and event lights.
  for (const r of rim)
    rows.push({ ...r, ...fill("ink-" + r.key, r.x - 7, r.y - 7, r.w + 14, r.h + 14, ink) });
  return rows.concat(rim);
}
// A face is always a real owned card, including passive and hidden ones.
export function face(card, aim, portrait = false) {
  if (!card) return [];
  const out = [];
  const focus = aim && !card.spent && !card.passive;
  const dim = (card.spent || card.aside) && !aim;
  const tone = card.chosen
    ? card.discard
      ? pink
      : aqua
    : card.fresh
      ? honey
      : focus
        ? snow
        : dim
          ? muted
          : card.passive
            ? pink
            : gold;
  const tint = dim ? rgba(0.35, 0.27, 0.32) : aim || card.chosen ? rgba(1, 1, 1) : rgba(0.91, 0.85, 0.86);
  if (portrait) {
    const art = card.id === "back" ? "back" : card.id + "-" + Math.max(1, card.rank);
    out.push({ key: "duel-" + art, art, beer: card.beer, x: 0, y: 0, w: 320, h: 566, tint });
  } else {
    out.push(
      fill("canvas", 0, 0, 320, 566, ink),
      fill("border", 7, 7, 306, 552, plum),
      fill("ground", 17, 17, 286, 532, ink),
      print("top", "Rule", 39, 58, 242, 34, tone),
      print("bottom", "Rule", 39, 474, 242, 34, tone),
    );
    if (card.id === "back") out.push(print("hidden", "Query", 90, 175, 140, 215, ivory));
    else {
      out.push({
        key: "stock-" + card.beer,
        beer: card.beer,
        cardIcon: card.id,
        x: 37,
        y: 123,
        w: 246,
        h: 246,
        tint,
      });
      out.push(line("name", 12, 370, 296, 74, card.title, 36, tone));
    }
  }
  const edge = card.chosen ? 12 : focus || card.fresh ? 8 : 3;
  const rim = (...args) => out.push({ ...fill(...args), overlay: true });
  rim("top-rim", 0, 0, 320, edge, tone);
  rim("bottom-rim", 0, 566 - edge, 320, edge, tone);
  rim("left-rim", 0, edge, edge, 566 - edge * 2, tone);
  rim("right-rim", 320 - edge, edge, 566 - edge * 2, tone);
  if (card.chosen) corners(out, 320, 566, 21, 62, 10, snow);
  else if (focus || card.fresh) corners(out, 320, 566, 0, 55, 17, card.discard ? pink : honey);
  return out;
}
function note(title, effect, caption, tone = gold) {
  return [
    fill("frame", 0, 0, 720, 252, rgba(0.26, 0.1, 0.096)),
    fill("paper", 4, 4, 712, 244, rgba(0.011, 0.0025, 0.007, 1)),
    fill("accent", 0, 0, 8, 252, tone),
    line("name", 18, 4, 684, 78, title, 43, tone),
    print("rule", "Rule", 133, 72, 454, 19, rgba(0.51, 0.245, 0.246)),
    line(
      "effect",
      17,
      caption ? 88 : 107,
      686,
      82,
      effect,
      Math.min(43, Math.floor(575 / Math.max(8, effect.length))),
      snow,
    ),
    line(
      "caption",
      14,
      171,
      692,
      69,
      caption,
      Math.min(36, Math.floor(594 / Math.max(10, caption.length))),
      rgba(0.8, 0.61, 0.564),
    ),
  ];
}
export function tip(s, m, hand, now = 0) {
  if (m.menu) return [];
  if (m.error || m.alert)
    return m.boardAlert || m.focus === "board"
      ? note(m.error || m.alert, m.error ? "请核对存档和余额" : "", m.error ? "按 E 重读" : "", pink)
      : [];
  if (m.paused) return [];
  if (m.booking) return [];
  if (m.focus === "till" && ["dock", "result"].includes(s.phase))
    return note("取币机", "硬币 " + s.coins, "E 取币 · 更换主题 · 跳关");
  if ((m.focus === "jar" || m.focus === "till") && bankOpen(s)) {
    const buy = m.focus === "jar",
      n = buy ? tipAmount : walletDelta(s, "cash");
    const title = m.receiptUntil > now ? m.receipt : buy ? "小费机" : "取币机";
    const detail = "硬币 " + s.coins + "   ·   信用点 " + (m.credits ?? "—");
    return note(
      title,
      detail,
      !n
        ? "暂无硬币"
        : buy
          ? "E 用 " + n + " 信用点兑换 " + n + " 枚"
          : "E 取出 " + n + " 枚换 " + n + " 信用点",
      buy ? mint : gold,
    );
  }
  const [kind, key] = m.focus.split(":"),
    i = Number(key);
  if (kind === "card" && hand[i] && m.suppressedTip !== m.focus) {
    const h = hand[i];
    const level = h.rank ? "  ·  " + rankName(h.rank) : "";
    return note(
      h.title + level,
      h.desc,
      h.caption,
      h.chosen ? (h.discard ? pink : aqua) : h.spent ? muted : h.passive ? pink : honey,
    );
  }
  if (["play", "mix"].includes(s.phase) && kind === "cup" && tableCup(s, i) && !s.taken.includes(i)) {
    if (visible(s, i)) {
      const cup = tableCup(s, i),
        beer = BEERS[cup.id],
        raw = cup.value,
        actual = raw * factor(s);
      const name = beer.name + "  ·  " + actual + " 度";
      const effect = beer.card ? "下轮抽到「" + CARDS[beer.card].name + "」" : "喝下后随机抽一张基础牌";
      const cap = factor(s) > 1 ? raw + " × " + factor(s) : "";
      return note(name, effect, cap, cupCue(s, m, i) === "locked" ? aqua : beer.card ? gold : mint);
    }
  }
  if (s.phase === "play" && m.focus === "board") {
    const values = s.offer.map((k) => BEERS[k].name);
    return note(
      "第 " + s.level + " 场 · 第 " + s.turn + " 回合",
      values.join(" / "),
      "本轮酒单 · 已洗乱",
      gold,
    );
  }
  if (s.phase === "reveal" && s.outcome === "draw" && m.due - now < 2350) {
    return note("双方醉倒 · 平局", "奖励 " + signed(s.report.reward) + " 枚", "恢复手牌，本场重开", pink);
  }
  return [];
}
