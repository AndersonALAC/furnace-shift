import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { policyNames, TABLE } from "./table.mjs";
import { series } from "./solve.mjs";
const here = (file) => new URL(file, import.meta.url);
const db = JSON.parse(readFileSync(here("results.json"), "utf8"));
assert.deepEqual(db.table, TABLE, "Run evaluate.mjs after changing the table");
assert.deepEqual(
  db.wagers.map((row) => row.policy),
  Object.keys(policyNames),
  "Run evaluate.mjs after changing policies",
);
const data = db.wagers.map((row) => ({
  name: policyNames[row.policy],
  policy: row.policy,
  decisive: row.decisive,
  win: row.win,
  loss: row.loss,
  draw: row.draw,
  first: row.first,
  second: row.second,
  joint: row.joint,
  series: row.series,
  flat: series(row.joint, { ...db.table, win: db.winningOnly, tier: [0, 0] }),
}));
const out = readFileSync(here("report.html"), "utf8")
  .replace("/*DATA*/[]", JSON.stringify(data))
  .replaceAll("__FLAT__", String(db.winningOnly));
mkdirSync(here("../../../dist/"), { recursive: true });
writeFileSync(here("../../../dist/FurnaceShift-Odds.html"), out);
