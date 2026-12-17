import { initial, snapshot, validGame, open, terminal, step } from "./game.js";
import { exchangeError, transfer, walletDelta } from "./exchange.js";

// Two alternating, verified records. The files belong to the mod; only the
// in-game wallet is allowed to debit or credit the native save.
export function fingerprint(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}
export function profileKeys(base, source) {
  const normalized = (s) =>
    String(s || "")
      .trim()
      .replace(/\\/g, "/")
      .split("/")
      .pop()
      .replace(/\.sav$/i, "")
      .toLowerCase();
  const root = normalized(base),
    slot = normalized(source) || root;
  const id = root.match(/^([0-9]{6,})[_-]/)?.[1] || root || slot;
  return { owner: id ? fingerprint(id) : "local", slot: slot ? fingerprint(slot) : "" };
}
const integer = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
const locked = "结算待核对，请回开桌存档";
const failed = "酒局保存失败，请检查磁盘";
function envelope(row) {
  const body = JSON.stringify(row);
  return JSON.stringify({ body, checksum: fingerprint(body) });
}
// Read 0.8 journals without writing at boot. A paid unfinished duel carries
// its existing buy-in to the first menu. New mechanics cannot represent an
// old half-revealed deal, so an old practice session returns to the counter.
function convert(row) {
  const old = row.state;
  if (
    !old ||
    !integer(old.best) ||
    !integer(old.roundId) ||
    !Number.isInteger(old.seed) ||
    old.seed < 1 ||
    old.seed > 0xffffffff ||
    ![0, 100, 300, 500].includes(old.stake) ||
    !["dock", "play", "pour", "reveal", "result"].includes(old.phase) ||
    !["", "win", "loss", "draw"].includes(old.outcome) ||
    old.version != null
  )
    return null;
  const fresh = initial(old.seed, old.best);
  fresh.roundId = old.roundId;
  fresh.longest = integer(old.longest) ? old.longest : 0;
  if (old.stake && !old.outcome && old.phase !== "dock") {
    if (!row.slot || !old.roundId) return null;
    fresh.roundId--;
    step(fresh, "start:" + old.stake);
  }
  return { ...row, state: fresh };
}
function readRow(raw, owner) {
  try {
    const { body, checksum } = JSON.parse(raw);
    if (typeof body !== "string" || checksum !== fingerprint(body)) return null;
    const row = JSON.parse(body);
    if (
      ![3, 4].includes(row.schema) ||
      row.owner !== owner ||
      !integer(row.seq) ||
      typeof row.slot !== "string"
    )
      return null;
    if (row.schema === 3) return convert(row);
    // 0.9's 5-point Breakthrough slot was called blackout. Keep the
    // actual card, value, roll and escrow when a table is resumed.
    if (Array.isArray(row.state?.offer))
      row.state.offer = row.state.offer.map((id) => (id === "blackout" ? "flint" : id));
    if (Array.isArray(row.state?.cups))
      for (const cup of row.state.cups) if (cup?.id === "blackout") cup.id = "flint";
    if (!validGame(row.state)) return null;
    const t = row.pending;
    if (t) {
      if (!row.slot || !integer(t.before) || !integer(t.after)) return null;
      if (transfer(t.kind)) {
        // A receipt contains the post-exchange state and both balances.
        // Reconstruct the pre-exchange purse to verify the exact quoted rate.
        const delta = t.after - t.before;
        const original = { ...row.state, coins: t.coins };
        if (
          !integer(t.coins) ||
          t.coins - delta !== row.state.coins ||
          exchangeError(original, t.kind, t.before) ||
          walletDelta(original, t.kind) !== delta
        )
          return null;
        return row;
      }
      if (
        t.kind !== undefined ||
        !row.state.stake ||
        t.after - t.before !== (terminal(row.state) ? row.state.paid : -row.state.stake) ||
        (terminal(row.state)
          ? row.state.phase !== "reveal"
          : row.state.turn !== 1 || row.state.phase !== "mix" || row.state.outcome)
      )
        return null;
    }
    return row;
  } catch {
    return null;
  }
}
export function ledger(io) {
  const files = [0, 1].map((i) => "table-" + io.owner + "-" + i + ".json");
  let seq = 0,
    live = null;
  const checkSlot = (slot) => {
    if (!slot || slot !== io.slot || !io.current()) throw Error(locked);
  };
  function save(state, slot, pending = null) {
    // If a second instance wrote a newer deal, the player must re-read it
    // before changing either the wallet or the table again.
    const disk =
      files
        .map((k) => readRow(io.read(k), io.owner))
        .filter(Boolean)
        .sort((a, b) => b.seq - a.seq)[0] || null;
    if (JSON.stringify(disk) !== JSON.stringify(live)) throw Error("酒局已更新，请重新读取");
    const row = { schema: 4, owner: io.owner, slot, seq: seq + 1, state, pending };
    const text = envelope(row),
      path = files[row.seq % 2];
    if (!io.write(path, text) || io.read(path) !== text) throw Error(failed);
    seq = row.seq;
    live = row;
  }
  function balance() {
    const n = io.balance();
    if (!integer(n)) throw Error("信用点余额不可用");
    return n;
  }
  function finish() {
    const { pending: t, state, slot } = live;
    checkSlot(slot);
    const before = balance();
    if (before === t.before) {
      // An interrupted intent is replayable only while its original balance
      // and save revision are intact. A completed edit is never applied again.
      const rev = io.revision();
      if (t.revision != null && rev != null && rev > t.revision) throw Error(locked);
      io.change(t.after - t.before);
    } else if (before !== t.after) throw Error(locked);
    if (balance() !== t.after) throw Error("余额变动未确认，结算已暂停");
    io.flush();
    if (balance() !== t.after) throw Error(locked);
    save(state, slot);
    // A torn write can now fall back to a second committed receipt instead of
    // a stale intent. At least one copy has already been read back successfully.
    try {
      save(state, slot);
    } catch {}
  }
  function load() {
    const raw = files.map((k) => io.read(k));
    const rows = raw
      .map((t) => readRow(t, io.owner))
      .filter(Boolean)
      .sort((a, b) => b.seq - a.seq);
    live = rows[0] || null;
    if (!live) {
      if (raw.some((t) => t != null)) throw Error("酒局记录损坏，已停止写入");
      seq = 0;
      return initial(Date.now(), Number(io.read("best.txt")));
    }
    seq = live.seq;
    if (live.schema === 3 && live.pending) throw Error("请在旧版完成待确认的信用点结算");
    if (live.pending) finish();
    const s = live.state;
    if (open(s) && s.stake && !terminal(s)) checkSlot(live.slot);
    return snapshot(s);
  }
  // All callers commit a copy before publishing it to the world. Pickup and
  // putback are transient: the last durable snapshot still has the full mug.
  function commit(prev, next) {
    const state = snapshot(next);
    if (!validGame(state)) throw Error("酒局状态无效");
    if (live?.pending) throw Error(locked);
    if (live && JSON.stringify(live.state) !== JSON.stringify(snapshot(prev))) throw Error("酒局状态已变化");
    const started = next.roundId === prev.roundId + 1;
    const ended = !started && !terminal(prev) && terminal(state);
    if (started && (open(prev) || state.phase !== "mix" || state.turn !== 1)) throw Error("当前无法开桌");
    if (!started && (state.stake !== prev.stake || state.roundId !== prev.roundId)) throw Error("押金已变化");
    if (
      ended &&
      ((prev.phase !== "held" &&
        !(prev.phase === "play" && state.broken >= 0 && prev.hand[prev.target]?.id === "break")) ||
        state.phase !== "reveal")
    )
      throw Error("未确认喝酒");
    const slot = state.stake ? (started ? io.slot : live?.slot) : "";
    if (state.stake && (!terminal(prev) || started)) checkSlot(slot);
    const delta = started ? -state.stake : ended ? state.paid : 0;
    if (!delta) {
      save(state, slot);
      return;
    }
    const before = balance(),
      after = before + delta;
    if (after < 0) throw Error("信用点不足");
    if (!integer(after)) throw Error("余额超出范围");
    save(state, slot, { before, after, revision: io.revision() });
    finish();
  }
  function exchange(prev, kind) {
    if (!transfer(kind) || live?.pending || !live) throw Error(locked);
    const state = snapshot(prev);
    if (
      !validGame(state) ||
      JSON.stringify(live.state) !== JSON.stringify(state) ||
      state.phase !== prev.phase
    )
      throw Error("酒局状态已变化");
    const slot = state.stake && !terminal(state) ? live.slot : io.slot;
    checkSlot(slot);
    const before = balance(),
      reason = exchangeError(state, kind, before);
    if (reason) throw Error(reason);
    const delta = walletDelta(state, kind),
      coins = state.coins;
    state.coins -= delta;
    save(state, slot, { kind, coins, before, after: before + delta, revision: io.revision() });
    finish();
    return snapshot(state);
  }
  return { load, commit, exchange, balance, hasPending: () => !!live?.pending };
}
