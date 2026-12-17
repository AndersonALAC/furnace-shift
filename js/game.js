import {
  ACTIVE_CARDS,
  BEERS,
  CARDS,
  HAND_LIMIT,
  INITIAL_HAND,
  LAST,
  RULES,
  STAKES,
  TIERS,
} from "./balance.js";
import {
  has,
  factor,
  current,
  choose,
  temp,
  card,
  credit,
  mix,
  pour,
  mask,
  use,
  aimable,
  canPlay,
  finishCoin,
  draw,
  clearEffects,
  propose,
  activate,
  mixtureCost,
  ruleCost,
  compatible,
  alcohol,
} from "./duel.js";
export { current, canPlay };
export const names = ["左", "中", "右"];
export const signed = (n) => (n > 0 ? "+" + n : String(n));
const indices = [0, 1, 2];
const seq = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
const count = (x) => seq(x, 0, 2147483647);
const drink = (id) => typeof id === "string" && id !== "unknown" && Object.hasOwn(BEERS, id);
export const multiplier = (level) => (TIERS[level - 1].percent / 100).toFixed(2);
export const returnsFor = (s, outcome, balance = s.stake) => {
  if (!["win", "draw", "loss"].includes(outcome)) throw Error("Unresolved table");
  // A draw repeats this same prepaid fight. It never posts another wallet edit.
  return outcome === "draw" ? 0 : Math.floor((balance * (outcome === "win" ? current(s).percent : 60)) / 100);
};
export const terminal = (s) => ["loss", "win"].includes(s.outcome);
export const open = (s) => s.phase !== "dock" && s.phase !== "result";
export const targetable = (s, i) => aimable(s, i) && s.target < 0;
// The preview reads the public offer. Do not populate the private deal until
// lock, or reopening the bar could reroll the table or award coins twice.
export function tableCup(s, i) {
  const id = s.offer[i];
  return s.phase === "mix" && id ? { id, value: alcohol(s, id), known: true } : s.cups[i];
}
export const visible = (s, i) => !!tableCup(s, i)?.known;
export const label = (s, i) => (visible(s, i) ? String(tableCup(s, i).value * factor(s)) : "?");
export const physical = (s, i) =>
  ["mix", "pour", "play", "coin", "second", "held", "reveal"].includes(s.phase) &&
  !!tableCup(s, i) &&
  s.broken !== i &&
  s.selected !== i &&
  !s.taken.includes(i) &&
  !s.report?.rival.includes(i);
export const shell = (s, i) => (visible(s, i) ? tableCup(s, i).id : "unknown");
export const canRefresh = (s, kind) =>
  kind === "order"
    ? s.phase === "mix" && s.coins >= mixtureCost(s)
    : kind === "force" && s.phase === "proposal" && s.coins >= ruleCost(s);
const cleanTurn = () => ({
  offer: [],
  cups: [],
  priority: [],
  changes: 0,
  bonus: 0,
  selected: -1,
  target: -1,
  taken: [],
  broken: -1,
  rules: [],
  proposal: [],
  allowed: "",
  astra: 0,
  played: 0,
  lastCard: "",
  final: null,
  half: false,
  both: false,
  boost: [],
  extra: 0,
  coin: null,
  report: null,
  drawn: [],
  outcome: "",
  paid: 0,
});
export function initial(seed = Date.now(), best = 0) {
  return {
    version: 9,
    seed: seed >>> 0 || 7521931,
    phase: "dock",
    best: count(best) ? best : 0,
    tier: 1,
    highest: 1,
    streak: 0,
    longest: 0,
    clears: 0,
    roundId: 0,
    level: 1,
    stake: 0,
    turn: 0,
    you: 0,
    bot: 0,
    coins: 0,
    cap: TIERS[0].player,
    score: 0,
    newBest: false,
    progress: 0,
    hand: [],
    cooldowns: 0,
    draws: 0,
    ...cleanTurn(),
  };
}
const beginTurn = (s, proposal = false) => {
  Object.assign(s, cleanTurn());
  s.turn++;
  if (proposal) propose(s);
  else {
    s.phase = "mix";
    mix(s);
  }
};
function opening(s) {
  s.turn = s.you = s.bot = s.progress = 0;
  s.hand = INITIAL_HAND.map((id) => card(id));
  beginTurn(s);
}
function start(s, amount) {
  if (!STAKES.includes(amount)) return false;
  s.roundId++;
  s.stake = amount;
  s.level = s.tier;
  s.cap = current(s).player;
  s.cooldowns = s.draws = s.score = 0;
  s.newBest = false;
  opening(s);
  return true;
}
// One currency lives in the credit ledger, the other belongs to the run.
// Skipping never enters a battle, creates a payout or counts as a victory.
export const skipCost = (n) => (n === 5 ? 400 : n === 10 ? 800 : Infinity);
export const canSkip = (s, n) => !open(s) && s.tier + n <= LAST && s.coins >= skipCost(n);
export function result(you, bot, limit, cap = TIERS[0].player) {
  return you >= cap ? (bot >= limit ? "draw" : "loss") : bot >= limit ? "win" : "";
}
function settlement(s) {
  const limit = current(s).limit;
  const over = s.bot >= limit + 10;
  const win = s.outcome === "win";
  const tie = s.outcome === "draw";
  const reward = win || tie ? limit * 2 + Math.max(0, s.cap - s.you) + (over ? 20 : 0) : 0;
  credit(s, reward);
  s.report.reward = reward * factor(s);
  s.report.overkill = over;
  s.report.playerOverkill = s.you >= s.cap + 10;
  s.score = 10 * s.bot + 200 * (win ? 1 : 0) + 10 * Math.max(0, s.cap - s.you) + 50 * (s.level - 1);
  if (!s.outcome) return;
  if (tie) {
    s.draws++;
    return;
  }
  s.paid = returnsFor(s, s.outcome);
  s.newBest = s.score > s.best;
  s.best = Math.max(s.best, s.score);
  if (win) {
    s.streak++;
    s.longest = Math.max(s.longest, s.streak);
    s.tier = s.level === LAST ? 1 : s.level + 1;
    if (s.level === LAST) s.clears++;
    s.highest = Math.max(s.highest, s.tier);
  } else s.streak = 0;
}
// The third glass is left alone. A broken glass never counts as a drink.
// Compute both totals before testing either limit, including a simultaneous KO.
function resolve(s) {
  const rest = s.priority.filter((i) => !s.taken.includes(i) && s.broken !== i);
  const rival = rest.slice(0, s.both ? 2 : 1);
  const value = (i) => s.cups[i].value * factor(s);
  const total = (xs) => xs.reduce((n, i) => n + value(i), 0);
  const own = total(s.taken),
    other = total(rival);
  const old = [s.you, s.bot, s.cap];
  const passive = s.hand.reduce(
    (n, c) => n + (c.id === "liver" ? -c.rank : c.id === "drunk" ? c.rank : 0),
    0,
  );
  let a = own > 0 ? Math.max(0, own + passive) : own;
  if (a > 0 && s.half) a = Math.floor(a / 2);
  let b = has(s, "decree") ? -other : other;
  if (s.final?.id === "kiss" && a > 0) {
    b += a;
    a = 0;
  }
  s.you = Math.max(0, s.you + a);
  s.bot = Math.max(0, s.bot + b);
  if (has(s, "favor") && own <= other) s.cap = Math.max(1, s.cap - 10);
  const limit = current(s).limit;
  if (has(s, "last") && s.bot >= limit && s.bot < limit + 10) s.bot = Math.max(0, limit - 6);
  s.outcome = result(s.you, s.bot, limit, s.cap);
  const advances = rival.length * factor(s);
  s.progress += advances;
  s.report = {
    own: s.taken.slice(),
    rival,
    old,
    amounts: [own, other],
    delta: [s.you - old[0], s.bot - old[1]],
    advance: advances,
    offerRule: s.progress >= 3 || has(s, "triple"),
    strong: rival.some((i) => value(i) >= 5),
  };
  s.selected = -1;
  s.phase = "reveal";
  settlement(s);
}
function afterReveal(s) {
  if (s.outcome === "draw") {
    opening(s);
    return;
  }
  if (terminal(s)) {
    s.phase = "result";
    return;
  }
  clearEffects(s);
  draw(s);
  s.phase = "draw";
}
function afterDraw(s) {
  if (s.hand.length > HAND_LIMIT) {
    s.phase = "discard";
    return;
  }
  const offer = s.report.offerRule;
  s.progress %= 3;
  beginTurn(s, offer);
}
export function step(s, id) {
  if (typeof id !== "string") return false;
  if (!open(s)) {
    if (/^start:(0|100|300|500)$/.test(id)) return start(s, Number(id.slice(6)));
    if (/^skip:(5|10)$/.test(id)) {
      const n = Number(id.slice(5));
      if (!canSkip(s, n)) return false;
      s.coins -= skipCost(n);
      s.tier += n;
      s.highest = Math.max(s.highest, s.tier);
      return true;
    }
    return false;
  }
  if (s.phase === "mix") {
    if (id === "order" && canRefresh(s, id)) {
      credit(s, -s.changes * 5);
      s.changes++;
      mix(s);
      return true;
    }
    if (id === "lock") {
      pour(s);
      return true;
    }
  }
  if (s.phase === "proposal") {
    if (id === "force" && canRefresh(s, id)) {
      s.coins -= ruleCost(s);
      propose(s);
      return true;
    }
    if (id === "accept") {
      activate(s);
      s.phase = "accepted";
      return true;
    }
  }
  if (s.phase === "accepted" && id === "serve") {
    s.phase = "mix";
    mix(s);
    return true;
  }
  if (s.phase === "pour" && id === "ready") {
    s.phase = "play";
    mask(s);
    return true;
  }
  if (s.phase === "play") {
    if (id === "cancel" && s.target >= 0) {
      s.target = -1;
      return true;
    }
    if (/^use:\d{1,2}$/.test(id)) return use(s, Number(id.slice(4)));
    if (/^apply:[012]$/.test(id) && s.target >= 0) {
      if (!use(s, s.target, Number(id.slice(6)))) return false;
      if (s.broken >= 0) resolve(s);
      return true;
    }
    if (/^pickup:[012]$/.test(id)) {
      const i = Number(id.slice(7));
      if (!targetable(s, i)) return false;
      s.selected = i;
      s.phase = "held";
      return true;
    }
  }
  if (s.phase === "coin" && /^(land|stop:[01])$/.test(id)) {
    finishCoin(s, id === "land" ? s.coin.side : Number(id.slice(5)));
    return true;
  }
  if (s.phase === "held") {
    if (id === "putback") {
      s.phase = "play";
      s.selected = -1;
      return true;
    }
    if (id === "consume") {
      s.taken.push(s.selected);
      s.selected = -1;
      if (s.final?.id === "two" && s.taken.length === 1) s.phase = "second";
      else resolve(s);
      return true;
    }
  }
  if (s.phase === "second" && id === "again") {
    s.phase = "play";
    return true;
  }
  if (s.phase === "reveal" && id === "next") {
    afterReveal(s);
    return true;
  }
  if (s.phase === "draw" && id === "collect") {
    afterDraw(s);
    return true;
  }
  if (s.phase === "discard" && /^discard:\d{1,2}$/.test(id)) {
    const i = Number(id.slice(8));
    if (!s.hand[i] || s.hand.length <= HAND_LIMIT) return false;
    s.hand.splice(i, 1);
    credit(s, 3);
    afterDraw(s);
    return true;
  }
  return false;
}
export function snapshot(s) {
  const v = JSON.parse(JSON.stringify(s));
  if (v.phase === "held") step(v, "putback");
  return v;
}
const unique = (a, min, max, ok) =>
  Array.isArray(a) && a.length >= min && a.length <= max && new Set(a).size === a.length && a.every(ok);
function validCard(c) {
  return (
    c &&
    typeof c.id === "string" &&
    Object.hasOwn(CARDS, c.id) &&
    (temp(c.id) ? seq(c.rank, 1, 4) && seq(c.life, 1, 2) : !c.life && !c.rank) &&
    (c.banned == null || c.banned === true) &&
    (c.hidden == null || c.hidden === true)
  );
}
export function validGame(s) {
  if (
    !s ||
    s.version !== 9 ||
    !seq(s.seed, 1, 4294967295) ||
    !seq(s.tier, 1, LAST) ||
    !seq(s.level, 1, LAST) ||
    !seq(s.highest, Math.max(s.tier, s.level), LAST) ||
    ![s.best, s.streak, s.longest, s.clears, s.roundId, s.coins, s.cooldowns, s.draws, s.score, s.paid].every(
      count,
    ) ||
    s.streak > s.longest ||
    !STAKES.includes(s.stake) ||
    !seq(s.cap, 1, current(s).player) ||
    !seq(s.you, 0, 1000) ||
    !seq(s.bot, 0, 2000) ||
    !Array.isArray(s.hand) ||
    s.hand.length > 24 ||
    !s.hand.every(validCard) ||
    !seq(s.progress, 0, 8) ||
    !seq(s.changes, 0, 999999) ||
    !seq(s.played, 0, HAND_LIMIT) ||
    !(s.played ? ACTIVE_CARDS.includes(s.lastCard) : s.lastCard === "") ||
    !count(s.bonus) ||
    !seq(s.target, -1, s.hand.length - 1) ||
    !seq(s.selected, -1, 2) ||
    !seq(s.broken, -1, 2) ||
    !unique(s.taken, 0, 2, (i) => indices.includes(i)) ||
    !Array.isArray(s.boost) ||
    s.boost.length > HAND_LIMIT ||
    !s.boost.every((n) => seq(n, 1, 4)) ||
    !seq(s.extra, 0, 4) ||
    !Array.isArray(s.drawn) ||
    !s.drawn.every((id) => typeof id === "string" && Object.hasOwn(CARDS, id)) ||
    typeof s.both !== "boolean" ||
    typeof s.half !== "boolean" ||
    !seq(s.astra, 0, 257) ||
    !Array.isArray(s.offer) ||
    !Array.isArray(s.cups) ||
    !Array.isArray(s.priority)
  )
    return false;
  for (const ids of [s.rules, s.proposal])
    if (!unique(ids, 0, 2, (k) => Object.hasOwn(RULES, k)) || !compatible(...ids)) return false;
  // Restore an unconfirmed offer without spawning anything. A stale glass,
  // a fabricated card or a revealed opening must not survive a reload.
  const beforePour = ["dock", "mix", "proposal", "accepted"].includes(s.phase);
  if (
    beforePour &&
    (s.cups.length ||
      s.priority.length ||
      s.bonus ||
      s.progress >= 3 ||
      s.report ||
      (s.phase !== "mix" && s.offer.length))
  )
    return false;
  if (
    (beforePour || s.phase === "pour") &&
    (s.played ||
      s.final ||
      s.both ||
      s.half ||
      s.boost.length ||
      s.extra ||
      s.broken !== -1 ||
      s.taken.length ||
      s.target !== -1 ||
      s.selected !== -1 ||
      s.coin ||
      s.hand.length > HAND_LIMIT)
  )
    return false;
  if (!["draw", "discard"].includes(s.phase) && s.drawn.length) return false;
  if (s.phase === "draw" && s.drawn.some((id, i) => s.hand[s.hand.length - s.drawn.length + i]?.id !== id))
    return false;
  if (s.phase === "dock")
    return (
      !s.stake && !s.turn && !s.outcome && !s.hand.length && !s.paid && !s.rules.length && !s.proposal.length
    );
  if (s.hand.some((c) => (c.banned && !has(s, "ban")) || (c.hidden && !has(s, "blind")))) return false;
  if (
    ![
      "mix",
      "proposal",
      "accepted",
      "pour",
      "play",
      "held",
      "second",
      "coin",
      "reveal",
      "draw",
      "discard",
      "result",
    ].includes(s.phase) ||
    !seq(s.turn, 1, 1000000) ||
    !s.roundId ||
    !s.level ||
    (!terminal(s) && s.tier !== s.level)
  )
    return false;
  const resolved = ["reveal", "draw", "discard", "result"].includes(s.phase);
  if (
    s.outcome !== result(s.you, s.bot, current(s).limit, s.cap) ||
    !!s.report !== resolved ||
    (!resolved && s.outcome) ||
    (s.phase === "result" && !terminal(s)) ||
    s.paid !== (terminal(s) ? returnsFor(s, s.outcome) : 0)
  )
    return false;
  if (
    (s.phase === "proposal") !== !!s.proposal.length ||
    (s.phase === "accepted" && !s.rules.length) ||
    (s.allowed && !ACTIVE_CARDS.includes(s.allowed))
  )
    return false;
  if (s.phase === "proposal" || s.phase === "accepted")
    return !s.cups.length && !s.offer.length && s.target < 0;
  if (s.offer.length !== 3 || !s.offer.every(drink)) return false;
  if (s.phase === "mix") return !s.cups.length && s.target === -1 && !s.taken.length;
  if (
    s.cups.length !== 3 ||
    !s.cups.every((c) => c && drink(c.id) && seq(c.value, -99, 257) && typeof c.known === "boolean") ||
    !unique(s.priority, 3, 3, (i) => indices.includes(i))
  )
    return false;
  if (
    !s.played &&
    (s.cups.some((c) => c.known || c.value !== alcohol(s, c.id)) ||
      s.cups
        .map((c) => c.id)
        .sort()
        .join() !== s.offer.slice().sort().join())
  )
    return false;
  if (
    !!s.coin !== (s.phase === "coin") ||
    (s.coin && (!seq(s.coin.rank, 1, 4) || !seq(s.coin.i, 0, 2) || !seq(s.coin.side, 0, 1)))
  )
    return false;
  if ((s.phase === "held") !== (s.selected !== -1) || s.taken.includes(s.selected)) return false;
  if (s.target !== -1 && (s.phase !== "play" || !CARDS[s.hand[s.target].id].aim || !canPlay(s, s.target)))
    return false;
  if (s.final && (!CARDS[s.final.id]?.end || !seq(s.final.rank, 1, 4))) return false;
  if (
    (s.both && s.final?.id !== "bell") ||
    (s.half && s.final?.id !== "two") ||
    (s.broken !== -1) !== (s.final?.id === "break")
  )
    return false;
  if (s.phase === "second" && (s.taken.length !== 1 || s.final?.id !== "two")) return false;
  if (
    (s.phase === "discard" && s.hand.length <= HAND_LIMIT) ||
    (s.hand.length > HAND_LIMIT && !["discard", "draw"].includes(s.phase))
  )
    return false;
  if (!resolved)
    return s.broken === -1 && (s.taken.length === 0 || (s.taken.length === 1 && s.final?.id === "two"));
  const r = s.report;
  if (
    !r ||
    !Array.isArray(r.old) ||
    r.old.length !== 3 ||
    !r.old.every(count) ||
    !Array.isArray(r.delta) ||
    !Array.isArray(r.amounts) ||
    !Array.isArray(r.own) ||
    !Array.isArray(r.rival) ||
    s.taken.length !== (s.broken >= 0 ? 0 : s.final?.id === "two" ? 2 : 1) ||
    r.own.join() !== s.taken.join() ||
    r.rival.join() !==
      s.priority
        .filter((i) => i !== s.broken && !s.taken.includes(i))
        .slice(0, s.both ? 2 : 1)
        .join() ||
    r.delta[0] !== s.you - r.old[0] ||
    r.delta[1] !== s.bot - r.old[1] ||
    r.advance !== r.rival.length * factor(s) ||
    r.offerRule !== (s.progress >= 3 || has(s, "triple"))
  )
    return false;
  for (const [n, ids] of [r.own, r.rival].entries())
    if (r.amounts[n] !== ids.reduce((a, i) => a + s.cups[i].value * factor(s), 0)) return false;
  return !(s.outcome && ["draw", "discard"].includes(s.phase));
}
