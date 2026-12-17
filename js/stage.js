// Runtime-only presentation layer. It owns no gameplay components or currency.
import { counter, privateSet } from "./counter.js";
import { open } from "./game.js";
import { barService, barWeight } from "./service.js";
import { guestCenter, facePlayer, inPlayArea } from "./controls.js";
import { parseTheme, preferences, custom, director, resident } from "./guest.js";
import { performer, parseShow, mouthPose } from "./show.js";
import { barAudio } from "./sound.js";
import { captions, radioDistance, radioPanel } from "./radio.js";
export function makeStage(r, part, api) {
  const { call, find, asset, prop, valid, log } = api;
  const root = getGameDirectory() + "/Saved/Mods/FurnaceShift/";
  const settings = root + "guest.json";
  const read = (p) => {
    try {
      return readFile(p);
    } catch {
      return null;
    }
  };
  const local = parseTheme(read(root + "Theme/theme.json"));
  const label = local?.name || "Guest";
  const path = local ? root + "Theme/" + local.set + "/" : "";
  const rawShow = local?.performance ? read(path + "show.json") : null;
  const show = rawShow && parseShow(rawShow);
  const full = show && performer(show);
  const duel = show && privateSet(read(path + "duel.json"));
  if (duel) log("酒单主题 49 张卡面 / " + duel.size + " 段音效");
  const score = counter(r, api, duel);
  const subtitles = show?.stand ? captions(read(path + "captions.zh-Hans.json"), show.voices) : null;
  const radio = subtitles?.size
    ? radioPanel(r, api, subtitles, () => (show.radio && texture("radio")) || texture("stand"), label)
    : null;
  if (subtitles) log("本机主题无线电字幕 " + subtitles.size + "/" + show.voices.length);
  const service = show?.stand ? barService(r, api) : null;
  if (local?.performance && !full) {
    let version;
    try {
      if (rawShow?.length <= 4000000) version = JSON.parse(rawShow)?.version;
    } catch {}
    const reason =
      Number.isInteger(version) && version !== 2
        ? "show.json 版本 " + version + " 不兼容，当前需要版本 2"
        : "完整版索引缺失或无效";
    log(reason + "，沿用精简动作。请用主题工具迁移或重新导入以恢复驻场与音乐");
  }
  r.meta.fullShow = !!full;
  let audio = null,
    width = 600;
  if (show) {
    try {
      audio = barAudio(r, part, api, show);
    } catch (e) {
      log("主题音频索引不可用 " + e);
    }
    try {
      call(part, "SetDrawSize", { X: 1068, Y: 600 });
      if ((prop(part, "DrawSize") || call(part, "GetDrawSize"))?.X === 1068) width = 1068;
    } catch {}
    log(
      "本机主题 " +
        Object.keys(show.clips).length +
        " 段动作 / " +
        show.voices.length +
        " 段语音 / " +
        show.music.length +
        " 首音轨，画布 " +
        width +
        "×600",
    );
  }
  Object.assign(r.meta, preferences(read(settings), local));
  r.meta.originalNumbers = !!local?.numerals;
  r.meta.portraitTheme = !!local?.portraits;
  r.meta.localAudio =
    !!audio ||
    (!!local && typeof playSoundFile === "function" && Object.values(local.clips).some((c) => c.sound));
  const actor = director(),
    textures = new Map(),
    missing = new Set();
  let image = null,
    standImage = null,
    standing = false,
    overlay = null,
    layerKey = null,
    layerY = 0,
    current = null,
    rotation = null,
    visible = false;
  const lights = local?.rose
    ? ["RoseBar", "RoseLeft", "RoseRight", "RoseSoft", "RoseCounter"].map((k) => prop(r.actor, k))
    : [];
  const intensity = lights.slice(1).map((c) => prop(c, "Intensity"));
  let lit = false,
    lastWeight = 1;
  function lighting(on, weight = 1) {
    if (!lights.length) return;
    if (on && !lights.every(valid)) {
      if (!lit) log("吧台灯光组件缺失，沿用原有照明");
      return;
    }
    if (on && (Math.abs(weight - lastWeight) > 0.002 || (weight === 1 && lastWeight !== 1))) {
      lastWeight = weight;
      for (let i = 1; i < lights.length; i++)
        if (Number.isFinite(intensity[i - 1])) {
          try {
            call(lights[i], "SetIntensity", intensity[i - 1] * weight);
          } catch {}
        }
    }
    if (lit === on) return;
    lit = on;
    for (const c of lights)
      if (valid(c))
        try {
          call(c, "SetVisibility", on, false);
        } catch (e) {
          log("主题灯光切换失败 " + e);
        }
  }
  let hidden = [],
    checkMeshAt = 0;
  function stop(remember, finishSpeech = false) {
    if (!finishSpeech) radio?.reset();
    try {
      audio?.stop(remember, finishSpeech);
    } catch (e) {
      log("恢复点唱机时出错 " + e);
    }
  }
  function restore(remember = false) {
    service?.stop();
    standing = false;
    stop(remember);
    audio?.restoreCatalog();
    if (layerKey && valid(overlay))
      try {
        call(overlay, "SetVisibility", 1);
      } catch {}
    layerKey = null;
    lighting(false);
    if (visible && valid(part))
      try {
        call(part, "SetVisibility", false, false);
      } catch {}
    visible = false;
    for (const c of hidden)
      if (valid(c))
        try {
          call(c, "SetVisibility", true, false);
        } catch {}
    hidden = [];
    checkMeshAt = 0;
    current = null;
    rotation = null;
    actor.reset();
    full?.reset();
  }
  function conceal(now) {
    if (now < checkMeshAt) return;
    checkMeshAt = now + 1500;
    const mesh = prop(r.bar, "BartenderMesh");
    // Rig events can attach props late or replace the mesh while we are
    // serving. The theme, order hooks and soundtrack can run in the meantime.
    if (!valid(mesh)) return;
    hidden = hidden.filter(valid);
    // Change only the parts which were visible. Children with their own
    // disabled flag, including seasonal attachments, must stay disabled.
    function visit(c, depth) {
      if (!valid(c) || depth > 8 || hidden.length > 96) return;
      if (call(c, "IsVisible") === true) {
        if (!hidden.includes(c)) hidden.push(c);
        call(c, "SetVisibility", false, false);
      }
      const count = call(c, "GetNumChildrenComponents");
      for (let i = 0; i < Math.min(48, count); i++) visit(call(c, "GetChildComponent", i), depth + 1);
    }
    visit(mesh, 0);
  }
  function clearTextures(unloading = false) {
    if (!unloading)
      for (const v of [image, overlay, standImage])
        if (valid(v))
          try {
            call(v, "SetBrushFromTexture", null, false);
          } catch {}
    for (const t of textures.values())
      if (valid(t.obj))
        try {
          t.obj.RemoveFromRoot();
        } catch {}
    textures.clear();
    current = null;
  }
  function texture(key) {
    if (missing.has(key)) return null;
    let obj = textures.get(key)?.obj;
    if (valid(obj)) {
      const entry = textures.get(key);
      textures.delete(key);
      textures.set(key, entry);
      return obj;
    }
    const disk = typeof key === "string";
    try {
      if (disk) {
        if (!local) return null;
        obj = call(
          find("/Script/Engine.Default__KismetRenderingLibrary"),
          "ImportFileAsTexture2D",
          r.pc,
          path + key + ".png",
        );
      } else obj = asset("/Game/FurnaceShift/T_Guest_" + key, "Texture2D");
      if (!valid(obj)) throw Error("没有贴图");
      // UE cannot trace a texture through a JS Map. Pin our own cooked poses
      // as well as imported frames until eviction or map teardown.
      obj.AddToRoot();
      textures.set(key, { obj });
      if (textures.size > 48) {
        const k = textures.keys().next().value,
          t = textures.get(k);
        textures.delete(k);
        if (valid(t.obj)) t.obj.RemoveFromRoot();
      }
      return obj;
    } catch (e) {
      missing.add(key);
      log("跳过不可用的主题帧 " + key + " " + e);
      return null;
    }
  }
  function save() {
    try {
      if (writeFile(settings, JSON.stringify({ theme: r.meta.theme, muted: r.meta.muted }))) return;
    } catch {}
    log("酒保偏好仅在本次钻台有效");
  }
  function failure(e) {
    restore();
    clearTextures();
    log("回退到劳埃德 " + e);
    r.meta.theme = resident;
    r.dirty = true;
  }
  const accept = (v) => {
    image = v;
  };
  const sprite = { key: "sprite", x: 0, y: 0, w: width, h: 600, accept };
  const rows = [sprite];
  if (full)
    rows.push({
      ...sprite,
      key: "effect",
      accept: (v) => {
        overlay = v;
        call(v, "SetVisibility", 1);
      },
    });
  if (service)
    rows.push({
      key: "standing",
      x: 0,
      y: 0,
      w: 618,
      h: 1200,
      accept(v) {
        standImage = v;
        call(v, "SetVisibility", 1);
      },
    });
  function arrange(idle, performing) {
    if (visible && standing === idle) return;
    if (service) {
      const [x, y, z] = guestCenter;
      call(part, "SetDrawSize", idle ? { X: 618, Y: 1200 } : { X: width, Y: 600 });
      call(
        part,
        "K2_SetWorldLocation",
        { X: r.pos.X + x, Y: r.pos.Y - y, Z: r.pos.Z + (idle ? -4.5 : z) },
        false,
        {},
        true,
      );
      call(image, "SetVisibility", idle ? 1 : 0);
      call(standImage, "SetVisibility", idle ? 0 : 1);
    }
    // Both canvases share the same lit, collision-free world component.
    const aspect = performing ? 854 / 480 : r.meta.theme === custom ? local.aspect : 1;
    const scale = idle
      ? { X: 0.166, Y: 0.166, Z: 0.166 }
      : { X: 0.162, Y: 0.162 * ((aspect * 600) / width), Z: 0.162 };
    call(part, "SetWorldScale3D", scale);
    standing = idle;
    rotation = null;
    if (!visible) {
      visible = true;
      call(part, "SetVisibility", true, false);
    }
  }
  let announcement = "";
  const permanent = () => !!service && r.meta.theme === custom;
  return {
    get permanent() {
      return permanent();
    },
    announce(cue) {
      if (permanent() && !r.meta.muted) announcement = cue;
    },
    interrupt(remember = true) {
      score.reset();
      if (!permanent()) restore(remember);
      else if (!standing) {
        stop(remember, remember);
        full.reset();
      }
    },
    accept,
    rows,
    portrait: () => r.meta.theme === custom && !!duel,
    useDuelIcons: !!local?.duelIcons,
    cardArt: (id) =>
      r.meta.theme === custom && duel && /^(?:back|[a-z]+-[1-4])$/.test(id) ? texture("card-" + id) : null,
    notify(id, now, game) {
      score.notify(id, game, now);
      if (id === "theme") {
        restore();
        clearTextures();
        missing.clear();
        save();
      }
      if (id === "mute") save();
      actor.notify(id, now);
      if (r.meta.theme === custom) full?.notify(id, now);
    },
    update(game, eye, now) {
      score.update(game, now);
      try {
        const performing = r.meta.theme === custom && full;
        const persistent = permanent();
        const idle =
          persistent &&
          (r.meta.paused || !!r.meta.error || !!r.meta.alert || (!r.meta.booking && !open(game)));
        let mouth = 0,
          sample;
        if (persistent) {
          service.start(now);
          audio?.catalog(now, r.meta);
          const weight = barWeight(r.pos, eye);
          lighting(weight > 0, weight);
        }
        if (persistent && standing && !idle) stop(true, true);
        const order = persistent ? service.poll(now, eye, !!audio?.speaking || !!announcement) : "";
        const serviceCue = announcement || order;
        announcement = "";
        if (idle) {
          if (!standing) {
            stop(!!r.meta.paused, !r.meta.muted && !r.meta.error);
            full.reset();
          }
          sample = { frame: "stand", layer: null };
        } else
          sample = performing
            ? full.sample(game, r.meta, now, !!audio?.speaking)
            : actor.sample(game, r.meta, now, local);
        if (performing && audio)
          try {
            if (idle) audio.service(r.meta, serviceCue, now);
            else mouth = audio.update(game, r.meta, sample, now);
          } catch (e) {
            stop(false);
            audio?.restoreCatalog();
            audio = null;
            log("主题音频已停用 " + e);
          }
        if (persistent && radio)
          radio.update(
            audio?.line,
            radioDistance(r.pos, eye, idle),
            now,
            !!r.meta.muted || !!r.meta.error || !audio,
            inPlayArea(r.pos, eye),
          );
        if (sample === undefined) return;
        if (!sample) {
          if (visible || hidden.length) restore();
          return;
        }
        if (!valid(image) || !valid(part)) throw Error("未初始化立绘");
        const key = sample.frame;
        if (current !== key) {
          const tex = texture(key) || (!idle && typeof key === "string" && texture("idle-00"));
          if (!valid(tex)) throw Error("没有可用的待机立绘");
          call(idle ? standImage : image, "SetBrushFromTexture", tex, false);
          current = key;
        }
        const lips = mouthPose(show, sample, mouth);
        const layer = sample.layer || lips?.key || null;
        if (layer && valid(overlay) && layerY !== (lips?.y || 0)) {
          layerY = lips?.y || 0;
          call(overlay, "SetRenderTranslation", { X: 0, Y: layerY });
        }
        if (layerKey !== layer && valid(overlay)) {
          const tex = layer && texture(layer);
          if (valid(tex)) call(overlay, "SetBrushFromTexture", tex, false);
          call(overlay, "SetVisibility", valid(tex) ? 0 : 1);
          layerKey = layer;
        }
        conceal(now);
        arrange(idle, performing);
        if (!persistent) lighting(r.meta.theme === custom && !!local?.rose);
        const rot = facePlayer(r.pos, eye);
        if (idle) rot.Pitch = 0;
        if (
          !rotation ||
          Math.abs(rotation.Yaw - rot.Yaw) > 0.16 ||
          Math.abs(rotation.Pitch - rot.Pitch) > 0.16
        ) {
          call(part, "K2_SetWorldRotation", rot, false, {}, true);
          rotation = rot;
        }
        if (sample.sound && typeof playSoundFile === "function") {
          try {
            playSoundFile(path + sample.cue + ".wav", { async: true, loop: false, noStop: true });
          } catch {}
        }
      } catch (e) {
        failure(e);
      }
    },
    number(id) {
      return r.meta.theme === custom && local?.numerals && /^(digit|focus)-[0-9]$/.test(id)
        ? texture(id)
        : null;
    },
    icon(id) {
      const key = id === "flint" && local?.icons.includes("blackout") ? "blackout" : id;
      return r.meta.theme === custom && local?.icons.includes(key) ? texture("icon-" + key) : null;
    },
    restore,
    remove(unloading = false) {
      // The bar hooks and global cue/particle assets outlive this world.
      // Its lights, speaker components and soft track list do not.
      if (unloading) service?.stop();
      else restore();
      clearTextures(unloading);
      image = overlay = standImage = null;
    },
  };
}
