import { nextTheme, custom, revealDuration, lowerCupMs } from "./guest.js";
import { HAND_LIMIT, CARDS, CARD_BEER, COIN_SPEED } from "./balance.js";
import { step, targetable, open } from "./game.js";
import { aimable, temp, cardLevel, unusable, describe, tax } from "./duel.js";
import { drawTime } from "./hud.js";
const delays = { pour: 2950, second: lowerCupMs + 120, coin: 3850, accepted: 1860 };
export const panel = (s) => ({
  paused: !!s && open(s),
  menu: false,
  focus: "",
  alert: "",
  error: "",
  due: 0,
  remaining: 0,
  booking: false,
  quote: 0,
  credits: null,
  page: 0,
  noticeUntil: 0,
  suppressedTip: "",
  recap: false,
  shownScore: null,
});
export const active = (s, m) => !m.paused && !m.error && (m.booking || open(s));
export const duration = (s, m) =>
  s.phase === "reveal"
    ? revealDuration(s, m)
    : s.phase === "draw"
      ? drawTime(s.drawn.length)
      : delays[s.phase] || 0;
export const coinFace = (s, m, now) =>
  s.phase === "coin"
    ? (s.coin.side +
        Math.floor((Math.max(0, now - m.due + delays.coin) * COIN_SPEED[s.coin.rank - 1]) / 102)) %
      2
    : 0;
export function transition(s, m, action, now) {
  if (m.paused || m.menu || m.alert || m.error || !action) return false;
  if (!open(s)) {
    if (action === "book" && !m.booking) {
      m.booking = true;
      m.recap = s.phase === "result";
      m.quote = 0;
      return true;
    }
    if (!m.booking) return false;
    if (action === "back") {
      if (m.quote) m.quote = 0;
      else m.booking = m.recap = false;
      return true;
    }
    if (!m.quote) {
      if (action === "theme") {
        m.theme = nextTheme(m);
        return true;
      }
      if (action === "mute" && m.theme === custom && m.localAudio) {
        m.muted = !m.muted;
        return true;
      }
      if (action.startsWith("skip:")) {
        if (!step(s, action)) return false;
        m.recap = false;
        return true;
      }
      if (/^quote:(100|300|500)$/.test(action)) {
        const amount = Number(action.slice(6));
        if (m.credits == null || m.credits < amount) return false;
        m.quote = amount;
        return true;
      }
    }
    if (action !== "start:" + m.quote || (m.quote > 0 && !(m.credits >= m.quote))) return false;
  }
  if (action === "page" && s.phase === "discard" && s.hand.length > 6) {
    m.page = (m.page + 1) % Math.ceil(s.hand.length / 6);
    return true;
  }
  if (action === "stop" || action === "land") {
    if (s.phase !== "coin") return false;
    action = "stop:" + coinFace(s, m, Math.min(m.due, now));
  }
  const uses = s.cooldowns;
  if (!step(s, action)) return false;
  // The third Calm has an in-battle cue. This theme has no story/ending scenes.
  if (uses === 2 && s.cooldowns === 3) m.noticeUntil = now + 2100;
  else if (s.phase !== "play") m.noticeUntil = 0;
  if (s.phase === "result") {
    m.booking = true;
    m.recap = true;
  } else m.booking = m.recap = false;
  m.quote = 0;
  m.page = 0;
  const ms = duration(s, m);
  m.due = ms ? now + ms : 0;
  return true;
}
export function freeze(s, m, now) {
  if (!active(s, m)) return false;
  if (s.phase === "held") step(s, "putback");
  m.remaining = m.due ? Math.max(1, m.due - now) : 0;
  m.due = 0;
  m.focus = "";
  m.paused = open(s);
  m.booking = m.recap = false;
  m.quote = 0;
  return true;
}
export function resume(s, m, now) {
  if (!m.paused || !open(s) || m.menu || m.alert || m.error) return false;
  m.paused = false;
  const ms = s.phase === "pour" ? delays.pour : m.remaining || duration(s, m);
  m.due = ms ? now + ms : 0;
  m.remaining = 0;
  return true;
}
export function timer(s, m, now) {
  if (!active(s, m) || m.menu || !m.due || now < m.due) return "";
  return (
    { pour: "ready", second: "again", coin: "land", reveal: "next", draw: "collect", accepted: "serve" }[
      s.phase
    ] || ""
  );
}
// This fan has exactly one entry per owned card. Offers, buttons, opponent
// rules and hypothetical draws all have their own place on the menu.
export function cards(s, m) {
  if (m.booking || m.paused || m.alert || m.error || !["play", "discard", "draw"].includes(s.phase))
    return [];
  const first = s.phase === "discard" ? m.page * 6 : 0;
  return s.hand.slice(first, first + 6).map((c, i) => {
    const index = first + i,
      drop = s.phase === "discard",
      choosing = s.target === index;
    const hidden = !!c.hidden && !drop;
    const rank = temp(c.id) ? c.rank : cardLevel(s, c.id);
    const why = unusable(s, index);
    const action = drop ? "discard:" + index : why ? "" : choosing ? "cancel" : "use:" + index;
    const tail = tax(s) ? " · " + tax(s) + " 枚" : "";
    const caption = drop
      ? "弃掉这张 · 获得 " + 3 * (s.rules.includes("double") ? 2 : s.rules.includes("triple") ? 3 : 1) + " 枚"
      : choosing
        ? "对准酒杯按 E · 再选此牌取消"
        : why ||
          (hidden
            ? "使用未知卡"
            : CARDS[c.id].aim
              ? "选定目标"
              : CARDS[c.id].end
                ? "使用后立即选杯"
                : "使用") +
            " · E" +
            tail;
    return {
      id: hidden ? "back" : c.id,
      beer: hidden ? null : CARD_BEER[c.id],
      title: hidden ? "未知手牌" : CARDS[c.id].name,
      rank: hidden ? 0 : rank,
      desc: hidden ? "翻面洗乱，使用时揭晓" : describe(s, c, rank || 1),
      caption,
      action,
      index,
      chosen: choosing,
      role: "self",
      spent: !drop && s.phase === "play" && !!why && !temp(c.id),
      passive: temp(c.id),
      fresh: s.phase === "draw" && index >= s.hand.length - s.drawn.length,
    };
  });
}
export function intent(s, m, focus, hand, links = []) {
  if (!focus || m.alert || m.menu) return null;
  if (m.error) return focus === "board" ? ["retry", "重新读取酒局"] : null;
  if (focus === "board") {
    if (m.paused) return ["resume", "继续酒局"];
    if (m.booking)
      return m.quote ? ["start:" + m.quote, "确认押入 " + m.quote + " 信用点"] : ["back", "收起酒单"];
    if (!open(s)) return ["book", s.phase === "result" ? "继续连战" : "选择练习或押金"];
    if (s.target >= 0) return ["cancel", "取消选牌"];
    return null;
  }
  if (m.paused) return null;
  if (focus.startsWith("menu:")) {
    const link = links.find((c) => c.id === focus.slice(5));
    return link?.enabled ? [link.id, link.prompt] : null;
  }
  const [kind, id] = focus.split(":"),
    i = Number(id);
  if (kind === "card") {
    const c = hand[i];
    if (!c?.action) return null;
    const prompt = c.action === "cancel" ? "取消选牌" : c.action.startsWith("discard:") ? "弃掉" : "使用";
    return [c.action, prompt + c.title];
  }
  if (kind !== "cup") return null;
  if (s.target >= 0 && aimable(s, i)) return ["apply:" + i, "对这杯使用" + CARDS[s.hand[s.target].id].name];
  return targetable(s, i) ? ["pickup:" + i, ""] : null;
}
