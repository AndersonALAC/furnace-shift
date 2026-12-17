import assert from "node:assert/strict";
import test from "node:test";
import { regularPlaylist } from "../js/playlist.js";
import { musicLists } from "../js/sound.js";
import { show } from "./show-fixture.mjs";

const tracks = musicLists(show().music).bar.flat();
function station({ missing = null, preloaded = false } = {}) {
  const original = Array.from({ length: 39 }, (_, i) => "Stock" + i);
  if (preloaded) original.splice(4, 0, tracks[0].id);
  const box = {
    MusicList: [...original],
    SafeMusicList: Array.from({ length: 8 }, (_, i) => "Safe" + i),
    MusicIndex: -1,
    JukeBox_Random_Cue: {},
    GetName: () => "box",
  };
  const r = { actor: {}, pawn: { Role: 3 }, pc: {}, lib: {} },
    calls = [],
    state = { PlayerArray: [r.pawn] };
  const api = {
    set: (o, k, v) => {
      o[k] = v;
    },
    prop: (o, k) => o?.[k],
    valid: (o) => !!o && !o.dead,
    log: (m) => calls.push(m),
    find: (path) => path,
    asset: (path) => {
      const id = path.split("/").at(-1);
      if (id === missing) throw Error("Missing " + id);
      return { GetName: () => id };
    },
    call: (o, cmd) => {
      calls.push(cmd);
      if (cmd === "GetGameState") return state;
      if (cmd === "GetActorOfClass") return box;
      if (cmd === "StopJukebox") {
        box.MusicIndex = -1;
        return;
      }
      assert.equal(o, r.actor);
      assert.equal(o.ShiftJukebox, box);
      const name = o.ShiftTrack.GetName();
      if (cmd === "AddShiftTrack") {
        if (!box.MusicList.includes(name)) box.MusicList.push(name);
      } else if (cmd === "RemoveShiftTrack") {
        const i = box.MusicList.indexOf(name);
        if (i !== -1) box.MusicList.splice(i, 1);
      } else throw Error("unexpected " + cmd);
    },
  };
  const list = regularPlaylist(r, api, tracks);
  const run = (time = 0) => {
    for (let n = 0; n < 10; n++) list.update(time + n * 50, true);
  };
  return { calls, r, original, state, box, run, list, api };
}
test("append the eight calm titles exactly once and restore the paid box without touching streamer songs", () => {
  const { original, run, box, r, calls, list } = station();
  const safe = box.SafeMusicList.slice();
  run();
  run(1000);
  run(2000);
  assert.deepEqual(box.MusicList, original.concat(tracks.map((t) => t.id)));
  assert.equal(calls.filter((c) => c === "AddShiftTrack").length, 8);
  assert.equal(box.MusicIndex, -1);
  assert.equal(r.actor.ShiftTrack, null);
  assert.equal(r.actor.ShiftJukebox, null);
  box.MusicIndex = 24;
  box.JukeBox_Random_Cue.Sound = { GetName: () => original[16] };
  box.MusicList.push("Other");
  list.update(2530, false);
  list.update(2550, false);
  assert.deepEqual(box.MusicList, [...original, "Other"]);
  assert.equal(box.MusicIndex, 24);
  assert.deepEqual(box.SafeMusicList, safe);
  run(3000);
  list.clear();
  assert.deepEqual(box.MusicList, [...original, "Other"]);
  assert.ok(!calls.includes("StopJukebox"));
});
test("preserve a preexisting copy, handle theme changes during load, and undo partial imports on a missing wave", () => {
  const { run, original, box, list } = station({ preloaded: true });
  list.update(0, true);
  list.update(30, true);
  list.clear();
  assert.deepEqual(box.MusicList, original);
  run(150);
  assert.equal(box.MusicList.length, 47);
  box.MusicIndex = 12;
  box.JukeBox_Random_Cue.Sound = { GetName: () => tracks[0].id };
  list.clear();
  assert.deepEqual(box.MusicList, original);
  assert.equal(box.MusicIndex, 12);
  const bad = station({ missing: tracks[5].id });
  bad.run();
  bad.run(1200);
  assert.deepEqual(bad.box.MusicList, bad.original);
  assert.ok(bad.calls.some((c) => c.includes("Missing")));
});
test("release even the playing calm index on peer join and never add local indexes to a remote game", () => {
  const { run, original, box, list, state, r, calls } = station();
  state.PlayerArray.push({});
  run();
  assert.deepEqual(box.MusicList, original);
  state.PlayerArray.pop();
  run(1000);
  assert.equal(box.MusicList.length, 47);
  box.MusicIndex = 54;
  box.JukeBox_Random_Cue.Sound = { GetName: () => tracks.at(-1).id };
  state.PlayerArray.push({});
  list.update(2000, true);
  assert.equal(box.MusicIndex, -1);
  assert.deepEqual(box.MusicList, original);
  assert.equal(calls.filter((c) => c === "StopJukebox").length, 1);
  r.pawn.Role = 1;
  state.PlayerArray.pop();
  run(3000);
  assert.deepEqual(box.MusicList, original);
});
test("when another mod inserts songs, a stale added index cannot stop a real, unrelated wave", () => {
  const { run, box, calls, list } = station();
  run();
  box.MusicList.unshift("Other");
  box.MusicIndex = 47;
  box.JukeBox_Random_Cue.Sound = { GetName: () => "Stock38" };
  list.clear();
  assert.equal(box.MusicIndex, 47);
  assert.ok(!calls.includes("StopJukebox"));
  assert.equal(box.MusicList[39], "Stock38");
});

test("a late holiday list can replace the stock list without losing tracks or duplicating entries", () => {
  const { box, run, list, original } = station();
  box.MusicList = null;
  run();
  box.MusicList = original.slice();
  run(1000);
  assert.deepEqual(box.MusicList, original.concat(tracks.map((s) => s.id)));
  const holiday = ["Winter", "Carols", "NewYear"];
  box.MusicList = holiday.slice();
  run(2000);
  run(3000);
  assert.deepEqual(box.MusicList, holiday.concat(tracks.map((s) => s.id)));
  list.clear();
  assert.deepEqual(box.MusicList, holiday);
});

test("a transient failure while adding a track does not disable the playlist for the rest of the rig", () => {
  const { box, r, original, api } = station();
  let ready = false;
  const list = regularPlaylist(
    r,
    {
      ...api,
      asset(path) {
        if (!ready) throw Error("not resident yet");
        return api.asset(path);
      },
    },
    tracks,
  );
  const run = (now = 0) => tracks.forEach((_, i) => list.update(now + i * 50, true));
  run();
  assert.deepEqual(box.MusicList, original);
  ready = true;
  run(1000);
  assert.deepEqual(box.MusicList, original);
  run(15100);
  assert.deepEqual(box.MusicList, original.concat(tracks.map((s) => s.id)));
});
