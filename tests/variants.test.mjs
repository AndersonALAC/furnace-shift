import test from "node:test";
import assert from "node:assert/strict";
import { direction, variantLevel } from "../js/variants.js";
import { acts } from "../js/show.js";

test("five levels select their own strong/weak, tenth-turn and final takes", () => {
  assert.equal(direction(1, 17)["Result.Weak"], "FLIP_RESULT_A_TYPEB_01");
  for (const [level, step] of [
    [1, 9],
    [2, 9],
    [3, 14],
    [5, 19],
  ]) {
    assert.equal(direction(level, step - 1).phase, 0);
    assert.equal(direction(level, step).phase, 1);
  }
  assert.equal(direction(3, 41).Suggest, "SUGGEST_A_TYPEC");
  assert.equal(direction(3, 41).Cheers, "CHEERS_A_TYPEB");
  assert.equal(direction(4, 0).Idle, "STANDBY_A_TYPEC_03");
  assert.equal(direction(4, 36).Idle, "STANDBY_A_TYPEC_01");
  assert.equal(variantLevel(5, 7, 27, 10).phase, 4);
  assert.equal(variantLevel(5, 7, 27, 11).phase, 1);
  assert.equal(variantLevel(5, 22, 27, 11).phase, 3);
  for (let l = 1; l <= 5; l++)
    for (let p = 0; p <= 82; p++)
      for (const tenth of [false, true]) {
        const d = direction(l, p, tenth);
        for (const [slot, name] of Object.entries(d))
          if (slot !== "phase") assert.ok(acts.includes(name), slot + " " + name);
        assert.ok(d["Drink.Strong"].endsWith("_02"));
        assert.ok(d["Drink.Weak"].endsWith("_01"));
      }
});
