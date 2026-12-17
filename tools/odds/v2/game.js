import { RULES as B } from "./balance.js";

// Pure-data state machine, shared with the headless rule tests.
// The active table exists only in memory. A caller can persist the high score alone.
export const names = ["左", "中", "右"];
const positions = [0, 1, 2],
  empty = () => [null, null, null];
function random(s, n) {
  let x = s.seed;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.seed = x >>> 0;
  return Math.floor((s.seed / 4294967296) * n);
}
const choice = (s, a) => a[random(s, a.length)];
export const rival = (s) => B.rivals[Number(s.hard)];
export function initial(seed = Date.now(), best = 0, hard = false) {
  const s = {
    seed: seed >>> 0 || 753099,
    best: Number.isSafeInteger(best) && best >= 0 ? best : 0,
    phase: "dock",
    hard,
    turn: 0,
    coins: B.coins,
    pressure: 0,
    hand: [],
    special: null,
    score: 0,
    newBest: false,
    lit: false,
    you: 0,
    bot: 0,
    max: B.max,
    cap: B.rivals[Number(hard)].limit,
    bonus: 0,
    mix: [1, 5, 9],
    cups: [],
    known: empty(),
    mods: [0, 0, 0],
    selected: -1,
    target: -1,
    forced: -1,
    guard: false,
    mult: 1,
    changes: 0,
    report: null,
    outcome: "",
    tip: "",
  };
  return s;
}
function offer(s) {
  const last = s.mix.slice().sort().join();
  const pool = B.blends.map((b) => [...b, s.special.n]).filter((b) => b.slice().sort().join() != last);
  s.mix = choice(s, pool)
    .slice()
    .sort((a, b) => a - b);
  s.bonus = s.mix.includes(9) ? 2 : 1;
}
function turn(s, mult = 1) {
  s.phase = "order";
  s.turn++;
  s.mult = mult;
  s.report = null;
  s.tip = "";
  s.target = s.selected = s.forced = -1;
  s.guard = false;
  s.changes = 0;
  s.cups = [];
  s.known = empty();
  s.mods = [0, 0, 0];
  s.outcome = "";
  offer(s);
}
function duel(s) {
  const prev = s.special;
  Object.assign(s, initial(s.seed, s.best, s.hard));
  s.special = choice(
    s,
    B.specials.filter((b) => b.id !== prev?.id),
  );
  s.hand = ["scan", "coil", "drain"];
  turn(s);
}
function pour(s) {
  s.cups = [...s.mix];
  for (let i = 2; i > 0; i--) {
    const j = random(s, i + 1);
    [s.cups[i], s.cups[j]] = [s.cups[j], s.cups[i]];
  }
  s.phase = "pour";
}
export const cost = (s) => (s.changes ? B.reprice : 0);
export const value = (s, i) => (s.cups[i] + s.mods[i]) * s.mult;
export function label(s, i) {
  if (s.phase === "dock" || s.phase === "order" || s.phase === "pour") return "?";
  return s.known[i] || s.report ? signed(value(s, i)) : "?";
}
export const signed = (n) => (n > 0 ? "+" + n : String(n).replace("-", "−"));
export const required = (s, id) => B.cards[id].need;
export function targetable(s, i) {
  if (!positions.includes(i) || s.phase !== "play") return false;
  const id = s.hand[s.target];
  if (!id) return i !== s.forced;
  if (id === "scan") return !s.known[i];
  if (id === "coil") return true;
  if (id === "valve") return s.forced === -1;
  return false;
}
export function why(s, j) {
  const id = s.hand[j],
    card = B.cards[id];
  if (!card) return "空牌位";
  if (s.phase !== "play") return "注杯后使用";
  if (s.you < required(s, id)) return "醉度需达到 " + required(s, id);
  if (id === "scan" && s.known.every(Boolean)) return "全部明牌";
  if (id === "valve" && s.forced !== -1) return "已分流";
  if (id === "shield" && s.guard) return "已隔热";
  return "";
}
function draw(s, id) {
  if (s.hand.length >= B.cardSlots) {
    s.coins++;
    return "手牌已满，铆币 +1";
  }
  s.hand.push(id);
  return "获得" + B.cards[id].name;
}
function use(s, j, i = -1) {
  const id = s.hand[j];
  s.hand.splice(j, 1);
  s.tip = B.cards[id].name + "已使用";
  if (id === "scan") {
    s.known[i] = true;
    s.tip = names[i] + "杯为 " + signed(value(s, i));
  }
  if (id === "coil") {
    s.mods[i] += 4;
    s.tip = names[i] + "杯基础值 +4";
  }
  if (id === "valve") {
    s.forced = i;
    s.tip = names[i] + "杯将送入锅炉";
  }
  if (id === "drain") {
    s.you = Math.max(0, s.you - 3);
    s.pressure += 2;
  }
  if (id === "shield") s.guard = true;
  if (id === "vent") {
    s.pressure = Math.max(0, s.pressure - 4);
    s.tip = draw(s, "scan");
  }
  s.target = s.selected = -1;
}
function decide(s) {
  const a = positions.filter((i) => i !== s.selected && i !== s.forced);
  if (a.length === 1) return a[0];
  if (s.hard) {
    const score = (i) => (s.known[i] ? value(s, i) : 4 * s.mult);
    if (score(a[0]) !== score(a[1])) return score(a[0]) < score(a[1]) ? a[0] : a[1];
  }
  return choice(s, a);
}
function drink(s) {
  const p = s.selected,
    b = decide(s),
    f = 3 - p - b;
  const raw = value(s, p),
    y = s.guard && raw > 0 ? Math.max(0, raw - 5) : raw,
    a = value(s, b),
    heat = value(s, f);
  const before = [s.you, s.bot, s.pressure];
  let self = y,
    other = a,
    fire = heat;
  const userBrew = s.cups[p] === s.special.n,
    botBrew = s.cups[b] === s.special.n;
  if (userBrew || botBrew) {
    switch (s.special.id) {
      case "ember":
        fire += 4;
        break;
      case "frost":
        fire -= 3;
        break;
      case "spark":
        if (userBrew) other += 2;
        else self += 2;
        break;
      case "cobalt":
        s.lit = true;
        break;
      case "rift":
        self -= 2;
        other -= 2;
        break;
    }
  }
  s.you = Math.max(0, s.you + self);
  s.bot = Math.max(0, s.bot + other);
  s.pressure = Math.max(0, s.pressure + fire);
  s.coins += s.bonus;
  const card = choice(
    s,
    raw <= 1 ? ["valve", "coil", "scan", "scan"] : ["shield", "scan", "drain", "vent", "valve"],
  );
  const gain = draw(s, card);
  const busted = s.you >= s.max,
    botOut = s.bot >= s.cap;
  s.outcome = busted ? (botOut ? "draw" : "loss") : botOut ? "win" : "";
  const extra = s.outcome === "win" && s.bot >= s.cap + 10 ? 100 : 0;
  const earned =
    10 * Math.max(0, s.bot - before[1]) +
    (s.outcome === "win" ? (s.hard ? 400 : 200) + 10 * (s.max - s.you) + extra : 0);
  s.score += earned;
  if (s.outcome && s.score > s.best) {
    s.newBest = true;
    s.best = s.score;
  }
  s.report = {
    p,
    b,
    f,
    before,
    delta: [s.you - before[0], s.bot - before[1], s.pressure - before[2]],
    gain,
    earned,
    coins: s.bonus,
    extra,
    brew: userBrew || botBrew,
  };
  s.known = [true, true, true];
  s.phase = "reveal";
  s.tip = "";
}
export function step(s, action) {
  const [cmd, raw] = String(action).split(":");
  const i = Number(raw);
  if (!/^[a-z]+(:[a-z0-9]+)?$/.test(action)) return false;
  if (cmd === "reset" && s.phase !== "dock") {
    const t = initial(s.seed, s.best, s.hard);
    Object.assign(s, t);
    return true;
  }
  switch (s.phase) {
    case "dock":
      if (cmd === "mode") {
        s.hard = !s.hard;
        s.cap = rival(s).limit;
      } else if (cmd === "start") duel(s);
      else return false;
      break;
    case "order":
      if (cmd === "mode" && s.turn === 1) {
        s.hard = !s.hard;
        s.cap = rival(s).limit;
      } else if (cmd === "reroll" && s.coins >= cost(s)) {
        s.coins -= cost(s);
        s.changes++;
        offer(s);
      } else if (cmd === "lock") pour(s);
      else return false;
      break;
    case "pour":
      if (cmd !== "ready") return false;
      s.phase = "play";
      if (s.lit) {
        s.known[random(s, 3)] = true;
        s.lit = false;
      }
      break;
    case "play":
      if (cmd === "card" && Number.isInteger(i) && !why(s, i)) {
        s.selected = -1;
        s.tip = "";
        if (B.cards[s.hand[i]].target) s.target = s.target === i ? -1 : i;
        else use(s, i);
      } else if (cmd === "cup" && s.target !== -1 && targetable(s, i)) {
        use(s, s.target, i);
      } else if (cmd === "cancel" && s.target !== -1) {
        s.target = -1;
        s.tip = "";
      } else if (cmd === "pickup" && s.target === -1 && targetable(s, i)) {
        // Only the inventory event can select a drink. Picking it up scores nothing.
        s.phase = "held";
        s.selected = i;
        s.tip = "";
      } else return false;
      break;
    case "held":
      if (cmd === "consume") drink(s);
      else if (cmd === "putback") {
        s.phase = "play";
        s.selected = -1;
      } else return false;
      break;
    case "reveal":
      if (cmd !== "next") return false;
      if (s.outcome) s.phase = "result";
      else if (s.pressure >= B.boiler) s.phase = "steam";
      else turn(s);
      break;
    case "steam":
      if (!["cool", "turbo"].includes(cmd)) return false;
      s.pressure = 0;
      if (cmd === "cool") {
        s.you = Math.max(0, s.you - 2);
        turn(s);
        s.tip = "泄压完毕 · 已醒酒";
      } else {
        s.coins += 3;
        turn(s, 2);
        s.tip = "过载 · 本轮所有杯值翻倍";
      }
      break;
    case "result":
      if (cmd !== "again") return false;
      duel(s);
      break;
    default:
      return false;
  }
  return true;
}
