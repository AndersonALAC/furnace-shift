import { writeFileSync } from "node:fs";
import { TABLE, policyNames } from "./table.mjs";
import { solve, series } from "./solve.mjs";
import { benchmark } from "./current.mjs";
const wagers = Object.keys(policyNames).map((policy) => {
  const r = solve(TABLE, policy);
  console.log(
    policy,
    (r.decisive * 100).toFixed(2),
    r.gain.toFixed(2),
    r.turns.toFixed(2),
    r.plays.toFixed(2),
  );
  return r;
});
const old = ["blind", "lamp", "one", "chain", "search", "hard"].map((p) => benchmark(p, 100000));
const pace = wagers.find((x) => x.policy === "pace");
const winningOnly = Math.round(100 + (pace.gain - 100 * (pace.win - pace.loss)) / pace.win);
const payOnly = series(pace.joint, { ...TABLE, win: winningOnly, tier: [0, 0] });
const result = { table: TABLE, wagers, old, winningOnly, payOnly };
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(result, null, 2) + "\n");
console.log("Win-only net prize", winningOnly, payOnly);
