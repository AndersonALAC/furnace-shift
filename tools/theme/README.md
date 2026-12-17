# 炉心酒局 · 主题制作指南

适用 Steam Windows 版，Furnace Shift 0.12.1。主题作者只交给 ThemeKit 本地图片、动画、声音和一份可选的 JSON 清单。工具不从其他游戏查找素材。请使用自己有权使用的文件。生成的第三方素材仅供本机个人、非商业使用，不随基础模组发布。

## 选一个起点

| 想做什么 | 准备什么 | 在哪里能看到 |
|---|---|---|
| 先让一张画动起来 | 新建文件夹，放入 `idle.png` 或 `idle.gif` | 酒局中替换酒保，可以逐个增加举杯、喝酒等动作 |
| 酒保平时也在吧台，进门会打招呼 | 复制 [Starter](Starter) 文件夹，补上 `idle.png`、`stand.png`、`hello.wav` | 平时驻场，酒吧与舞池内头顶字幕，远处转通讯框 |
| 做一套完整演出 | 在 Starter 上逐项补全，或参考 [完整模板](theme-pack.example.json) | 分阶段动作、语音池、酒局音轨、卡面与音效 |

**先做小样就能试。** Starter 有一个备用动作，不需要先画 71 段动画。完整模板列出所有可用键，里面的路径是示范，使用时要换成自己的文件。

## 从零到第一句招呼

准备 PowerShell 7、FFmpeg。使用 `performance` 时还需要 Node.js 22.15 或更新版本。将基础模组及 UE4SS.Lite、UE4SSL.JavaScript 和 UE4SSL.JavaScript.Framework 装好。离线导出不需要安装游戏。

1. 将 `ThemeKit\Starter` 复制到单独的目录，例如 `D:\BarArt\MyBar`。保留两份 JSON，修改 `theme-pack.json` 的 `name` 和 `captions.json` 中的台词。
2. 补齐下表中的三个文件，确认没有隐藏的双重扩展名。图片建议使用带透明背景的 RGBA PNG。这里的全身像和酒局画面使用两种构图。
3. 在 `ThemeKit` 文件夹中打开 PowerShell 7。以下命令先生成独立预览，校验通过后再关闭游戏，运行安装命令。
4. 启动游戏，在太空钻台走近吧台。首次使用会读取 `preferred`，已保存的选择优先。若仍显示原酒保，瞄准计分板下方的取币机按 E，点「换酒保」切到自己的名字，收起设置。若有暂停的酒局，先在计分板继续。主题切换在局外进行。

| MyBar 中的文件 | 用途 |
|---|---|
| `idle.png` | 透明半身像。建议 854×480，头顶留空，杯子和手放在画面中下部。放在根目录供基础待机与备用动作共用 |
| `stand.png` | 618×1200、RGBA PNG。脚贴画布下缘，面部靠上，人物中心对准画布中线。非酒局时始终朝向玩家 |
| `hello.wav` | 一段独立的问候，建议 1–4 秒。不要把多轮对话放在一条音频中 |
| `theme-pack.json` | 见 [Starter 清单](Starter/theme-pack.json)。`fallbackClip` 指向已定义的待机动作 |
| `captions.json` | 见 [Starter 字幕](Starter/captions.json)。示例键 `hello` 对应语音条目的 `name` |

```powershell
# 查看工具是否可用
ffmpeg -version
node --version

# 先试导出。输入、输出请用两个互不包含的目录
.\Import-Theme.ps1 -Source 'D:\BarArt\MyBar' -Output 'D:\BarArt\Preview'

# 关闭游戏后，自动查找 Steam 安装
.\Import-Theme.ps1 -Source 'D:\BarArt\MyBar'

# 也可直接指定 FSD，下面是一条独立的替代命令
.\Import-Theme.ps1 -Source 'D:\BarArt\MyBar' -Fsd 'D:\SteamLibrary\steamapps\common\Deep Rock Galactic\FSD'
```

每次导入从源文件夹生成一个新的 `set-xxxxxxxxxxxx`。修改源素材后重新运行导入，重启游戏。`-Output` 只写独立目录，不会让游戏切换到这份预览。若要测试纯立绘，删掉 Starter 清单内的 `voices` 和 `captions` 两个字段及多余的逗号，保留 `stand`、`clips` 和 `fallbackClip` 即可。

### 在游戏里验收

- 靠近吧台或从另一边进入舞池，每次到访有 85% 概率触发一次 `greet`。出界至少 3.5 秒才算离开，两次抽取间隔至少 45 秒。普通点酒、正在说话和酒局期间会让路。短时间来回跨边界不能反复触发。
- 想随时测试同一句话，可以临时把它的 `roles` 改成 `["greet", "talk"]`，重新导入后打开原版酒单。检查头像、名字和字幕。直接点酒应在开场语音结束后再播回应。只关菜单会触发 `cancel`。
- 从舞池走出范围，已开始的台词会接到无线电通讯框。在配装界面，台词结束时应自行消失。字幕使用同一句语音的播放时间。
- 瞄准计分板按 E。检查三杯酒、数字和提示。选「决定」看洗杯，进入出牌后看手牌和酒局立绘。主题只改变表现，不读盲杯顺序和存档，也不能修改牌效、投币或胜负。
- 调试日志可搜索 `[Furnace]`、`记分板就绪`、`本机主题` 和 `入场招呼`。检查使用的主题名称、动作槽位、语音和字幕数量。自己的素材和日志请留在本机。

## 通用参数与目录

| 参数 | 说明 |
|---|---|
| `-Source` | 本地素材文件夹。根目录必须有一个 `idle` 文件，完整主题也要放 |
| `-Output` | 独立导出，不与 `-Fsd` 同用 |
| `-Fsd` | 手动指定含 `Binaries\Win64\FSD-Win64-Shipping.exe` 的 FSD 目录 |
| `-SteamApps` | 优先查找的 `steamapps` 目录 |
| `-Encoder` | 找不到 FFmpeg 时填 `ffmpeg.exe` 的完整路径 |
| `-Name` | 覆盖清单名字。默认 `Guest` |
| `-Fps` | 基础动作每秒取样帧数。1–30，默认 12。完整动作另看 `performance.fps` |
| `-KeepBarLights` | 强制保留原灯光，优先于 `lighting` |

JSON 使用 UTF-8，键名按模板大小写填写，不写注释或尾逗号。文件路径从素材包根目录起算，建议用 `/` 分隔，允许中文和空格。用普通文件，不使用盘符绝对路径、网址、`..` 或目录链接。不要改生成的 `theme.json`、`show.json` 或音频编号。

| 根字段 | 值与默认行为 |
|---|---|
| `version` | 输入清单固定为整数 `1` |
| `name` | 计分板左栏和对话框共用的酒保名，去首尾空格后 1–10 个字符，不能含控制符和尖括号 |
| `layout` | 基础动作画布，`square` 为 512×512，`wide` 为 640×480。有 `performance` 时默认宽屏，否则默认方形 |
| `lighting` | `stock` 保留酒吧灯光。`rose` 在本机启用暗粉色照明。完整主题默认 `rose`，基础主题默认 `stock` |
| `preferred` | 布尔值。未保存主题偏好时优先选此主题。完整主题默认开启 |
| `portraits` | 布尔值。完整主题默认开启，以免普通酒标覆盖已绘制的卡面 |
| `duelIcons` | 布尔值。开启后允许对应的特殊酒标签用于图标卡，默认关闭。提供了成套卡面时卡面优先 |
| `performance` | 可选的演出对象。省略时，使用下面的基础动作文件和同名音频 |


## 基础主题

只需在 `-Source` 指向的目录里放一份 `idle.png` 或 `idle.gif`。例如再加 `cheers.gif`、`cheers.voice.wav` 和 `cheers.sfx.ogg`，拿杯时就会播放这段动作并混合两条声音。基础主题在酒局时出现，常驻、头顶字幕和分阶段播放需要下面的 `performance`。

### 动作和声音

每个动作最多提供一种图像格式。支持 PNG、JPG、JPEG、GIF、APNG、WebM、MOV、MP4。转换器等比缩放，水平居中、底部对齐，空白部分填透明。透明动画建议先用有透明通道的素材试导出，检查是否带黑底。视频内嵌声音会被忽略。

- 混音文件直接用动作名，例如 `drink.wav`。分轨则用 `drink.voice.wav` 和 `drink.sfx.wav`，可只放一轨。二者不要与同名混音文件并存。
- 音频支持 WAV、MP3、FLAC、OGG、M4A。转换为 44.1 kHz 单声道，分轨混合权重为 1 和 0.65。基础文件每份最多 256 MiB。
- 下表时长是导入截取上限，游戏状态变化也能提前结束动作。待机和结算适合做无缝循环，举杯、饮用的末帧应能停留。缺失动作通常回退到 `idle`，`win` 可回退到 `tipsy`。

| 文件名，不含后缀 | 游戏内时机 | 最长毫秒数 |
|---|---|---|
| `idle` | 必填。待机、选酒单 | 3000 |
| `welcome` | 开局 | 1450 |
| `pour`、`pourTipsy` | 决定后洗杯 | 2950 |
| `select`、`selectTipsy` | 视线在可选酒杯上停留 | 2000 |
| `cheers`、`cheersTipsy` | 玩家举杯 | 2000 |
| `drink`、`drinkTipsy` | 玩家喝完，酒保跟饮 | 1620 |
| `tipsy` | 酒保醉态或结算反应 | 2000 |
| `card` | 出牌或规则提议 | 790 |
| `win`、`loss`、`draw` | 从玩家视角看，获胜、落败、平局 | 各 1650 |

同一动作有 `Tipsy` 版本时，酒保达到本场酒量的 60% 后可用。完整演出有独立的醉态分配，见下节。

### 酒标和数字

酒标用 `icon-键名.png`，例如 `icon-worm.png`。导入会转换为 256×256 透明底图。可单独替换，未提供的使用模组现有图标。

| 文件键名 | 特殊酒 | 对应牌的键名 |
|---|---|---|
| `worm` | 虫洞特调 | `flip` |
| `ice` | 亚肯黑啤 | `bell` |
| `lager` | 黑锁啤酒 | `kiss` |
| `flint` | 菲特洛克之喜 | `break` |
| `fire` | 炙爱 | `bless` |
| `smart` | 智慧黑啤 | `reset` |
| `giant` | 负岩麦芽酒 | `dope` |

另有 `icon-blackout.png` 可选。数字要一起提供 `digit-0.png` 到 `digit-9.png` 以及 `focus-0.png` 到 `focus-9.png`，共 20 张。后者是瞄准时的形态。请让各张图片的基线和留白一致，工具按原图复制。缺任何一张会整组使用内置数字。

## 完整主题的 performance 对象

完整主题优先使用 `performance` 的动作和音频。根目录 `idle` 仍然保留，以便导入基础版。这里每个路径都指向作者自己的文件。只列自己要用的可选字段，空的 `music`、`effects` 或 `duel` 对象会被当成不完整的素材组。

| 字段 | 类型与依赖 | 用途 |
|---|---|---|
| `clips` | 必填对象 | 动作键映射到文件，见后文 |
| `fallbackClip` | 一个已列入 `clips` 的键 | 填上它就能只覆盖几个动作。省略时需填满 71 个动作 |
| `fps` | 1–30 的整数，默认 24 | 完整动作的抽帧率 |
| `stand` | 618×1200 RGBA PNG | 常驻全身像，开启日常点酒服务和进场问候 |
| `radio` | 256×256 RGBA PNG，需要 `stand` | 头像。省略时借用全身像，推荐自己提供正方形头像 |
| `voices` | 语音条目数组 | 每条声音可绑定多个事件，仅有说话需求时无须做音乐和音效 |
| `captions` | 指向字幕 JSON 的相对路径，需要 `stand` | 近处使用原生头顶气泡，远处使用通讯框 |
| `mouth` | 对象 | 按动作提供三张嘴型图 |
| `effects` | 15 键对象，整组可省略 | 动作音效 |
| `music` | 31 键对象，整组可省略 | 主题点唱机曲库。未提供时不接管原曲库 |
| `duel` | 同时有 `cards` 和 `sounds` 的对象，整组可省略 | 完整手牌、计分与技能音效 |

### 先替换几个动作

将 Starter 中的 `performance.clips` 替换成下面对象，保留原来的 `fallbackClip`。补上引用的文件后，待机、打乱、举杯、饮用和结算就能分别看出变化。只覆盖一个档位时，其他档位会用备用动作。想覆盖所有醉态，可以让同一个文件出现在多个键下。

```json
{
  "STANDBY_A_TYPEA_01": { "file": "idle.png", "ms": 1800 },
  "SHUFFLE_A_TYPEB": "actions/mix.webm",
  "FLIP_CHEERS_A_TYPEA": "actions/first-toast.gif",
  "CHEERS_A_TYPEA": "actions/toast.gif",
  "CHEERS_A_TYPEA_Still": { "file": "actions/hold.png", "ms": 900 },
  "DRINK_A_TYPEA_01": "actions/sip.gif",
  "DRINK_A_TYPEA_02": "actions/gulp.gif",
  "FLIP_RESULT_A_TYPEB_01": "actions/after.gif",
  "RESULT_A_TYPEA_02": "actions/after.gif"
}
```

- 静态 PNG、JPG、JPEG 写成 `{"file":"图片路径","ms":1800}`。`ms` 是该动作的持续毫秒数，范围 25–15000。
- 动态 GIF、APNG、WebM、MP4、MOV 用路径字符串，也可只写 `file` 属性。不要填 `ms`。每段转换后 1–240 帧，最多 15 秒。24 fps 时最多 10 秒，长片可调低 `fps`。文件最多 512 MiB。
- 动作画布统一转换为 854×480，等比缩放、水平和垂直居中，补透明边。先把脸、手、杯沿在不同动作里画到同一基准位置，切换时就不会跳动。
- 缺省动作共用备用帧，不必复制图片。缺省的插入特效会跳过，以免出现两层酒保。动作键的 `FLIP_` 等前缀是标识的一部分，导入器不会替作者翻转图像。

### 动作速查

可直接复制 [完整模板](theme-pack.example.json) 的键名。精确拼写见 [ShowSlots.mjs](ShowSlots.mjs)。表中 `01…15` 指相应编号各占一个键，`A/B/C` 指按字母分别填写。动作选择由酒保当前酒量、连战对手等级和回合决定。普通档先做好，再补醉态和特殊回合。

| 动作或一组动作 | 美术建议与使用时机 |
|---|---|
| `BOW_A`、`SHUFFLE_A_TYPEB` | 欢迎鞠躬、换酒与洗杯。打乱本身由场景里的杯子完成 |
| `STANDBY_A_TYPEA_01…05` | 常态、微笑、眯眼笑、反差笑、开心。日常以自然表情为主 |
| `STANDBY_A_TYPEA_06…10` | 闭眼、惊讶、低落、认真、强烈反应 |
| `STANDBY_A_TYPEA_11…15` | 侧目、害羞、泪眼、圆眼夸张表情、眯眼夸张表情 |
| `STANDBY_A_TYPEA_MABATAKI`、`STANDBY_A_TYPEA_CLOSE` | 眨眼、短暂闭眼 |
| `STANDBY_A_TYPEB`、`STANDBY_A_TYPEB_02` | 较醉时的两种待机 |
| `STANDBY_A_TYPEC_01`、`FLIP_STANDBY_A_TYPEC_02`、`STANDBY_A_TYPEC_03…07` | 特殊待机、轻反应、待机、倒下、提议、同意、结算 |
| `CHEERS_A_TYPEA`、`CHEERS_A_TYPEA_Still`、`FLIP_CHEERS_A_TYPEA` | 举杯、举杯停姿、首轮举杯 |
| `CHEERS_A_TYPEB`、`CHEERS_A_TYPEC_01`、`CHEERS_A_TYPEC_02` | 醉态、特殊、最后一杯 |
| `DRINK_A_TYPEA_01/02`、`DRINK_B_TYPEA_01/02`、`DRINK_A_TYPEC_01/02` | 各两段，01 小口、02 大口。喝完再保持末帧。`DRINK_A_KEY` 为预留动作 |
| `SUGGEST_A_TYPEA/B/C`、`YES_A_TYPEA/B/C`、`RULE_CUTIN` | 提议、确认、规则插画 |
| `FLIP_RESULT_A_TYPEA_01`、`FLIP_RESULT_A_TYPEB_01`、`FLIP_RESULT_A_TYPEC_01` | 轻饮结算循环。第一档有机会使用 B |
| `RESULT_A_TYPEA_02`、`RESULT_A_TYPEB_02`、`RESULT_A_TYPEC` | 重饮结算循环。最后一个没有 `_02` |
| `FLIP_PUKE_A_01`、`FLIP_PUKE_A_02`、`PUKE_A_03…06` | 酒保倒下，04 和 06 供超出上限较多时使用 |
| `FLIP_WIN_A_TYPEA`、`WIN_A_TYPEB` | 玩家落败，先播一次酒保胜利动作，再循环胜利姿势 |
| `FLIP_TRICK_TYPE-` 加以下九种后缀之一 | 规则或卡牌的插入画面。`BOTTLE`、`CARD`、`RULE`、`BOTTLE-BOTTLE`、`BOTTLE-CARD`、`BOTTLE-RULE`、`CARD-CARD`、`RULE-CARD`、`RULE-RULE`。建议画成透明特效层 |


## 语音、字幕和口型

每个 `voices` 条目就是一条可以单独听懂的短句。加同事件的多个条目，游戏会在组里轮换，尽量避免连播同一句。剧情中必须连续播放的句子请留在素材库外。每条音频最多 100 MiB。完整主题音频交给 FFmpeg 解码，建议使用 44.1 或 48 kHz 的单声道 PCM WAV，支持从其他可解码格式转换。语音和动作音效时长为 25–300000 毫秒，实际建议用短句和短音效。

例如在 `performance` 内填入以下字段，两个名字都可自定。使用示范前请准备 `order.wav`、`reply.wav` 和 `portrait.png`，同时保留 Starter 的 `stand` 和动作字段。

```json
{
  "radio": "portrait.png",
  "voices": [
    { "name": "hello", "file": "hello.wav", "roles": ["greet"] },
    { "name": "order", "file": "order.wav", "roles": ["talk"], "phase": 999 },
    { "name": "reply", "file": "reply.wav", "roles": ["pour", "cheers"] }
  ],
  "captions": "captions.json"
}
```

配套 `captions.json` 的示例内容如下。

```json
{
  "version": 1,
  "language": "zh-Hans",
  "lines": {
    "hello": "欢迎光临！",
    "order": "今天想喝点什么？",
    "reply": "来，干杯！"
  }
}
```

- `name` 全包唯一，1–64 个 ASCII 字母、数字、连字符或下划线。`lines` 的键要和 `name` 一模一样。没有字幕的声音仍会播放。字幕是单行纯文字，1–80 个字符，不含控制符、尖括号或换行。建议每句 10–18 个汉字，方便在头顶阅读。
- `roles` 允许 1–12 个互不重复的事件键。一个全局问候可以复用在不同事件。如果不想开局与进门重复同一句，为 `greet` 和 `start` 准备不同音频。
- `phase` 是偏好。默认 `999` 通用，`-1` 只参加全池轮换。酒局按酒保醉度比例分组，0%、20%、40%、62%、86% 起分别对应 `0`、`10`、`20`、`30`、`40`。有匹配子集时大约三分之二先从当前档与通用语音里抽，余下机会使用全池。`talk` 和日常服务独立随机。
- 进门不会打断现有台词。快速打开菜单后购买会等开场白自然播完。进入配装页不截断语音，字幕随播放结束清理。可选头像和头顶气泡均由运行时套入原生控件，图片中无需绘制文字和边框。

### 语音事件速查

| `roles` 里的值 | 时机 |
|---|---|
| `greet` | 进入酒吧或舞池。没有单独问候时依次借用 `welcome`、`talk` |
| `talk` | 日常点酒菜单、舞池闲聊、酒局空闲对话 |
| `pour`、`cheers` | 正常买酒时抽回复。酒局中也用于换酒、洗杯或举杯 |
| `cancel` | 关闭酒单、退出或撤销相关操作 |
| `start`、`resume` | 直接从计分板开局、继续已暂停的酒局 |
| `welcome`、`again`、`idle` | 欢迎、再次进入、等待。事件出现与当前局面相关 |
| `settings`、`confirm` | 设置变更、兑换或确认操作 |
| `select` | 在可选杯上停留。每次发杯限制触发，避免扫过杯子连续打断 |
| `heavy`、`light`、`spiked` | 重饮、轻饮、受特定牌影响的饮用 |
| `draw`、`puke` | 平局、酒保喝倒 |
| `victory`、`invite` | 酒保获胜时玩家昏倒、玩家在医务室醒来后收到邀请 |
| `check`、`two`、`calm`、`flip`、`bell`、`kiss`、`break`、`bless`、`reset`、`dope` | 对应主动牌打出。被动牌不需要语音 |
| `rival-combo` | 组合规则。`rival-first` 是预留键 |
| `rival-` 后接下列任意一个后缀 | 对应酒保提议的规则。`double`、`triple`、`tax`、`water`、`spirit`、`sins`、`astra`、`sudden`、`end`、`chaos`、`fog`、`limit`、`hangover`、`blind`、`ban`、`decree`、`last`、`favor` |

### 嘴型

`performance.mouth` 以已经提供的动作键为索引，每个键填三个 854×480 透明 RGBA PNG，依次是闭口、小口、大口。按对应动作画布将嘴画在原位，四周透明。工具每 80 毫秒估算一次音量。闭口时显示原画，另外两档覆盖嘴型，插画占用此层时暂不覆盖。相同动作的每帧使用相同定位，适合头部移动小的待机动作。

```json
{
  "STANDBY_A_TYPEA_01": ["mouth/closed.png", "mouth/small.png", "mouth/open.png"]
}
```

## 主题音乐与音效

`music`、`effects` 和 `duel.sounds` 都是「固定键名 → 本地音频路径」的 JSON 对象。各组可复用一个文件测试。例如先把完整模板中 `music` 的每个值换成同一首短曲，再逐步替换。请用模板的准确键名，连字符与下划线有区别。没有这组资源时直接省略整组。创作时请为声音留出余量，游戏里的语音、音乐和音效各自遵循原生音量设置。

### 点唱机曲目

曲目键都以 `bgm` 开头。下表为节省空间只写后缀。每组从同一位置切进另一层，建议保留一致的小节、开头和尾部静音。单曲 25 毫秒到 5 分钟，单文件最大 100 MiB。

| 填写的后缀 | 用法 |
|---|---|
| `010`、`110`、`120`、`130`、`140`、`170`、`190`、`210` | 日常点唱机列表 |
| `020-1`、`020-2`、`020-4` | 一首酒局曲的清醒、微醺、重醉版本。三个版本解码后长度需相同，精确到毫秒 |
| `030`、`040`、`050` 各加 `-1`、`-2`、`-4` | 同上。每个编号各自成组 |
| `060_1`、`060_2`、`060_4` | 同上，本组用下划线 |
| `070`、`080`、`090`、`100` | 同一首曲的四档。前三个等长，第四个可变速，保持相同乐句结构 |
| `150_2`、`180`、`200` | 独立酒局曲，不切换变体 |
| `160` | 预留，不会自动播放。使用完整映射时仍需填键，可指向已有文件 |

三档曲按玩家当前醉度占上限的三等分选层，四档曲按四等分。各档只算一首曲的一个版本。无需为节日活动额外制作音乐。

酒局曲目通过原版点唱机播放。点唱机或其音乐组件暂时不可用时，先在吧台附近播放，组件恢复后从当前进度接续。酒局音乐播放期间会暂停钻台的日常或活动背景乐，离桌后只恢复本模组暂停的原曲。开启直播模式会停用主题音乐，酒局中手动点播新歌会让出点唱机。

### 动作音效

| `effects` 键 | 声音建议 |
|---|---|
| `BottleChange`、`FocusGlass`、`SelectGlass`、`PutGlass` | 换酒、注视、选杯、放杯 |
| `CheersReaction`、`Drinking` | 碰杯、饮用 |
| `TrickCardServe`、`TakeTrickCard` | 出牌、得牌 |
| `TrickBottle`、`TrickCard`、`TrickRule` | 与酒杯、卡牌、规则相关的动作 |
| `TrickCombo1`、`TrickCombo2`、`SealRule`、`GainCoins` | 组合效果、撤销规则、获得硬币 |

## 手牌和计分

`performance.duel.cards` 需要 49 个键，包含 `back` 一张牌背，以及下列 12 种牌的四个等级。用连字符连接，例如 `check-1` 到 `check-4`。建议 320×566 的 RGBA PNG，等比例、四周留出少量安全边。牌面在场景里是竖向小长方形，效果说明会在瞄准时由游戏显示，图上保留能分辨种类和等级的图形即可。

| 键 | 含义 | 键 | 含义 |
|---|---|---|---|
| `check` | 查验 | `two` | 双杯双饮 |
| `calm` | 冷静 | `flip` | 天堂地狱 |
| `bell` | 错乱之钟 | `kiss` | 呕吐之吻 |
| `break` | 碎杯破局 | `bless` | 恶魔的祝福 |
| `reset` | 重置一饮 | `dope` | 兴奋剂 |
| `liver` | 恶魔之肝，被动 | `drunk` | 烂醉，被动 |

`performance.duel.sounds` 配套提供 38 个短音效，每个最长 30 秒。建议计分音效短促，不要留开头静音。键名中的点属于键本身，例如 `"score.up.1": "score/tick-1.wav"`，不要拆成多层对象。

| 分组 | 键名 |
|---|---|
| 计分 | `score.up.1` 到 `score.up.9`，`score.down.1` 到 `score.down.9` |
| 回合、硬币和弃牌 | `challenge.bonus`、`coin.flip`、`coin.settle`、`card.lost`、`round.start`、`coins.lose` |
| 卡牌 | `trick.check`、`trick.bless`、`trick.two`、`trick.bell`、`trick.bellFail`、`trick.break`、`trick.calm`、`trick.dope`、`trick.reset`、`trick.kiss` |
| 补充及预留 | `trick.flipWater`、`trick.flipSpirit`、`round.count`、`level.count` |


## 输出、更新和恢复

导入前先关游戏并保留源文件。工具会检查输入、建立新的一套文件，最后切换索引。失败时现有索引和在用的声音包会保留。以下路径从 `Deep Rock Galactic\FSD` 起算。

| 生成物 | 安装位置 |
|---|---|
| `theme.json` | `Saved\Mods\FurnaceShift\Theme\theme.json`。其中的 `set` 指向当前生效的目录 |
| `set-xxxxxxxxxxxx` | 放在 `theme.json` 旁边。含基础动作，按需包含 `show.json`、`duel.json`、字幕、口型和卡面 |
| `FurnaceThemeLocal_P.pak` | 含完整语音、动作音效或音乐时生成，放到 `Content\Paks` |
| `FurnaceDuelLocal_P.pak` | 有 `duel` 时生成，放到 `Content\Paks` |

- 默认安装会放到对应位置。独立 `-Output` 模式把这些文件放在输出根目录。手动部署只复制本次生成的索引、对应 `set` 和终端列出的声音包。不要把原始 `theme-pack.json` 当成导出的 `theme.json`。不要同时放两套同用途的本地声音包。
- 要回到旧主题，最简单的方法是重新导入保存的源文件夹。已有索引被替换时，新 `set` 里会保留 `previous.json`。替换现存声音包时还会有 `previous-pak.bak` 和 `previous-duel.bak`。手动恢复前先备份当前版本，再把旧索引与同一版声音包按上表原名成套放回，保留旧索引引用的 `set`。
- 游戏只读当前索引选中的一套素材。主题选择保存在 `Saved\Mods\FurnaceShift\guest.json`。切回原主题可以直接用取币机。彻底卸载时关闭游戏，移出上表中的本地主题文件和相应偏好。`Saved\SaveGames` 中有游戏进度，卸载主题不需要动它。
- 0.11 的通用主题可以沿用。若酒局仍有立绘，但平时看不到酒保且听不到酒局音乐，请在 `UE4SS.log` 里搜索 `[Furnace]`。如果日志提示 `show.json` 版本不兼容，请备份旧主题和本地声音包，用这版工具从源文件夹重新导入。当前完整版索引用版本 2，直接改版本号无法转换资源。
- 多人局每位玩家安装自己的主题，文件不会通过房间传给队友。

## 常见问题

| 现象 | 先检查 |
|---|---|
| 已导出，但进酒吧只看到原酒保 | 检查是否只用了 `-Output`，是否在取币机里选择了本地主题。基础主题或未提供 `stand` 的演出只在酒局显示 |
| 启动时提示没有待机图 | 根目录放一份 `idle.png` 或 `idle.gif`，完整主题也需要。每个文件名只选一种扩展名 |
| 图片报 `Expected an RGBA PNG` | 在绘图软件中用带透明通道的真彩色 PNG 导出。仅改后缀或使用调色板 PNG 不行 |
| 部分动画一直是待机 | 缺省动作会复用 `fallbackClip`。先从 `SHUFFLE_A_TYPEB` 验证，决定酒单时一定能看到洗杯。确认键名大小写 |
| 台词可听见但没有字幕 | 检查 `stand`、`captions`、语言和语音 `name`。通过打开正常酒单测试 `talk`。只有 `greet` 的样例可能这次没有抽中 |
| 曲目切换失败 | 按报错的毫秒值裁齐同一组版本。先去掉整个 `music` 字段测试语音，再恢复曲库 |
| 更新后声音与画面错位 | 核对索引、`set` 和声音包来自同一次导出，检查 `Content\Paks` 是否残留其他版本。关闭游戏后再更换并重启 |
| 需要查看完整接口 | [最小清单](Starter/theme-pack.json)、[字幕例子](Starter/captions.json)、[完整清单](theme-pack.example.json)、[所有键名](ShowSlots.mjs) |

请将自己的主题源文件、生成物和游戏录像放在个人目录，避免误加入公开仓库或基础模组发布包。
