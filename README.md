# Furnace Shift

《深岩银河》Steam Windows 太空钻台的本地角色主题与酒吧小游戏模组。本仓库包含模组代码、测试、通用 Theme Pack 导入工具和可直接导入 MintCat 的发布包；不包含任何外部游戏或第三方角色的美术、音频、视频、文本或规则资料。

> [!IMPORTANT]
> 本仓库和 ThemeKit 发布包不附带任何外部游戏或第三方角色素材。Theme Pack 中素材的所有权和使用许可由使用者自行负责。在本机提取、转换或生成的主题素材仅限个人、非商业使用，不得转发或再分发，也不属于本项目的许可证授权范围。
>
> 本模组是非官方社区作品，与 Ghost Ship Games、Coffee Stain 均无隶属或背书关系。

## 仓库组成

- `js/`：UE4SSL JavaScript 运行时脚本。
- `ue/`：Unreal Engine 4.27 原生模组源码与打包辅助代码。
- `art/`、`ue/` 中的运行时资源：本模组自己的美术与构建资源。
- `tools/theme/`：通用的 Theme Pack 素材导入器。输入由使用者提供，不读取外部游戏，也不包含一键提取脚本。
- `tests/`：Node.js 自动测试。
- `release/`：单个整合发布包，内含 `ThemeKit/`、MintCat 导入包、可选手动安装包、简短使用说明和许可证。

`local/`、`scratch/` 等个人目录不进入仓库，也不随发布包分发。

## 环境要求

- 《深岩银河》Steam Windows 版，单人或多人太空钻台。
- UE4SS.Lite。
- UE4SSL.JavaScript 和 UE4SSL.JavaScript.Framework（ReactorUMG）。
- 使用 ThemeKit 导入自己的主题时，需要：
  - PowerShell 7 和 FFmpeg；
  - Node.js 22.15 或更新版本（仅含 `performance` 的完整 Theme Pack 需要）。

仓库不捆绑外部游戏素材或提取工具。Theme Pack 的目录结构和完整模板见 [tools/theme/README.md](tools/theme/README.md) 和 [theme-pack.example.json](tools/theme/theme-pack.example.json)。

## 快速开始

从 `release/` 下载并解压整合包 [FurnaceShift-Release-v0.11.0.zip](<release/FurnaceShift-Release-v0.11.0.zip>)。后续步骤使用解压目录中的文件，包内另有一份简短使用说明。

### 1. 用 MintCat 导入基础模组

在 MintCat 中选择「添加 Mod → Local」，打开 `Furnace Shift v0.11.0.zip`，启用后重新集成。需要使用支持 UE4SSL JavaScript 的 MintCat/UE4SS 版本。

如果不使用 MintCat，也可以把 `FurnaceShift-Win64.zip` 解压到游戏的 `Deep Rock Galactic\FSD`，合并 `Content` 与 `Binaries`，并确认存在：

- `Content\Paks\FurnaceShift_P.pak`
- `Binaries\Win64\ue4ss\Mods\FurnaceShift\js\main.js`

### 2. 可选：加载自己的本地主题

没有本地主题时，模组使用《深岩银河》自带的酒保主题。要使用自定义主题，先准备自己的 Theme Pack，然后在 `ThemeKit` 文件夹中打开 PowerShell 7：

```powershell
.\Import-Theme.ps1 -Source '<你的 Theme Pack 文件夹>'
```

需要生成到独立目录时加 `-Output '<输出目录>'`。完整 Theme Pack 的 `theme-pack.json`、71 个动作槽位、语音、音乐、卡面和口型接口见 [tools/theme/README.md](tools/theme/README.md)。只替换少量立绘或动作时，可以使用只含 `idle.png` 等文件的基本 Theme Pack。转换完成后再启动游戏。

## 在酒吧开局

在太空钻台的吧台前瞄准计分板按 E，选择练习或信用点押金。每轮先选酒单再洗杯。初始三杯都是同款问号杯。瞄准手牌查看说明，按 E 出牌，需要指定酒杯时再对准目标按 E。查验后能看到酒杯模型、度数和特殊酒对应的牌。直接喝问号杯只结算分数。

按 E 拿杯、左键喝酒。实际得到的牌会借用原版啤酒图标动画依次展示。走出酒吧和舞池会暂停酒局，回到计分板按 E 继续。输掉一场会触发原版昏睡，平局重开本场。

在本地主题的酒保说话时打开装备台，语音和字幕会在配装页继续。说完后通讯框会自动收起。提前退出配装也不会让这句话从头播放。

## 多人钻台

装有模组的主机和客机各自使用本机的主题、酒单、手牌、计分板与存档。每位玩家独立对战本机酒保，房间内不共享同一副牌或押金。队友可以照常点酒，多人公共点唱机保留原版歌单。多人拿杯沿用第一人称右手挂点和原版动作，临时酒杯不会写入队友的背包。

单人输局由 DRG 送回医务室。多人主机倒地后可被提前救起，未获救时使用自己的医疗床位。客机的倒地、救援及回床由所在房间的原版规则处理。

## 更新与卸载

- 更新时先禁用旧版本，再替换基础模组的 PAK 和脚本；主题按 ThemeKit 的说明保留或重新导入。
- 本版本的完整本地主题使用新的 Theme Pack 数据结构。升级前请删除旧的本地主题目录和旧主题 PAK，再用当前 ThemeKit 重新导入。
- 卸载基础模组时删除 `Content\Paks\FurnaceShift_P.pak` 和 `Binaries\Win64\ue4ss\Mods\FurnaceShift` 目录，公共依赖保留。
- 卸载本地主题时删除生成的 `FurnaceThemeLocal_P.pak`、`FurnaceDuelLocal_P.pak`、`Saved\Mods\FurnaceShift\Theme` 以及对应偏好文件；不要删除 `Saved\SaveGames` 中的其他存档。
- 如果使用押入信用点的入口，请先在游戏内结清局面，并备份原版存档。

## 开发与测试

- 运行时脚本使用 Node.js 开发测试，在仓库根目录运行 `npm test`。主题导入测试会生成一段合成 Theme Pack 并验证完整导入流程。
- 重新打包需要 UE 4.27、Windows C++ 工具链和本地开发环境；入口是 `tools/package.ps1`（UE 不在默认位置时设置 `FURNACE_UE_PATH`）。打包会在 `release/` 生成单个整合包 `FurnaceShift-Release-vX.Y.Z.zip`，内含：
  - `ThemeKit/`：通用 Theme Pack 导入工具和接口模板；
  - `Furnace Shift vX.Y.Z.zip`：MintCat 本地导入包；
  - `FurnaceShift-Win64.zip`：可选的手动安装包；
  - `使用说明.txt` 和 `LICENSE`。
- 发布时只上传这个整合包。发布由维护者在本机运行 `tools/package.ps1 -Cook` 后手动完成。

### GitHub Actions

仓库的测试工作流 [`.github/workflows/ci.yml`](.github/workflows/ci.yml) 在 GitHub 托管的 `windows-latest` 上安装 Node.js 和 FFmpeg，运行 `npm test`，不需要 UE。PAK 由维护者在本机用 UE 4.27 cook 后手动发布。

## 许可证

除另有说明外，本仓库内由本项目创作的代码、文档、自制美术与构建资源采用 **PolyForm Noncommercial License 1.0.0**（SPDX：`PolyForm-Noncommercial-1.0.0`），仅允许非商业用途。商业使用需另行取得许可。完整条款见 [LICENSE](LICENSE)。

用户自行提供、提取、转换或修改的第三方素材，版权归各自权利人所有，不受本项目许可证授权。请确保你对这些素材拥有合法使用权；不得将第三方素材加入本仓库或随模组分发。
