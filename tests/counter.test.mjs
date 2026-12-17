import test from "node:test";
import assert from "node:assert/strict";
import { counter, privateSet, shownScore } from "../js/counter.js";
import { CARDS } from "../js/balance.js";
import { panel, duration } from "../js/session.js";
import { custom, resident } from "../js/guest.js";
import { cardIds, duelSounds } from "../tools/theme/ShowSlots.mjs";
import { table, drink } from "./table-fixture.mjs";
const list = () => ({ version: 1, faces: 49, effects: duelSounds.map((k) => [k, 500]) });
const bank = privateSet(JSON.stringify(list()));
test("local supplement indexes all four faces for each card plus the back and both nine-note banks", () => {
  assert.deepEqual(cardIds.slice().sort(), Object.keys(CARDS).sort());
  assert.equal(cardIds.length * 4 + 1, 49);
  assert.equal(bank.size, 38);
  assert.equal(bank.get("score.up.1"), "FSX0100");
  assert.equal(bank.get("score.down.9"), "FSX0117");
  for (const f of [
    (d) => (d.faces = 48),
    (d) => d.effects.shift(),
    (d) => (d.effects[2][0] = "../someFile"),
    (d) => (d.effects[0][0] = "Absent"),
    (d) => (d.effects[2][1] = -4),
    (d) => d.effects.reverse().fill(["Duplicate", 1]),
  ]) {
    const d = list();
    f(d);
    assert.equal(privateSet(JSON.stringify(d)), null);
  }
  assert.equal(privateSet(null), null);
});

function setup({ volume = 80, theme = custom, pack = bank, absent = false } = {}) {
  const calls = [],
    logs = [];
  const m = { ...panel(), theme, fullShow: true };
  const r = { meta: m, lib: {}, pc: {} };
  const c = counter(
    r,
    {
      find: (id) => id,
      prop: (a, k) => a?.[k],
      valid: Boolean,
      asset: (path, type) => {
        assert.equal(type, "SoundWave");
        if (absent && path.includes("FurnaceSound")) throw Error("not mounted");
        return path;
      },
      log: (msg) => logs.push(msg),
      call(o, fn, ...a) {
        if (fn === "GetFSDGameUserSettings") return { volumeSFX: volume };
        assert.equal(fn, "PlaySound2D");
        assert.equal(o, r.lib);
        assert.equal(a[0], r.pc);
        assert.deepEqual(a.slice(4), [0, null, null, false]);
        calls.push({ file: a[1].split("/").at(-1), gain: a[2], pitch: a[3] });
      },
    },
    pack,
  );
  return { m, r, c, calls, logs };
}
function showdown(
  a,
  { offer = ["strong", "strong", "weak"], rules = [], you = 4, bot = 7, level = 46 } = {},
) {
  const s = table({ offer, rules, you, bot, level });
  a.c.update(s, 0);
  drink(s);
  a.m.due = duration(s, a.m);
  return s;
}
test("equal gains play two separate ascending notes with the two score columns, even during a long frame", () => {
  for (const slow of [false, true]) {
    const a = setup();
    const s = showdown(a);
    assert.deepEqual(shownScore(s, a.m, 2460), [4, 7, s.cap]);
    assert.deepEqual(shownScore(s, a.m, 2470), [5, 7, s.cap]);
    assert.deepEqual(shownScore(s, a.m, 4739), [9, 7, s.cap]);
    assert.deepEqual(shownScore(s, a.m, 4740), [9, 8, s.cap]);
    if (slow) a.c.update(s, 5600);
    else
      for (let t = 0; t < 5800; t += 17) {
        a.c.update(s, t);
        a.c.update(s, t);
      }
    const series = slow ? ["FSX0104"] : ["FSX0100", "FSX0101", "FSX0102", "FSX0103", "FSX0104"];
    assert.deepEqual(
      a.calls.map((p) => p.file),
      series.concat(series),
    );
    assert.deepEqual([...new Set(a.calls.map((x) => x.pitch))], [1.02, 0.96]);
    for (const x of a.calls) assert.equal(x.gain, 0.8 * 0.34);
    assert.deepEqual(a.m.shownScore, [9, 12, s.cap]);
    assert.deepEqual(a.logs, []);
  }
});
test("large changes and reductions preserve note order and do not replay the last pitch", () => {
  const a = setup();
  const s = showdown(a, { offer: ["water", "strong", "weak"], rules: ["triple"], you: 11 });
  for (let t = 1; t < 5800; t += 25) a.c.update(s, t);
  assert.deepEqual(
    a.calls.map((c) => c.file),
    [
      ...Array.from({ length: 9 }, (_, i) => "FSX01" + String(9 + i).padStart(2, "0")),
      ...Array.from({ length: 9 }, (_, i) => "FSX010" + i),
    ],
  );
  assert.deepEqual(a.m.shownScore, [2, 22, s.cap]);
});
test("neither a reload, switching tables, redraws nor pause create synthetic scoring sounds", () => {
  const a = setup();
  const s = showdown(a);
  a.m.paused = true;
  a.c.update(s, 3000);
  a.c.notify("resume", s, 5000);
  a.m.paused = false;
  a.c.update(s, 5200);
  assert.equal(a.calls.length, 0);
  a.c.reset();
  a.c.update(s, 5500);
  assert.equal(a.calls.length, 0);
  s.phase = "mix";
  s.turn++;
  s.bot = s.you = 0;
  a.c.update(s, 6000);
  assert.equal(a.calls.length, 0);
  a.c.notify("book", s, 6050);
  a.m.booking = true;
  a.c.update(s, 6100);
  assert.equal(a.calls.length, 0);
});
test("stock clicks survive a missing soundbank and base theme without overriding volume, mute or menu", () => {
  for (const cfg of [{ theme: resident }, { pack: null }, { absent: true }]) {
    const a = setup(cfg),
      s = showdown(a);
    a.c.update(s, 5800);
    assert.deepEqual(
      a.calls.map((c) => c.file),
      ["CleanUISingleG_1", "CleanUISingleG_1"],
    );
  }
  for (const mode of ["zero", "muted", "menu", "paused", "error"]) {
    const a = setup({ volume: mode === "zero" ? 0 : 50 });
    const s = showdown(a);
    a.m[mode] = true;
    a.c.notify("lock", s, 2300);
    a.c.update(s, 5700);
    assert.equal(a.calls.length, 0);
  }
});
test("card and menu sounds do not reset or stop either score channel", () => {
  const a = setup(),
    s = showdown(a);
  s.lastCard = "check";
  a.c.notify("use", s, 90);
  a.c.update(s, 3000);
  a.c.notify("force", s, 3300);
  a.c.update(s, 5500);
  assert.deepEqual(
    a.calls.map((c) => c.file),
    [bank.get("trick.check"), "FSX0104", bank.get("coins.lose"), "FSX0104"],
  );
});
