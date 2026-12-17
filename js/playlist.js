// MusicList is an array of soft SoundBase paths. Repopulating it with
// GetProperty would write nulls over the stock entries. Invoke a typed
// blueprint operation on the live array, and undo only our own additions.
export const jukeboxClass = "/Game/Art/Environments/ShipTesting/BP_JukeBox.BP_JukeBox_C";
export function regularPlaylist(r, api, tracks) {
  const { call, find, prop, valid, asset, log } = api;
  const set = api.set || ((o, k, v) => SetProperty(o, k, v));
  const wave = (track) => asset("/Game/FurnaceSound/" + track.id, "SoundWave");
  let box = null,
    checkAt = 0,
    retryAt = 0,
    listSize = 0,
    checking = false,
    index = 0;
  const added = new Map();
  function edit(track, add) {
    const item = wave(track);
    if (!valid(item)) throw Error("找不到 " + track.id);
    const before = prop(box, "MusicList")?.length;
    if (!Number.isInteger(before)) throw Error("点唱机无普通歌单");
    try {
      set(r.actor, "ShiftJukebox", box);
      set(r.actor, "ShiftTrack", item);
      call(r.actor, add ? "AddShiftTrack" : "RemoveShiftTrack");
    } finally {
      set(r.actor, "ShiftTrack", null);
      set(r.actor, "ShiftJukebox", null);
    }
    const after = prop(box, "MusicList")?.length;
    if (add && after === before + 1) added.set(track.id, { track, index: before });
    else if (after !== before && (add || after !== before - 1)) throw Error("原版曲目数量异常");
  }
  function clear() {
    index = 0;
    checkAt = 0;
    listSize = 0;
    checking = false;
    if (!valid(box) || !valid(r.actor) || !added.size) {
      box = null;
      added.clear();
      return;
    }
    try {
      // Native selection indexes the safe list first. Do not interrupt an
      // original or somebody else's paid song when the theme changes.
      const sound = prop(prop(box, "JukeBox_Random_Cue"), "Sound");
      const slot = prop(box, "MusicIndex");
      const safe = prop(box, "SafeMusicList")?.length;
      const current = valid(sound) && added.get(sound.GetName());
      if (
        slot >= 0 &&
        (current || (!valid(sound) && [...added.values()].some((entry) => entry.index + safe === slot)))
      )
        call(box, "StopJukebox");
    } catch (e) {
      log("点唱机停止主题曲失败 " + e);
    }
    for (const [key, { track }] of [...added].reverse()) {
      try {
        edit(track, false);
        added.delete(key);
      } catch (e) {
        log("点唱机移除失败 " + key + " " + e);
      }
    }
    if (!added.size) box = null;
  }
  function update(now, enabled) {
    if (!enabled) {
      if (box) clear();
      return;
    }
    if (now < retryAt) return;
    if (!r.actor || !r.lib || !r.pawn || !valid(r.actor)) return;
    try {
      if (now >= checkAt) {
        checkAt = now + 900;
        // Never replicate an out-of-range MusicIndex to a vanilla peer.
        const state = call(r.lib, "GetGameState", r.pc);
        if (prop(r.pawn, "Role") !== 3 || prop(state, "PlayerArray")?.length !== 1) {
          if (box) clear();
          checkAt = now + 900;
          return;
        }
        const cls = find(jukeboxClass);
        const current = valid(cls) && call(r.lib, "GetActorOfClass", r.pc, cls);
        if (!valid(current)) {
          checking = false;
          if (box) clear();
          checkAt = now + 900;
          return;
        }
        if (!valid(box) || current.GetName() !== box.GetName()) {
          if (box) clear();
          box = current;
          checking = true;
        }
        // A seasonal playlist may arrive after BeginPlay and replace the
        // list on the same actor. The blueprint uses AddUnique, so replaying
        // our additions preserves pre-existing and newly added stock tracks.
        const count = prop(box, "MusicList")?.length;
        if (!Number.isInteger(count)) {
          checking = false;
          index = 0;
          listSize = 0;
          return;
        }
        if (!checking && (!listSize || count !== listSize)) {
          checking = true;
          index = 0;
        }
      }
      // Load at most one wave per frame. Only the soft paths remain in the
      // jukebox, so the game can unload music after GC.
      if (!checking) return;
      edit(tracks[index++], true);
      if (index === tracks.length) {
        checking = false;
        listSize = prop(box, "MusicList")?.length || 0;
        log("点唱机日常歌单 +" + added.size + " 首");
      }
    } catch (e) {
      clear();
      retryAt = now + 15000;
      log("点唱机未扩充日常歌单 " + e);
    }
  }
  return { update, clear };
}
