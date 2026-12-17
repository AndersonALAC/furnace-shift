import { guestCenter } from "./controls.js";

// Private translations follow the voice name, never its position in a bank.
// Only text for playable single lines can reach the native RichTextBlock.
export function captions(raw, voices) {
  const result = new Map();
  if (typeof raw !== "string" || raw.length > 256 * 1024) return result;
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 || data.language !== "zh-Hans" || !data.lines || Array.isArray(data.lines))
      return result;
    for (const { name } of voices) {
      const entry = data.lines[name];
      if (typeof entry === "string" && entry.trim() && entry.length <= 80 && !/[<>\x00-\x1f]/.test(entry))
        result.set(name, entry.trim());
    }
  } catch {}
  return result;
}

// FSDLabelWidget reduces its own wrap width to ~160 when the original
// string is wider than the slot. Break only the overhead copy, keeping the
// radio caption and its clock intact. Prefer pauses, then balanced lines.
export function shoutLayout(text) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => (ch.charCodeAt(0) < 128 ? 0.64 : 1));
  const pause = /[、，。！？…,.!?\s]/;
  const rows = [];
  let start = 0,
    longest = 0;
  while (start < chars.length) {
    const left = widths.slice(start).reduce((a, b) => a + b, 0);
    const ideal = left / Math.ceil(left / 14);
    let best = Infinity,
      end = start,
      width = 0;
    for (let i = start, n = 0; i < chars.length; i++) {
      n += widths[i];
      if (n > 14 && !pause.test(chars[i])) break;
      const cost =
        i === chars.length - 1
          ? 0
          : Math.abs(n - ideal) + (pause.test(chars[i]) ? 0 : 3) + (pause.test(chars[i + 1]) ? 6 : 0);
      if (cost <= best) {
        best = cost;
        end = i + 1;
        width = n;
      }
      if (n > 14) break;
    }
    longest = Math.max(longest, width);
    rows.push(chars.slice(start, end).join("").trim());
    start = end;
  }
  return { message: rows.join("\n"), width: Math.max(172, Math.ceil(23 * longest) + 18) };
}

export function radioDistance(bar, eye, standing) {
  const [x, y, z] = guestCenter;
  return Math.hypot(eye.X - bar.X - x, eye.Y - bar.Y + y, eye.Z - bar.Z - (standing ? -4.5 : z));
}
export function radioPanel(r, api, lines, portrait, label = "Guest") {
  const { find, valid, prop, call, asset, log } = api;
  const set = api.set || ((o, k, v) => SetProperty(o, k, v));
  const center = { X: 0.5, Y: 0 };
  const equipment = { X: 0.58, Y: 0 }; // Leave the F/G loadout slots clear.
  let panel = null,
    shown = null,
    retiring = null,
    preview = false,
    retryAt = 0,
    lastEnd = 0,
    remote = false,
    failedLine = null,
    checkAt = 0,
    occupied = false;
  // A private copy of DRG's player shout box is attached to the bartender.
  // UE projects the screen-space component, including FOV and DPI changes.
  // This never sends a player shout or edits the shared HUD.
  const overhead = valid(r.actor) && prop(r.actor, "Shout");
  let box = null,
    bubbleLine = null,
    bubbleError = null;
  function hideBubble() {
    if (!bubbleLine && !box) return;
    if (valid(box)) {
      try {
        call(box, "SetVisibility", 1);
      } catch {}
    }
    if (valid(overhead)) {
      try {
        call(overhead, "SetVisibility", false, false);
      } catch {}
      try {
        call(overhead, "SetWidget", null);
      } catch {}
    }
    box = bubbleLine = null;
  }
  function bubble(line, text) {
    if (!line || !text || !valid(overhead) || line === bubbleError) {
      hideBubble();
      return;
    }
    if (line === bubbleLine && valid(box)) return;
    try {
      if (!valid(box)) {
        const cls = asset("/Game/UI/MainOnscreenHUD/Subtitles/UI_ShoutBox", "WidgetBlueprintGeneratedClass");
        box = call(find("/Script/UMG.Default__WidgetBlueprintLibrary"), "Create", r.pc, cls, r.pc);
        if (!valid(box)) throw Error("无法创建喊话框");
      }
      const message = prop(box, "DATA_Message");
      if (!valid(message)) throw Error("未找到喊话文本");
      const layout = shoutLayout(text);
      // The native slot is centered at a narrow 120 units. Size the text
      // itself as well as its container before UE builds the Slate widget.
      try {
        const bounds = call(call(message, "GetParent"), "GetParent");
        const width = layout.width;
        if (valid(bounds)) call(bounds, "SetWidthOverride", width);
        set(message, "MinDesiredWidth", width - 12);
        set(message, "WrapTextAt", width - 12);
        call(message, "SetAutoWrapText", true);
      } catch {}
      call(message, "SetText", layout.message);
      call(prop(box, "DATA_Class"), "SetText", String(label).slice(0, 10) || "Guest");
      const icon = prop(box, "CharacterIcon"),
        image = portrait();
      if (valid(icon)) {
        if (valid(image)) call(icon, "SetBrushFromTexture", image, false);
        call(icon, "SetVisibility", valid(image) ? 3 : 1);
      }
      if (!bubbleLine) call(overhead, "SetWidget", box);
      call(box, "SetVisibility", 3);
      call(overhead, "SetVisibility", true, false);
      bubbleLine = line;
    } catch (e) {
      hideBubble();
      bubbleError = line;
      log("本句头顶字幕不可用，语音继续 " + e);
    }
  }
  function anchor(w) {
    const point = preview ? equipment : center;
    call(w, "SetAnchorsInViewport", { Minimum: point, Maximum: point });
  }
  function syncViewport() {
    if (!valid(r.viewport)) return;
    try {
      const level = call(r.lib, "GetCurrentLevelName", r.viewport, true);
      if (!level) return;
      const next = /CharacterSelection/i.test(level);
      if (preview === next) return;
      preview = next;
      if (valid(panel)) anchor(panel);
    } catch {}
  }
  function close(now = 0) {
    if (panel) {
      retiring = panel;
      shown = panel = null;
      retryAt = lastEnd = 0;
      if (valid(retiring)) {
        try {
          call(retiring, "StopRunningText");
        } catch {}
        try {
          call(retiring, "SetVisibility", 1); // Collapsed, including during the character preview.
        } catch {}
      }
    }
    if (!retiring) return;
    // Equipment borrows the viewport for LVL_CharacterSelection. The current
    // line can play out there, but RemoveFromParent silently fails there.
    // Hide it at the end of speech, then detach that same widget on return.
    if (valid(retiring)) {
      if (preview || (now && now < retryAt)) return;
      retryAt = now + 150;
      try {
        call(retiring, "RemoveFromParent");
        if (valid(retiring) && call(retiring, "IsInViewport") === true) return;
      } catch {
        return;
      }
    }
    retiring = null;
  }
  function reset(now) {
    hideBubble();
    close(now);
    remote = occupied = false;
    checkAt = lastEnd = 0;
  }
  function management(now) {
    if (now >= checkAt) {
      checkAt = now + 230;
      // Give the real mission controller priority. This separate instance
      // is manually driven and never re-skins a widget belonging to DRG.
      occupied = false;
      try {
        const others = api.dialogues ? api.dialogues() : FindAllOf("MissionControl_MainDialogue_C");
        occupied = (others || []).some(
          (w) =>
            valid(w) &&
            prop(w, "ManuallyControlled") === false &&
            w.GetFullName().includes("/Engine/Transient.") &&
            call(w, "IsVisible") === true,
        );
      } catch {}
    }
    return occupied;
  }
  function createPanel() {
    const cls = asset("/Game/UI/MissionControl/MissionControl_MainDialogue", "WidgetBlueprintGeneratedClass");
    const icon = portrait();
    if (!valid(cls) || !valid(icon)) throw Error("未找到通讯框或头像");
    const lib = find("/Script/UMG.Default__WidgetBlueprintLibrary");
    const w = (panel = call(lib, "Create", r.pc, cls, r.pc));
    if (!valid(w)) throw Error("无法创建通讯框");
    set(w, "ManuallyControlled", true);
    call(w, "AddToViewport", 4);
    // SetPosition resets anchors. Set the top-centre anchor last so it
    // works at arbitrary viewport widths and UI scales.
    call(w, "SetPositionInViewport", { X: 0, Y: 66 }, false);
    call(w, "SetDesiredSizeInViewport", { X: 840, Y: 160 });
    anchor(w);
    call(w, "SetAlignmentInViewport", center);
    call(prop(w, "CharacterIcon"), "SetImage", icon);
    call(prop(w, "ClassLabel"), "SetText", String(label).slice(0, 10) || "Guest");
  }
  function begin(line, text, now) {
    // A queued reply can start before the player closes the equipment page.
    // Reuse its collapsed widget rather than stacking another one on top.
    if (preview && valid(retiring) && call(retiring, "IsInViewport")) {
      panel = retiring;
      retiring = null;
      anchor(panel);
      call(panel, "SetVisibility", 3); // HitTestInvisible
    } else {
      retiring = null;
      createPanel();
    }
    const w = panel;
    const seconds = Math.max(1.3, line.clip.ms / 1000);
    call(w, "OnMissionShout", text, seconds);
    const elapsed = Math.max(0, now - line.at) / 1000;
    if (elapsed > 0.08) {
      // Entering radio range halfway through a sentence must not restart
      // the typewriter. Rejoin its native clock at the audible syllable.
      const time = call(r.lib, "GetTimeSeconds", r.pc);
      if (Number.isFinite(time)) set(w, "StartTime", time - elapsed);
      call(w, "SetProgress", Math.min(1, elapsed / Math.max(0.2, seconds - 0.5)));
    }
    shown = line;
    lastEnd = 0;
  }
  function update(line, dist, now, blocked = false, inRoom = undefined) {
    // A stale component across a viewport swap must not pin the text.
    // The audio clock already compensates for an explicitly paused duel.
    if (line && now - line.at >= line.clip.ms) line = null;
    if (line || panel || retiring) syncViewport();
    if (line !== failedLine) failedLine = null;
    if (line !== bubbleError) bubbleError = null;
    if (!blocked && !preview && inRoom && valid(overhead)) {
      if (panel || retiring) close(now);
      remote = false;
      bubble(line, line && lines.get(line.clip.name));
      return;
    }
    hideBubble();
    if (blocked || failedLine) {
      reset(now);
      return;
    }
    if (retiring && !preview) {
      close(now);
      if (retiring) return;
    }
    if (!lines.size) return;
    remote = preview || (Number.isFinite(dist) && dist >= (remote ? 365 : 425));
    if (!remote) {
      if (shown) close(now);
      return;
    }
    if (!line) {
      if (shown) {
        if (!lastEnd) lastEnd = now + 420;
        if (now >= lastEnd || management(now)) close(now);
      }
      return;
    }
    const text = lines.get(line.clip.name);
    if (!text || management(now)) {
      if (shown) close(now);
      return;
    }
    if (line === shown && valid(panel)) return;
    close(now);
    if (retiring && !preview) return;
    try {
      begin(line, text, now);
    } catch (e) {
      reset(now);
      // A transient UI failure during a class change must not disable
      // subsequent transmissions for the rest of the lobby.
      failedLine = line;
      log("本句通讯字幕不可用，语音继续 " + e);
    }
  }
  return { reset, update };
}
