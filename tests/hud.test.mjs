import test from "node:test";
import assert from "node:assert/strict";
import { awards, barHud, drawTime } from "../js/hud.js";

function game() {
  return {
    phase: "draw",
    you: 15,
    cap: 25,
    rules: [],
    hand: [{ id: "two" }, { id: "check" }, { id: "liver", rank: 3, life: 2 }],
    drawn: ["check", "liver"],
  };
}
function scene(t) {
  const prev = globalThis.FindAllOf;
  t.after(() => {
    if (prev === undefined) delete globalThis.FindAllOf;
    else globalThis.FindAllOf = prev;
  });
  const normal = { name: "PotsOGold" };
  const pc = { name: "owner" };
  const icon = { Brush: { ResourceObject: normal }, RenderTransform: { Scale: { X: 1, Y: 1 } } };
  const animation = { name: "BeerBuffAnimation_INST" };
  const hud = {
    owner: pc,
    Usable: { alpha: 0.75 },
    BS_UsableItem_384: { alpha: 1 },
    UI_BeerBuff_Spacerig: { BuffImage: icon },
    BeerBuffAnimation: animation,
  };
  const other = { ...hud, owner: { name: "team" }, UI_BeerBuff_Spacerig: { BuffImage: {} } };
  const calls = [],
    plays = [];
  const r = { pc, stage: { cardArt: (name) => ({ name }) }, meta: {} };
  const valid = (o) => !!o && !o.dead;
  globalThis.FindAllOf = (k) => (k === "HUD_SpaceRig_C" ? [other, hud] : []);
  const reward = barHud(r, {
    name: (o) => o?.name,
    safe: (f) => f(),
    valid,
    prop: (o, k) => o?.[k],
    log: (m) => assert.fail(m),
    rowTexture: (row) => ({ name: "icon-" + row.beer }),
    call: (o, k, ...args) => {
      calls.push(k);
      switch (k) {
        case "IsInViewport":
          return !o.detached;
        case "GetOwningPlayer":
          return o.owner;
        case "GetRenderOpacity":
          return o.alpha;
        case "SetRenderOpacity":
          o.alpha = args[0];
          break;
        case "GetEndTime":
          return 2.30005;
        case "IsAnimationPlaying":
          return o.playing;
        case "PlayAnimation":
          assert.strictEqual(o, hud);
          assert.strictEqual(args[0], animation);
          assert.equal(args[2], 1);
          assert.ok(args[5]);
          plays.push(icon.Brush.ResourceObject.name);
          hud.playing = true;
          return {};
        case "StopAnimation":
          hud.playing = false;
          break;
        case "SetBrushFromTexture":
          o.Brush.ResourceObject = args[0];
          break;
        case "SetRenderScale":
          o.RenderTransform.Scale = args[0];
          break;
        default:
          assert.fail(k);
      }
    },
  });
  return { reward, hud, r, icon, calls, plays, normal };
}

test("only cards actually kept after a sip enter the HUD queue, with the active rank and mask", () => {
  const s = game();
  assert.deepEqual(awards(s), [
    { art: "check-2", beer: "weak" },
    { art: "liver-3", beer: "giant" },
  ]);
  s.hand.at(-2).hidden = true;
  assert.deepEqual(awards(s)[0], { art: "back", beer: null });
  assert.deepEqual(awards({ ...s, phase: "reveal" }), []);
  assert.deepEqual(awards({ ...s, drawn: [] }), []);
  assert.ok(drawTime(2) > 2 * 1100);
});

test("each draw uses the owning rig HUD once, in order, and restores the original brush and proportions", (t) => {
  const { reward, hud, r, icon, plays, calls, normal } = scene(t);
  reward.show(game(), 2);
  r.meta.menu = true;
  reward.update(5);
  assert.equal(plays.length, 0);
  r.meta.menu = false;
  hud.playing = true;
  reward.update(50);
  assert.equal(plays.length, 0);
  hud.playing = false;
  reward.update(240);
  reward.update(710);
  assert.deepEqual(plays, ["check-2"]);
  assert.equal(icon.RenderTransform.Scale.X, 320 / 566);
  hud.playing = false;
  reward.update(1480);
  assert.deepEqual(plays, ["check-2", "liver-3"]);
  hud.playing = false;
  reward.update(2970);
  assert.strictEqual(icon.Brush.ResourceObject, normal);
  assert.deepEqual(icon.RenderTransform.Scale, { X: 1, Y: 1 });
  assert.equal(calls.includes("StopAnimation"), false);
});

test("a spectator cannot receive the draw while the owner's HUD is detached", (t) => {
  const { hud, reward, icon, plays, normal } = scene(t);
  hud.detached = true;
  reward.show(game(), 0);
  reward.update(0);
  reward.update(120);
  assert.deepEqual(plays, []);
  assert.strictEqual(icon.Brush.ResourceObject, normal);
  hud.detached = false;
  reward.update(285);
  assert.deepEqual(plays, ["check-2"]);
  reward.reset();
  reward.update(8000);
  assert.deepEqual(plays, ["check-2"], "no late popup after leaving the draw phase");
});

test("the stock label fallback stays square and interrupting never cancels somebody else's animation", (t) => {
  const { reward, hud, r, icon, plays, normal } = scene(t);
  r.stage.cardArt = () => null;
  reward.show(game(), 0);
  reward.update(0);
  assert.deepEqual(plays, ["icon-weak"]);
  assert.equal(icon.RenderTransform.Scale.X, 1);
  reward.reset();
  assert.equal(hud.playing, false);
  assert.strictEqual(icon.Brush.ResourceObject, normal);
  reward.show(game(), 800);
  reward.update(800);
  const switched = (icon.Brush.ResourceObject = { name: "NativeBuff" });
  reward.update(900);
  reward.reset();
  assert.strictEqual(icon.Brush.ResourceObject, switched);
  assert.equal(hud.playing, true);
});

test("map travel drops references without dispatching to the departing viewport", (t) => {
  const { reward, calls } = scene(t);
  reward.show(game(), 0);
  reward.update(1);
  const before = calls.length;
  reward.reset(true);
  reward.update(970);
  assert.equal(before, calls.length);
});

test("suppress just the local blank use prompt and restore only our own changes", (t) => {
  const { hud, reward, icon, normal } = scene(t);
  reward.guard(true);
  assert.equal(hud.Usable.alpha, 0);
  assert.equal(hud.BS_UsableItem_384.alpha, 0);
  assert.strictEqual(icon.Brush.ResourceObject, normal);
  reward.guard(true);
  hud.BS_UsableItem_384.alpha = 0.55;
  reward.guard(false);
  assert.equal(hud.Usable.alpha, 0.75);
  assert.equal(hud.BS_UsableItem_384.alpha, 0.55);
  reward.guard(true);
  reward.reset();
  assert.equal(hud.Usable.alpha, 0.75);
});

test("a real beer taking over during a pause keeps its image and native proportions", (t) => {
  const { hud, icon, reward } = scene(t);
  reward.show(game(), 0);
  reward.update(0);
  const newBuff = (icon.Brush.ResourceObject = { name: "real buff" });
  reward.reset();
  assert.strictEqual(icon.Brush.ResourceObject, newBuff);
  assert.equal(icon.RenderTransform.Scale.X, 1);
  assert.equal(hud.playing, true);
  hud.playing = false;
  reward.show(game(), 4200);
  reward.update(4200);
  icon.RenderTransform.Scale = { X: 0.82, Y: 0.9 };
  reward.reset();
  assert.deepEqual(icon.RenderTransform.Scale, { X: 0.82, Y: 0.9 });
});
