# Furnace Shift · 炉心酒局

《深岩银河》Steam Windows 版的太空钻台酒吧小游戏。瞄准吧台的计分板按 **E** 就能开始 99 场连战。酒杯、手牌、取币机和计分板都在原有场景中，局外照常点酒。

[下载 0.12.0 整合包](release/FurnaceShift-Release-v0.12.0.zip) · [主题制作指南](tools/theme/README.md) · [最小模板](tools/theme/Starter) · [完整接口示例](tools/theme/theme-pack.example.json)

> [!IMPORTANT]
> 公开代码和整合包只提供通用主题接口与模组自制资源。请自行准备有权使用的图片和声音。第三方主题素材仅供个人在本机非商业使用，请勿随模组分发。模组不会读取其他游戏或从网络获取素材。
>
> 本模组是非官方社区作品，与 Ghost Ship Games、Coffee Stain 均无隶属或背书关系。

## 安装

先关闭游戏，安装 UE4SS.Lite、UE4SSL.JavaScript 和 UE4SSL.JavaScript.Framework（ReactorUMG）。解压整合包后选择一种安装方式。

- **MintCat** 支持 UE4SSL JavaScript 的版本中，选择「添加 Mod → Local」，打开内层的 `Furnace Shift v0.12.0.zip`，启用并重新集成。
- **手动安装** 将 `FurnaceShift-Win64.zip` 解压到 `Deep Rock Galactic\FSD`，合并 `Content` 与 `Binaries`。检查 `Content\Paks\FurnaceShift_P.pak` 和 `Binaries\Win64\ue4ss\Mods\FurnaceShift\js\main.js` 都在。

基础包使用原版酒保，可直接游玩。使用会改变游戏信用点的兑换功能前，建议先备份游戏存档。

## 在吧台怎么玩

| 目标 | 操作 |
|---|---|
| 计分板 | 按 E 直接开局或继续暂停的酒局，开局不扣信用点 |
| 三杯明酒 | 吧台上直接显示模型和度数。用准星查看效果与特殊酒对应的下一轮抽牌 |
| 「重抽」「决定」 | 瞄准按钮按 E。每轮首次重抽免费，之后按按钮标价收费。决定后只发一次酒单奖励，三杯飞起打乱，落回吧台时统一为盲盒白啤和问号 |
| 手牌 | 瞄准查看效果，左键一次准备，再点同一张打出。需要指定目标时按提示左键选杯，也可准备后直接左键点杯。点空白取消。超出手牌上限时也用两次左键弃牌 |
| 酒杯 | 查验后才显示真实杯型和数字。按 E 拿杯，左键喝酒。直接饮用问号杯只结算数值。获得的牌借用原生啤酒图标动画展示 |
| 离开 | 走出酒吧和舞池会暂停，恢复正常点酒与小费。回来瞄准计分板按 E 继续 |
| 赛果 | 获胜后继续连战，平局重开本场。落败后触发原版昏睡，醒来后可重试 |

### 硬币与信用点

酒局硬币可以靠决定酒单、弃牌和胜局或平局结算获得。没有 999 枚的游戏上限。重抽酒单、重抽规则、部分规则费用和跳关会消耗硬币。

- **原版小费机** 在选酒单、出牌、弃牌或选择规则时，对准机器按 E，用 5 信用点换 5 枚。局外仍是正常小费。
- **金色取币机** 位于计分板下方。局中同样的交互阶段按 E，每次最多取出 50 枚，余额不足时取剩余数量，按 1 比 1 换回信用点。局外按 E 可分批或全部取出，也可切换酒保、声音或跳关。
- 兑换会实际修改当前玩家的游戏信用点。双倍和三倍规则只影响酒局内的相应收益和支出，兑换比例固定。拿杯、洗杯和结算期间暂停兑换。余额或存档异常时，先按屏幕提示重读，避免重复操作。

当前平衡中，三杯度数相加，两个同款乘 1.5，三个同款乘 2，向下取整。每个特殊酒再加 3 枚，合计最低为零。弃一张牌获得 3 枚。胜局与平局基础结算为酒保酒量上限的两倍加玩家剩余酒量，酒保超过上限至少 10 点再加 20。适用的加倍规则在最后结算。

## 自己做一个酒保主题

运行主题导入器需要 PowerShell 7 和 FFmpeg。包含 `performance` 的主题还需要 Node.js 22.15 或更新版本。

1. **仅换酒局中的立绘**。新建素材文件夹，放入 `idle.png` 或 `idle.gif`。
2. **想让酒保平时也在场**。复制 `ThemeKit\Starter`，加入自己的 `idle.png`、`stand.png` 和 `hello.wav`。修改两个 JSON 里的名称与字幕。一套备用动作即可开始测试。
3. 关闭游戏，在 `ThemeKit` 中打开 PowerShell 7，把下面的路径改成自己的素材文件夹，然后运行导入器。也可加 `-Output 'D:\BarArt\Preview'` 做独立导出。

```powershell
.\Import-Theme.ps1 -Source 'D:\BarArt\MyBar'
```

重新启动游戏，在局外通过取币机的「换酒保」选择主题。启用常驻主题后，进入酒吧或舞池有机会听到招呼。带字幕的台词在近处使用游戏原生头顶对话框，远处转为通讯框。进入配装页时语音继续播放，结束后字幕自动收起。

[主题制作指南](tools/theme/README.md) 包含画布尺寸、动作时机、语音事件、字幕、口型、音乐分层、卡面、计分音效、导入故障排查和回滚说明。完整键名参见 [ShowSlots.mjs](tools/theme/ShowSlots.mjs)。个人素材与导出文件请留在仓库外。

## 多人钻台

安装模组的主机与客机各自使用本机主题、酒单、手牌、计分板和存档，独立对战本机酒保。酒局、硬币和主题素材不通过房间同步。队友可正常点酒，多人公共点唱机保留原版歌单。多人酒杯沿用第一人称右手挂点和原版动作，临时酒杯不会写入队友背包。昏睡和救援由房间原版规则处理。

## 更新与卸载

- 更新时先备份存档和主题，禁用旧版，再成套替换基础模组的 PAK 与脚本。0.11 通用主题可沿用。旧试验版主题若无法识别，请按指南重新导入，避免多个声音包同时挂载。
- 卸载前可在取币机结清硬币。MintCat 用户禁用后重新集成。手动安装用户移出 `Content\Paks\FurnaceShift_P.pak` 和 `Binaries\Win64\ue4ss\Mods\FurnaceShift`，保留公共依赖。
- 卸载本地主题请移出 `Content\Paks` 下的 `FurnaceThemeLocal_P.pak`、`FurnaceDuelLocal_P.pak` 和 `Saved\Mods\FurnaceShift\Theme`、`Saved\Mods\FurnaceShift\guest.json`。保留 `Saved\SaveGames` 内的游戏存档。

## 开发和发布

- `js/` 存放 UE4SSL JavaScript 运行时代码，`ue/` 和 `art/` 存放 UE 4.27 原生工程和自制资源，`tests/` 存放自动测试。`local/` 与 `scratch/` 不进入公开仓库和发布包。
- 在本目录执行 `npm test`。完整导入测试使用 PowerShell 7、FFmpeg 和 Node.js 22.15+ 生成临时素材。[GitHub Actions](.github/workflows/ci.yml) 运行同一批测试，无需安装 UE。
- 构建需 UE 4.27、Windows C++ 工具链和本地开发环境。非默认引擎目录可设置 `FURNACE_UE_PATH`。执行 `.\tools\package.ps1 -Cook` 后，`release/` 中生成一个整合包，包含 ThemeKit、MintCat 导入包、可选的手动安装包、使用说明和许可证。发布由维护者手动完成。

## 许可证

除另有说明外，本项目创作的代码、文档、自制美术和构建资源采用 **PolyForm Noncommercial License 1.0.0**（`PolyForm-Noncommercial-1.0.0`），仅允许非商业用途。商业使用需另行取得许可。完整条款见 [LICENSE](LICENSE)。

用户自行提供、转换或修改的第三方素材，版权归各自权利人所有，不受本项目许可证授权。
