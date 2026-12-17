import test from "node:test";
import assert from "node:assert/strict";
import { step, snapshot, validGame } from "../js/game.js";
import { ledger, profileKeys, fingerprint } from "../js/ledger.js";

function memory(balance = 2000) {
  const obj = {
    ...profileKeys("9876543_Player", "main"),
    files: new Map(),
    money: balance,
    changes: [],
    rev: 5,
    same: true,
    write(k, t) {
      this.files.set(k, t);
      return true;
    },
    read(k) {
      return this.files.get(k) ?? null;
    },
    change(d) {
      this.changes.push(d);
      this.money += d;
    },
    current() {
      return this.same;
    },
    balance() {
      return this.money;
    },
    flush() {
      this.rev++;
    },
    revision() {
      return this.rev;
    },
  };
  return obj;
}
const mutate = (b, s, ...ids) => {
  for (const id of ids) {
    const old = structuredClone(s);
    assert.ok(step(s, id), "invalid " + id + " from " + old.phase);
    if (!id.startsWith("pickup:") && id !== "putback") b.commit(old, s);
  }
  return s;
};
function table(io, amount = 100) {
  const b = ledger(io),
    s = b.load();
  s.seed = 918524;
  mutate(
    b,
    s,
    "start:" + amount,
    "order",
    "lock",
    "ready",
    "pickup:1",
    "consume",
    "next",
    "collect",
    "lock",
    "ready",
  );
  return { s, b };
}
function beforeResult(io) {
  const { b, s } = table(io);
  mutate(b, s, "pickup:1");
  const draft = structuredClone(s);
  assert.ok(step(draft, "consume"));
  assert.equal(draft.outcome, "win");
  return { b, s, draft };
}
test("global identity survives class, path and slot changes, separate accounts never share files", () => {
  const a = profileKeys("1234567_Player", "folder/One.sav");
  assert.deepEqual(a, profileKeys("1234567_Player.sav", "ONE"));
  assert.deepEqual(a, profileKeys("1234567_Primary", "folder\\One"));
  assert.equal(a.owner, profileKeys("1234567_Main", "two").owner);
  assert.notEqual(a.slot, profileKeys("1234567_Player", "two").slot);
  assert.notEqual(a.owner, profileKeys("7654321_Player", "one").owner);
  assert.equal(profileKeys("", "").slot, "");
  const io = memory();
  io.files.set("best.txt", "877");
  const { s, b } = table(io, 0);
  assert.equal(s.best, 877);
  assert.equal(io.rev, 5);
  assert.deepEqual(io.changes, []);
  mutate(b, s, "pickup:1");
  io.slot = "other";
  assert.deepEqual(ledger(io).load(), snapshot(s));
  assert.equal(io.files.get("best.txt"), "877");
  io.owner = "another";
  assert.equal(ledger(io).load().roundId, 0);
});
test("a wager and payout post once despite re-entering, carrying a glass or reloading on reveal", () => {
  const io = memory();
  const { b, s, draft } = beforeResult(io);
  assert.equal(s.phase, "held");
  assert.equal(ledger(io).load().phase, "play");
  assert.deepEqual(io.changes, [-100]);
  assert.equal(io.rev, 6);
  b.commit(s, draft);
  assert.throws(() => b.commit(s, draft), /状态已变化/);
  assert.deepEqual(ledger(io).load(), draft);
  assert.deepEqual(ledger(io).load(), draft);
  assert.deepEqual(io.changes, [-100, draft.paid]);
  assert.equal(io.rev, 7);
  assert.equal(io.money, 1900 + draft.paid);
  mutate(b, draft, "next");
  assert.equal(ledger(io).load().phase, "result");
  io.slot = "other";
  assert.equal(ledger(io).load().tier, draft.tier);
  assert.deepEqual(io.changes, [-100, draft.paid]);
});
test("a refresh and a full free game only update table files", () => {
  const io = memory(),
    { b, s } = table(io, 0);
  mutate(b, s, "pickup:1", "consume", "next");
  assert.equal(s.phase, "result");
  assert.equal(s.paid, 0);
  assert.deepEqual(io.changes, []);
  assert.equal(io.rev, 5);
  assert.deepEqual(ledger(io).load(), s);
  assert.equal(io.files.size, 2);
});
test("refuse overdrafts, mismatched saves, invalid tokens, ambiguous balances and unwritable journals", () => {
  for (const kind of ["poor", "slot", "current", "disk", "claimed", "over"]) {
    const io = memory(kind === "poor" ? 20 : 2000),
      b = ledger(io),
      s = b.load(),
      draft = structuredClone(s);
    step(draft, "start:100");
    if (kind === "slot") io.slot = "";
    if (kind === "current") io.same = false;
    if (kind === "disk") io.write = () => false;
    if (kind === "claimed") io.write = () => true;
    if (kind === "over") io.money = 2 ** 31;
    assert.throws(() => b.commit(s, draft));
    assert.deepEqual(io.changes, []);
  }
  const io = memory(),
    { s, b } = table(io);
  const old = structuredClone(s);
  io.slot = "other";
  assert.throws(() => ledger(io).load(), /开桌存档/);
  assert.ok(step(s, "use:0"));
  assert.throws(() => b.commit(old, s), /开桌存档/);
  assert.deepEqual(io.changes, [-100]);
});
for (const kind of ["stake", "payout"])
  for (const when of ["before change", "after change", "during flush", "after flush", "after receipt"]) {
    test(kind + " interruption " + when + " restores exactly one confirmed wallet edit", () => {
      const io = memory();
      let b, s, draft;
      if (kind === "payout") ({ b, s, draft } = beforeResult(io));
      else {
        b = ledger(io);
        s = b.load();
        draft = structuredClone(s);
        step(draft, "start:500");
      }
      const delta = kind === "stake" ? -500 : draft.paid;
      const startMoney = io.money,
        edits = io.changes.slice();
      const { change, flush, write } = io;
      const crash = () => {
        throw Error("interrupt");
      };
      let writes = 0;
      io.change = function (d) {
        if (when === "before change") crash();
        change.call(io, d);
        if (when === "after change") crash();
      };
      io.flush = function () {
        if (when === "during flush") crash();
        flush.call(io);
        if (when === "after flush") crash();
      };
      io.write = function (...args) {
        write.apply(io, args);
        writes++;
        if (when === "after receipt" && writes === 2) crash();
        return true;
      };
      assert.throws(() => b.commit(s, draft), /interrupt/);
      Object.assign(io, { change, flush, write });
      for (let i = 0; i < 4; i++) assert.deepEqual(ledger(io).load(), draft);
      assert.equal(io.money, startMoney + delta);
      assert.deepEqual(io.changes, [...edits, delta]);
    });
  }
test("unknown transaction state is held for reconciliation instead of replayed", () => {
  for (const problem of ["slot", "balance", "advanced"]) {
    const io = memory(),
      b = ledger(io),
      s = b.load(),
      x = structuredClone(s);
    step(x, "start:100");
    const change = io.change;
    io.change = () => {
      throw Error("stop");
    };
    assert.throws(() => b.commit(s, x), /stop/);
    io.change = change;
    if (problem === "slot") io.slot = "other";
    if (problem === "balance") io.money++;
    if (problem === "advanced") io.rev++;
    assert.throws(() => ledger(io).load(), /核对/);
    assert.deepEqual(io.changes, []);
  }
});
test("a torn receipt falls back to the other copy, corrupt or impossible states are never accepted", () => {
  const io = memory(),
    { s, b, draft } = beforeResult(io);
  b.commit(s, draft);
  const paths = [...io.files.keys()].sort(
    (a, b) => JSON.parse(JSON.parse(io.read(b)).body).seq - JSON.parse(JSON.parse(io.read(a)).body).seq,
  );
  io.write(paths[0], "{");
  assert.deepEqual(ledger(io).load(), draft);
  const r = JSON.parse(JSON.parse(io.read(paths[1])).body);
  r.state.cups = [0, 3, 4];
  const body = JSON.stringify(r);
  io.write(paths[1], JSON.stringify({ body, checksum: fingerprint(body) }));
  assert.throws(() => ledger(io).load(), /损坏/);
  assert.deepEqual(io.changes, [-100, draft.paid]);
  for (const key of [
    "seed",
    "tier",
    "stake",
    "hand",
    "offer",
    "priority",
    "report",
    "outcome",
    "paid",
    "selected",
    "turn",
  ]) {
    const state = structuredClone(draft);
    state[key] = undefined;
    assert.equal(validGame(state), false, key);
  }
});
test("two open instances cannot both collect a stake or settle the same table", () => {
  const io = memory();
  const a = ledger(io),
    b = ledger(io);
  const first = a.load(),
    other = b.load();
  mutate(a, first, "start:300");
  assert.throws(() => mutate(b, other, "start:300"), /酒局已更新/);
  assert.deepEqual(io.changes, [-300]);
  const second = memory();
  const { s, b: x, draft } = beforeResult(second),
    y = ledger(second);
  const prev = y.load();
  step(prev, "pickup:1");
  x.commit(s, draft);
  assert.throws(() => y.commit(prev, draft), /酒局已更新/);
  assert.deepEqual(second.changes, [-100, draft.paid]);
});
test("0.8 saves migrate without charging an old wager again or keeping a revealed practice cup", () => {
  for (const stake of [0, 100]) {
    const io = memory();
    const path = "table-" + io.owner + "-1.json";
    const row = {
      schema: 3,
      owner: io.owner,
      seq: 1,
      slot: stake ? io.slot : "",
      state: {
        seed: 0xf1234321,
        roundId: 7,
        stake,
        best: 811,
        longest: 2,
        phase: "play",
        outcome: "",
        cups: [1, 3, 5],
      },
      pending: null,
    };
    const write = () => {
      const body = JSON.stringify(row);
      io.write(path, JSON.stringify({ body, checksum: fingerprint(body) }));
    };
    write();
    const prior = io.read(path);
    const b = ledger(io),
      s = b.load();
    assert.equal(io.read(path), prior);
    assert.equal(s.best, 811);
    assert.equal(s.roundId, 7);
    assert.equal(s.phase, stake ? "mix" : "dock");
    assert.equal(s.stake, stake);
    assert.equal(s.cups.length, 0);
    assert.deepEqual(io.changes, []);
    if (!stake) mutate(b, s, "start:0");
    mutate(b, s, "order", "lock", "ready");
    assert.deepEqual(ledger(io).load(), s);
    assert.deepEqual(io.changes, []);
    io.files.clear();
    row.pending = { before: 1999, after: 1899, revision: 1 };
    write();
    assert.throws(() => ledger(io).load(), /旧版/);
    assert.deepEqual(io.changes, []);
  }
});
test("a draw is a prepaid retry, saves between each step do not confuse it with a new credit receipt", () => {
  const io = memory();
  const book = ledger(io);
  const s = book.load();
  const saved = structuredClone(s);
  step(s, "start:100");
  s.you = 16;
  s.bot = 5;
  s.offer = ["weak", "weak", "weak"];
  book.commit(saved, s);
  mutate(book, s, "lock", "ready", "pickup:1", "consume");
  assert.equal(s.outcome, "draw");
  assert.deepEqual(ledger(io).load(), s);
  mutate(book, s, "next", "order");
  assert.equal(s.phase, "mix");
  assert.deepEqual(ledger(io).load(), s);
  assert.deepEqual(io.changes, [-100]);
  io.slot = "other";
  assert.throws(() => ledger(io).load(), /开桌存档/);
});
test("a shattered glass can end a prepaid game once without creating a held item", () => {
  const io = memory(),
    book = ledger(io),
    s = book.load(),
    saved = structuredClone(s);
  step(s, "start:100");
  s.hand = [{ id: "break" }];
  s.you = 2;
  s.bot = 5;
  s.offer = ["weak", "weak", "weak"];
  book.commit(saved, s);
  mutate(book, s, "lock", "ready", "use:0", "apply:1");
  assert.equal(s.outcome, "win");
  assert.equal(s.report.own.length, 0);
  assert.deepEqual(ledger(io).load(), s);
  mutate(book, s, "next");
  assert.deepEqual(io.changes, [-100, 180]);
});

test("upgrading a paid 0.9 Blackout preserves the rolled Breakthrough and never charges twice", () => {
  const io = memory(),
    b = ledger(io),
    s = b.load();
  mutate(b, s, "start:100");
  s.offer = ["flint", "strong", "weak"];
  assert.ok(step(s, "lock"));
  assert.ok(step(s, "ready"));
  const legacy = structuredClone(s);
  legacy.offer[0] = "blackout";
  legacy.cups.find((c) => c.id === "flint").id = "blackout";
  const body = JSON.stringify({
    schema: 4,
    owner: io.owner,
    slot: io.slot,
    seq: 42,
    state: legacy,
    pending: null,
  });
  io.files.set("table-" + io.owner + "-0.json", JSON.stringify({ body, checksum: fingerprint(body) }));
  const reopened = ledger(io),
    r = reopened.load();
  assert.deepEqual(r, s);
  const i = r.cups.findIndex((c) => c.id === "flint");
  assert.equal(r.cups[i].value, 5);
  mutate(reopened, r, "pickup:" + i, "consume", "next");
  assert.deepEqual(r.drawn, ["break"]);
  assert.deepEqual(io.changes, [-100]);
});

test("deposit/cash conserve credits plus coins, including triple rules and coin balances above 999", () => {
  for (const factor of [1, 2, 3]) {
    const io = memory(19);
    const b = ledger(io),
      s = b.load();
    s.coins = 998;
    const mix = structuredClone(s);
    assert.ok(step(mix, "start:0"));
    mix.rules = factor === 3 ? ["triple"] : factor === 2 ? ["double"] : [];
    b.commit(s, mix);
    const bought = b.exchange(mix, "deposit");
    assert.equal(bought.coins, 1003);
    assert.equal(io.money, 14);
    assert.deepEqual(bought.rules, mix.rules);
    assert.deepEqual(bought.offer, mix.offer);
    assert.equal(bought.seed, mix.seed);
    assert.equal(walletTotal(), 1017);
    function walletTotal() {
      return ledger(io).load().coins + io.money;
    }
    const paid = b.exchange(bought, "cash");
    assert.equal(paid.coins, 953);
    assert.equal(io.money, 64);
    assert.equal(walletTotal(), 1017);
    assert.deepEqual(io.changes, [-5, 50]);
    assert.throws(() => b.exchange(paid, "cashAll"));
    assert.throws(() => b.exchange(paid, "cash:500"));
    assert.deepEqual(io.changes, [-5, 50]);
  }
});

test("no second conversion on a stale table, foreign slot, unresolved crash or held mug", () => {
  const io = memory(5),
    { b, s } = table(io, 0);
  const old = ledger(io),
    a = old.load();
  const held = structuredClone(s);
  assert.ok(step(held, "pickup:1"));
  assert.throws(() => b.exchange(held, "deposit"));
  const paid = b.exchange(s, "deposit");
  assert.throws(() => old.exchange(a, "cash"));
  assert.throws(() => b.exchange(paid, "deposit"), /信用点不足/);
  assert.deepEqual(io.changes, [-5]);
  const store = io.write;
  io.write = () => false;
  assert.throws(() => b.exchange(paid, "cash"), /保存失败/);
  io.write = store;
  assert.deepEqual(io.changes, [-5]);
  io.flush = () => {
    throw Error("lost flush");
  };
  assert.throws(() => b.exchange(paid, "cash"), /lost flush/);
  assert.ok(b.hasPending());
  const original = io.slot;
  io.slot = "other";
  io.flush = () => io.rev++;
  assert.throws(() => ledger(io).load(), /待核对/);
  io.slot = original;
  const once = ledger(io).load();
  assert.equal(once.coins, Math.max(0, paid.coins - 50));
  assert.deepEqual(ledger(io).load(), once);
  assert.deepEqual(io.changes, [-5, Math.min(50, paid.coins)]);
});

test("an interrupted deposit replays once only on its original balance and revision", () => {
  for (const changed of [true, false]) {
    const io = memory(17),
      { b, s } = table(io, 0);
    const change = io.change;
    io.change = () => {
      throw Error("power failure");
    };
    assert.throws(() => b.exchange(s, "deposit"), /power failure/);
    assert.equal(io.money, 17);
    io.change = change;
    if (changed) {
      io.rev++;
      assert.throws(() => ledger(io).load(), /待核对/);
      assert.equal(io.money, 17);
    } else {
      for (let i = 0; i < 3; i++) assert.equal(ledger(io).load().coins, s.coins + 5);
      assert.equal(io.money, 12);
      assert.deepEqual(io.changes, [-5]);
    }
  }
});
