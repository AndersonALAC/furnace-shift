# 炉心酒局 · 本地主题工具

适用于 Furnace Shift 0.11.0 和 Steam Windows 太空钻台。生成的本地主题不要求基础模组已经启用；要进入游戏，需要安装基础模组、UE4SS.Lite、UE4SSL.JavaScript 和 UE4SSL.JavaScript.Framework。

本工具是一个通用的主题素材包（Theme Pack）导入器。仓库和发布包不提供、也不下载任何第三方游戏的美术、音频或视频。玩家需要自行准备 Theme Pack，并确保对其中素材有合法使用权；生成结果仅限本机个人、非商业使用。

需要：

- Windows 和 PowerShell 7；
- FFmpeg（不在 PATH 时用 `-Encoder` 指定）；
- 带 `performance` 的完整 Theme Pack 还需要 Node.js 22.15 或更新版本；
- 安装到游戏时自动查找《深岩银河》的 Steam 安装目录，也可用 `-Fsd` 或 `-SteamApps` 指定。

## 基本用法

在工具目录打开 PowerShell 7：

```powershell
.\Import-Theme.ps1 -Source '.\MyThemePack'
```

默认写入《深岩银河》的 `FSD\Saved\Mods\FurnaceShift\Theme`。只生成到独立目录时加 `-Output`：

```powershell
.\Import-Theme.ps1 -Source '.\MyThemePack' -Output '.\ThemePreview'
```

常用参数：

| 参数 | 作用 |
|---|---|
| `-Source` | Theme Pack 文件夹，必填 |
| `-Name` | 主题名，1–10 个字符；覆盖主题包内的 `name` |
| 清单 `layout` | 精简动作画布：`square`（512×512）或 `wide`（640×480） |
| `-Fps` | 精简动作的取样帧率，默认 12 |
| `-KeepBarLights` | 不启用主题的酒吧灯光 |
| `-Fsd` / `-SteamApps` | 手动指定游戏或 Steam 库位置 |
| `-Encoder` | `ffmpeg.exe` 的路径或命令名 |
| `-Output` | 只生成到指定目录 |

`-Name` 和 `-Source` 的清单名会校验长度和控制字符。输入目录和输出目录不能重叠。

## 基本 Theme Pack

只需要一个主题素材文件夹。根目录至少放一份 `idle` 图片或动画，其他动作可选；缺少的动作会用待机图代替。支持 PNG、JPG、GIF、WebM、MOV、MP4 和 APNG。

| 文件主名 | 触发时机 |
|---|---|
| `idle` | 待机；必须存在 |
| `welcome` | 开桌时的欢迎动作 |
| `pour` | 倒酒 |
| `select` | 瞄准可拿的杯子并短暂停留 |
| `cheers` | 举杯 |
| `drink` | 饮用完成、放下杯子 |
| `tipsy` | 酒保本轮喝得较多或累计醉度较高 |
| `card` | 出牌或更换酒单 |
| `win`、`loss`、`draw` | 玩家获胜、落败、平局 |
| `selectTipsy`、`drinkTipsy`、`cheersTipsy`、`pourTipsy` | 对应动作的醉态版本 |

可以用 WAV、MP3、OGG、FLAC 或 M4A 为每个动作配声音：

- `动作.wav`：单独的一条混音；
- `动作.voice.wav` 和 `动作.sfx.wav`：由工具混合的两条声音。

也可以单独把覆盖图片放进同目录：

- `icon-smart`、`icon-ice`、`icon-fire`、`icon-flint`、`icon-lager`、`icon-worm`、`icon-giant`：七个酒标；
- `icon-blackout`：可选的黑标；
- `digit-0` 到 `digit-9`、`focus-0` 到 `focus-9`：一组普通数字和一组高亮数字；只有 20 张齐全时才启用。

基本主题不需要 `theme-pack.json`。可以放一个只含元数据的清单来设置名字、画布、灯光和图标标志：

```json
{
  "version": 1,
  "name": "Guest",
  "layout": "square",
  "lighting": "stock",
  "portraits": false,
  "preferred": false,
  "duelIcons": false
}
```

`lighting` 取 `stock` 或 `rose`。`portraits`、`preferred`、`duelIcons` 是布尔值。同名 `name` 必须以清单名为准；命令行 `-Name` 会覆盖它。

## 完整 Theme Pack

完整主题的清单需要包含 `performance` 对象。完整主题保留：

- 71 个动作槽位；
- 多个带角色标签和醉酒阶段的语音池；
- 31 首点唱机/酒局音乐；
- 15 个表演音效；
- 可选的口型叠层、全身立绘和无线电头像；
- 可选的 49 张决斗卡面、38 个决斗音效和本机字幕。

完整清单的根目录结构示例如下。文件路径都相对于 Theme Pack 根目录，不能是绝对路径、不能包含 `..`，也不能是符号链接。`tools/theme/theme-pack.example.json` 给出了完整键名的模板。

```json
{
  "version": 1,
  "name": "My Theme",
  "layout": "wide",
  "lighting": "rose",
  "portraits": true,
  "preferred": true,
  "duelIcons": false,
  "performance": {
    "fps": 24,
    "clips": {
      "BOW_A": { "file": "clips/bow.webm" },
      "STANDBY_A_TYPEA_01": { "file": "clips/standby.png", "ms": 1200 }
    },
    "voices": [
      { "file": "voices/welcome-001.wav", "name": "welcome-001", "roles": ["welcome"], "phase": 999 }
    ],
    "effects": { "BottleChange": "audio/bottle.wav" },
    "music": { "bgm010": "audio/bgm010.wav" },
    "duel": {
      "cards": { "back": "cards/back.png", "check-1": "cards/check-1.png" },
      "sounds": { "score.up.1": "audio/up-1.wav" }
    },
    "mouth": {
      "STANDBY_A_TYPEA_01": ["mouth/01-0.png", "mouth/01-1.png", "mouth/01-2.png"]
    },
    "stand": "portraits/stand.png",
    "radio": "portraits/radio.png",
    "captions": "captions.json"
  }
}
```

字段说明：

- `performance.fps`：动作取样帧率，默认 24。完整动作统一输出到 854×480 的透明画布。
- `performance.clips`：必须包含 `ShowSlots.mjs` 中的全部 71 个动作槽位。每个槽位可以是文件路径字符串，或 `{ "file": "…", "ms": 1000 }`。图片（PNG/JPG/JPEG）必须写 `ms`（25–15000）；动画使用 GIF、APNG、WebM、MP4 或 MOV 时按媒体时长取样。
- `performance.voices`：每项包含相对路径 `file`、唯一的 `name`、非空 `roles` 数组，以及可选的 `phase`（`-1`、`0`、`10`、`20`、`30`、`40` 或 `999`，默认 999）。可用角色名在 `ShowSlots.mjs` 的 `voiceRoles` 中，例如 `welcome`、`talk`、`pour`、`select`、`victory`、`invite`、`rival-double`。语音文件必须是 48 kHz、16 位 PCM WAV；工具会从语音生成口型包络。
- `performance.effects`：必须包含 `ShowSlots.mjs` 中的全部 15 个音效槽位。
- `performance.music`：必须包含全部 31 个音乐槽位。音效和音乐文件支持 FFmpeg 可读取的常见音频格式，例如 WAV、OGG、MP3 和 FLAC。
- `performance.duel`：可选。若提供，`cards` 必须包含 12 张卡的 4 个等级和 `back`（共 49 张 PNG），`sounds` 必须包含 `ShowSlots.mjs` 的 38 个决斗音效槽位。卡图键名就是 `卡牌 ID-等级`，例如 `check-1`；卡牌 ID 也在 `ShowSlots.mjs` 中。
- `performance.mouth`：可选。角色名必须是动作槽位之一；每个角色提供 3 张 854×480 RGBA PNG，分别对应语音包络的 `0`、`1`、`2` 三个口型。
- `performance.stand`：可选，618×1200 RGBA PNG。
- `performance.radio`：可选，256×256 RGBA PNG；需要同时提供 `stand`。
- `performance.captions`：可选的 UTF-8 JSON，格式为 `{ "version": 1, "language": "zh-Hans", "lines": { "语音 name": "字幕" } }`。字幕键使用清单中的语音 `name`。

完整主题也必须有根目录的 `idle` 基本动作；其余精简动作可选。

默认值：

- 有 `performance` 时：`layout` 默认 `wide`，`portraits` 和 `preferred` 默认 `true`，`lighting` 默认 `rose`；
- 没有 `performance` 时：`layout` 默认 `square`，`portraits` 和 `preferred` 默认 `false`，`lighting` 默认 `stock`；
- `duelIcons` 默认 `false`；
- `-KeepBarLights` 会强制关闭主题灯光；
- 主题名：命令行 `-Name` 优先于清单的 `name`，两者都没有时用 `Guest`。

完整主题会读取 `performance` 中的每个路径，生成 `show.json`、动作帧、口型叠层、音频包、卡图和可选的决斗音效包。若输入不齐或转换失败，已有的 `theme.json` 和当前主题不会被替换。

## 输出与卸载

成功导入后会更新：

- `FSD\Saved\Mods\FurnaceShift\Theme\theme.json`；
- 同目录下新的 `set-xxxxxxxxxxxx` 文件夹；
- 有完整主题时还有 `FSD\Content\Paks\FurnaceThemeLocal_P.pak`，有决斗资源时还有 `FurnaceDuelLocal_P.pak`。

在 `-Output` 模式下，`theme.json` 和 `set-*` 位于输出目录，两个 PAK 也在输出目录根下；需要按游戏安装说明手动放进对应位置。更新失败时会保留当前 `theme.json`；新 set 中的 `previous.json`、`previous-pak.bak` 和 `previous-duel.bak` 可用于恢复旧版本。

卸载本地主题时删除 `Theme` 目录、`FurnaceThemeLocal_P.pak` 和 `FurnaceDuelLocal_P.pak` 即可；不要删除 `Saved\SaveGames` 中的其他存档。当前版本的完整主题数据格式与旧版本不同，旧的完整主题需要按本版 Theme Pack 重新生成。
