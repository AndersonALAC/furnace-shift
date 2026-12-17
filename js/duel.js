// The three offers, shuffled glasses and cards in the player's hand are
// intentionally separate. None of the score, hint or draw code rolls a die.
import {
  ACTIVE_CARDS,
  BEERS,
  CARDS,
  DECK,
  RULES,
  SPECIAL_CHANCE,
  TIERS,
  BELL,
  EXTRA,
  HALF,
  RESET,
  RELIEF,
  SHRINK,
  COIN_SPEED,
} from "./balance.js";

export const has = (s, id) => s.rules.includes(id);
export const factor = (s) => (has(s, "triple") ? 3 : has(s, "double") ? 2 : 1);
export const current = (s) => TIERS[s.level - 1];
export const temp = (id) => id === "liver" || id === "drunk";
export const card = (id, rank = 0) => (temp(id) ? { id, rank, life: 2 } : { id });
export function random(s) {
  let x = s.seed;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.seed = x >>> 0;
  return s.seed / 4294967296;
}
export const choose = (s, list) => list[Math.floor(random(s) * list.length)];
export const chance = (s, percent) => percent >= 100 || (percent > 0 && 100 * random(s) < percent);
export function shuffle(s, values) {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; --i) {
    const j = Math.floor(random(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function credit(s, n) {
  const delta = Math.trunc(n * factor(s));
  if (s.coins + delta < 0) return false;
  // Match the journal's integer range. No gameplay cap on the purse.
  s.coins = Math.min(2147483647, s.coins + delta);
  return true;
}
export const alcohol = (s, id) => (id === "astra" ? s.astra : BEERS[id].abv);
export const mixtureCost = (s) => s.changes * 5 * factor(s);
export function bonus(s) {
  const base = s.offer.reduce((n, k) => n + alcohol(s, k), 0);
  const same = new Set(s.offer).size;
  const multiplier = same === 1 ? 2 : same === 2 ? 1.5 : 1;
  const special = s.offer.filter((k) => BEERS[k].card).length * 3;
  const raw = Math.max(0, Math.floor(base * multiplier) + special);
  return { base, multiplier, special, raw, total: raw * factor(s) };
}
const weak = DECK.filter((id) => BEERS[id].abv === 1);
const strong = DECK.filter((id) => BEERS[id].abv === 5);
export function bottle(s, high) {
  if (has(s, "end")) return high ? "spirit" : "water";
  const ordinary = [high ? "strong" : "weak"];
  if (!high && has(s, "water")) ordinary.push("water");
  if (high && has(s, "spirit")) ordinary.push("spirit");
  if (has(s, "astra") && high === s.astra >= 5) ordinary.push("astra");
  if (random(s) < SPECIAL_CHANCE * (has(s, "sins") ? 2 : 1)) return choose(s, high ? strong : weak);
  return choose(s, ordinary);
}
export function mix(s) {
  const q = random(s);
  const high = has(s, "sudden") ? 3 : q < 0.45 ? 1 : q < 0.9 ? 2 : q < 0.95 ? 0 : 3;
  s.offer = shuffle(
    s,
    [0, 1, 2].map((i) => bottle(s, i < high)),
  );
}
export function pour(s) {
  const b = bonus(s);
  credit(s, b.raw);
  s.bonus = b.total;
  s.cups = shuffle(s, s.offer).map((id) => ({ id, value: alcohol(s, id), known: false }));
  // Settle the opponent's tie-breaking order independently of inspection,
  // the timing of input and random extra checks. Never show this order.
  s.priority = shuffle(s, [0, 1, 2]);
  s.phase = "pour";
}
export const baseCard = (s) => {
  const count = (id) => s.hand.filter((c) => c.id === id).length;
  const two = 20 * Math.pow(0.7, count("two")),
    calm = 10 * Math.pow(0.7, count("calm"));
  const x = random(s) * (70 + two + calm);
  return x < 70 ? "check" : x < 70 + two ? "two" : "calm";
};
export const threshold = (s, id, rank = 1) =>
  (id === "kiss" ? s.cap - 5 + rank : CARDS[id].threshold + (rank - 1) * 12) + (has(s, "fog") ? 20 : 0);
export function cardLevel(s, id) {
  if (!ACTIVE_CARDS.includes(id)) return 0;
  for (let level = 4; level >= 1; --level) if (s.you >= threshold(s, id, level)) return level;
  return 0;
}
export const tax = (s) => (has(s, "tax") ? 3 * factor(s) : 0);
export function unusable(s, i) {
  const c = s.hand[i];
  if (!c || s.phase !== "play") return "当前不能出牌";
  if (temp(c.id)) return "自动生效 · 剩 " + c.life + " 回合";
  if (s.final || s.taken.length) return "已进入选杯阶段";
  if (c.banned) return "本回合已禁用";
  if (s.allowed && c.id !== s.allowed) return "仅可使用" + CARDS[s.allowed].name;
  if (!cardLevel(s, c.id)) return "需要醉度 " + threshold(s, c.id) + " · 当前 " + s.you;
  if (c.id === "check" && s.cups.every((x) => x.known)) return "酒杯均已查验";
  if (c.id === "calm" && s.cap <= SHRINK[cardLevel(s, "calm") - 1]) return "上限不足";
  if (s.coins < tax(s)) return "硬币不足 · 诡计税 " + tax(s);
  return "";
}
export const canPlay = (s, i) => Number.isInteger(i) && i >= 0 && i < s.hand.length && !unusable(s, i);
export function describe(s, c, rank) {
  const n = Math.max(0, rank - 1);
  switch (c.id) {
    case "check":
      return "查看一杯" + (n ? "，" + EXTRA[n] + "% 再查一杯" : "的酒种和度数");
    case "two":
      return "你喝两杯" + (n ? "，" + HALF[n] + "% 增量减半" : "，酒保喝剩下的一杯");
    case "calm":
      return "醉度 −" + RELIEF[n] + "，本场上限 −" + SHRINK[n];
    case "bless":
      return "一杯度数 ×" + (n + 2) + "，可叠加至 99";
    case "bell":
      return BELL[n] + "% 让酒保喝两杯";
    case "break":
      return "碎杯，跳过自己饮酒" + ["", "，50% 补查验", "，补 1 张查验", "，补 2 张查验"][n];
    case "dope":
      return "每喝一杯获得恶魔之肝 −" + (n + 1);
    case "flip":
      return "抛硬币变为叶子情人 −3 或昏睡黑啤 9 · " + COIN_SPEED[n] * 100 + "% 速";
    case "kiss":
      return "醉度增量转给酒保，抽后" + (n ? "留 " + n + " 张查验" : "清空手牌");
    case "reset":
      return "重抽手牌" + (n ? "，" + RESET[n] + "% 再补查验" : "，保留临时牌");
    case "drunk":
    case "liver":
      return "饮酒时醉度增量 " + (c.id === "drunk" ? "+" : "−") + c.rank + " · 剩 " + c.life + " 回合";
  }
}
export function ruleCost(s, ids = s.proposal) {
  const sum = ids.reduce((a, k) => a + RULES[k].price + Math.floor((s.level - 1) / 5), 0);
  return Math.round(sum * (ids.length === 2 ? 0.7 : 1));
}
export function compatible(a, b) {
  if (!a || !b) return true;
  if (a === b) return false;
  return ![
    ["double", "triple"],
    ["end", "sudden", "water", "astra"],
    ["end", "spirit"],
    ["end", "sins"],
    ["last", "decree"],
    ["fog", "limit", "ban", "blind"],
    ["decree", "astra"],
  ].some((group) => group.includes(a) && group.includes(b));
}
export function propose(s) {
  const exclude = s.proposal;
  const pool = Object.keys(RULES).filter((id) => {
    if (exclude.includes(id)) return false;
    if (["hangover", "limit", "ban", "blind", "chaos"].includes(id) && !s.hand.some((c) => !temp(c.id)))
      return false;
    if (id === "astra" && s.bot < 2) return false;
    if (["triple", "favor", "last", "decree", "end"].includes(id) && s.level < 5) return false;
    if (["fog", "blind"].includes(id) && s.level < 10) return false;
    return true;
  });
  const a = choose(s, pool);
  s.proposal = [a];
  if (s.level >= 25)
    s.proposal.push(
      choose(
        s,
        pool.filter((b) => compatible(a, b)),
      ),
    );
  s.phase = "proposal";
}
function reroll(s) {
  for (const c of s.hand) if (!temp(c.id)) c.id = choose(s, ACTIVE_CARDS);
}
export function mask(s) {
  if (!has(s, "blind")) return;
  const slots = s.hand.map((_, i) => i).filter((i) => canPlay(s, i));
  const changed = shuffle(
    s,
    slots.map((i) => s.hand[i]),
  );
  for (let i = 0; i < slots.length; i++) {
    s.hand[slots[i]] = changed[i];
    s.hand[slots[i]].hidden = true;
  }
}
export function activate(s) {
  s.rules = s.proposal;
  s.proposal = [];
  if (has(s, "astra")) s.bot = s.astra = Math.floor(s.bot / 2);
  if (has(s, "chaos")) reroll(s);
  const playable = () => s.hand.filter((c) => !temp(c.id));
  if (has(s, "hangover")) {
    const a = choose(s, playable());
    if (a) s.hand[s.hand.indexOf(a)] = card("drunk", Math.min(4, 1 + Math.floor((s.level - 1) / 25)));
  }
  if (has(s, "limit")) s.allowed = choose(s, playable())?.id || "";
  if (has(s, "ban")) {
    const options = shuffle(s, playable());
    for (const c of options.slice(0, Math.ceil(options.length / 2))) c.banned = true;
  }
}
export function aimable(s, i) {
  if (s.phase !== "play" || !Number.isInteger(i) || i < 0 || i >= 3 || s.taken.includes(i) || !s.cups[i])
    return false;
  return s.target < 0 || s.hand[s.target]?.id !== "check" || !s.cups[i].known;
}
export function use(s, index, i = -1) {
  if (!canPlay(s, index)) return false;
  const c = s.hand[index],
    id = c.id,
    def = CARDS[id];
  if (def.aim && i === -1) {
    s.target = index === s.target ? -1 : index;
    return true;
  }
  if (def.aim ? s.target !== index || !aimable(s, i) : i !== -1) return false;
  const rank = cardLevel(s, id),
    n = rank - 1;
  credit(s, has(s, "tax") ? -3 : 0);
  s.hand.splice(index, 1);
  s.target = -1;
  s.played++;
  s.lastCard = id;
  if (def.end) s.final = { id, rank };
  switch (id) {
    case "check": {
      s.cups[i].known = true;
      const left = s.cups.filter((x) => !x.known);
      if (left.length && chance(s, EXTRA[n])) choose(s, left).known = true;
      break;
    }
    case "bless": {
      const cup = s.cups[i];
      cup.value = Math.min(99, Math.max(-99, cup.value * (rank + 1)));
      break;
    }
    case "flip":
      s.phase = "coin";
      s.coin = { i, rank, side: chance(s, 50) ? 0 : 1 };
      break;
    case "calm":
      s.you = Math.max(0, s.you - RELIEF[n]);
      s.cap = Math.max(1, s.cap - SHRINK[n]);
      s.cooldowns++;
      break;
    case "two":
      s.half = chance(s, HALF[n]);
      break;
    case "bell":
      s.both = chance(s, BELL[n]);
      break;
    case "break":
      s.broken = i;
      break;
    case "dope":
      s.boost.push(rank);
      break;
    case "reset":
      reroll(s);
      if (chance(s, RESET[n])) s.extra++;
      if (has(s, "blind")) mask(s);
      break;
  }
  return true;
}
export function finishCoin(s, side) {
  const id = side === 0 ? "water" : "spirit";
  s.cups[s.coin.i] = { id, value: alcohol(s, id), known: true };
  s.coin = null;
  s.phase = "play";
}
export function draw(s) {
  const give = (id, level) => {
    s.hand.push(card(id, level));
    s.drawn.push(id);
  };
  s.drawn = [];
  for (const i of s.taken) give(BEERS[s.cups[i].id].card || baseCard(s));
  for (let i = 0; i < s.extra; i++) give("check");
  if (s.final?.id === "break") {
    const n = s.final.rank;
    const checks = n === 4 ? 2 : n === 3 || (n === 2 && chance(s, 50)) ? 1 : 0;
    for (let i = 0; i < checks; i++) give("check");
  }
  for (const rank of s.boost) for (const _ of s.taken) give("liver", rank);
  if (s.final?.id === "kiss") {
    s.hand = [];
    s.drawn = [];
    for (let i = 1; i < s.final.rank; i++) give("check");
  }
}
export function clearEffects(s) {
  s.hand = s.hand.filter((c) => !temp(c.id) || --c.life > 0);
  for (const c of s.hand) {
    delete c.banned;
    delete c.hidden;
  }
  s.allowed = "";
}
