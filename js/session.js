import { nextTheme, custom, revealDuration, lowerCupMs } from "./guest.js";
import { HAND_LIMIT, CARDS, CARD_BEER, COIN_SPEED } from "./balance.js";
import { step, targetable, open, physical } from "./game.js";
import { aimable, temp, cardLevel, unusable, describe, tax } from "./duel.js";
import { bankOpen, tipAmount, walletDelta } from "./exchange.js";
import { shuffleMs } from "./shuffle.js";
import { drawTime } from "./hud.js";
const delays = { pour: shuffleMs, second: lowerCupMs + 120, coin: 3850, accepted: 1860 };
export const panel = (s) => ({
  paused: !!s && open(s),
  menu: false,
  focus: "",
  alert: "",
  error: "",
  due: 0,
  remaining: 0,
  booking: false,
  armed: -1,
  receipt: "",
  receiptUntil: 0,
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
      return true;
    }
    if (m.booking) {
      if (action === "back") {
        m.booking = m.recap = false;
        return true;
      }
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
    }
    if (action !== "start:0") return false;
  }
  if (action === "disarm" && m.armed >= 0) {
    m.armed = -1;
    return true;
  }
  if (/^arm:\d{1,2}$/.test(action)) {
    const index = Number(action.slice(4));
    const c = cards(s, m).find((h) => h.index === index);
    if (!c?.action || c.action === "cancel") return false;
    if (s.target >= 0 && !step(s, "cancel")) return false;
    m.armed = index;
    return true;
  }
  if (action === "page" && s.phase === "discard" && s.hand.length > 6) {
    m.armed = -1;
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
  m.armed = -1;
  m.page = 0;
  const ms = duration(s, m);
  m.due = ms ? now + ms : 0;
  return true;
}
export function freeze(s, m, now) {
  if (!active(s, m)) return false;
  if (s.phase === "held") step(s, "putback");
  m.receiptUntil = 0;
  m.remaining = m.due ? Math.max(1, m.due - now) : 0;
  m.due = 0;
  m.focus = "";
  m.paused = open(s);
  m.booking = m.recap = false;
  m.armed = -1;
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
// The outline and the click must agree. A face-down card must not advertise
// a target, even indirectly through lighting, until the second click.
function cardTarget(s, m) {
  if (s.target >= 0) return s.target;
  const card = s.hand[m.armed];
  return card && !card.hidden && CARDS[card.id].aim ? m.armed : -1;
}
export function cupCue(s, m, i) {
  if (m.menu || m.paused || m.alert || m.error || !physical(s, i)) return "off";
  const here = m.focus === "cup:" + i;
  if (s.phase === "mix") return here ? "preview" : "off";
  if (s.phase !== "play") return "off";
  const index = cardTarget(s, m);
  if (index >= 0) return !aimable({ ...s, target: index }, i) ? "dim" : here ? "locked" : "target";
  if (m.armed >= 0) return "dim";
  if (here && targetable(s, i)) return "take";
  if (m.focus?.startsWith("cup:") || (m.focus?.startsWith("card:") && !m.suppressedTip)) return "off";
  return (s.final || s.taken.length || !s.hand.some((_, index) => !unusable(s, index))) && targetable(s, i)
    ? "ready"
    : "off";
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
      choosing = s.target === index,
      prepared = m.armed === index;
    const hidden = !!c.hidden && !drop;
    const rank = temp(c.id) ? c.rank : cardLevel(s, c.id);
    const why = unusable(s, index);
    const action = drop ? "discard:" + index : why ? "" : choosing ? "cancel" : "use:" + index;
    const caption = drop
      ? "弃牌收益 +" + 3 * (s.rules.includes("double") ? 2 : s.rules.includes("triple") ? 3 : 1) + " 枚"
      : s.phase !== "play" || s.final || s.taken.length
        ? ""
        : why
          ? hidden
            ? "当前不能出牌"
            : why
          : tax(s)
            ? "诡计税 " + tax(s) + " 枚"
            : "";
    const chosen = choosing || prepared;
    return {
      id: hidden ? "back" : c.id,
      beer: hidden ? null : CARD_BEER[c.id],
      title: hidden ? "未知手牌" : CARDS[c.id].name,
      rank: hidden ? 0 : rank,
      desc: hidden ? "翻面洗乱，使用时揭晓" : describe(s, c, rank || 1),
      caption,
      action,
      index,
      chosen,
      discard: drop,
      aside:
        !chosen && (m.armed >= 0 || s.target >= 0 || (s.phase === "play" && m.focus?.startsWith("cup:"))),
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
    if (!open(s)) return ["start:0", s.phase === "result" ? "继续连战" : "开始酒局"];
    return null;
  }
  if (m.paused) return null;
  if (focus === "till") {
    if (!open(s)) return m.booking ? ["back", "收起"] : ["book", "取币 · 主题与连战设置"];
    const n = walletDelta(s, "cash");
    return n ? ["cash", "取出 " + n + " 枚 → " + n + " 信用点"] : null;
  }
  if (focus === "jar" && bankOpen(s)) return ["deposit", tipAmount + " 信用点 → " + tipAmount + " 枚硬币"];
  if (focus.startsWith("menu:")) {
    const link = links.find((c) => c.id === focus.slice(5));
    return link?.enabled ? [link.id, link.prompt] : null;
  }
  const [kind, id] = focus.split(":"),
    i = Number(id);
  if (kind !== "cup" || m.armed >= 0) return null;
  return targetable(s, i) ? ["pickup:" + i, ""] : null;
}

// E never arms, plays or discards a card. Resolve one rising edge against
// the current reticle, not the last native use component from the prior frame.
export function clicks(s, m, focus, hand) {
  if (m.paused || m.alert || m.menu || m.error || !["play", "discard"].includes(s.phase)) return [];
  const [kind, key] = focus.split(":"),
    i = Number(key);
  if (kind === "card") {
    const c = hand[i];
    if (!c?.action) return [];
    return [c.action === "cancel" || m.armed === c.index ? c.action : "arm:" + c.index];
  }
  if (kind === "cup") {
    if (s.target >= 0) return aimable(s, i) ? ["apply:" + i] : [];
    const target = cardTarget(s, m);
    if (target >= 0 && aimable({ ...s, target }, i)) return ["use:" + target, "apply:" + i];
    return [];
  }
  if (m.armed >= 0) return ["disarm"];
  return s.target >= 0 ? ["cancel"] : [];
}
