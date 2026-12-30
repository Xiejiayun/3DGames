# 《零号潮汐》第一章 · 最后一班渡轮

直接打开 `games/ZeroTide.html` 即可断网游玩，文件名大小写保持不变。工具、测试和 Blender 不参与游戏启动。本轮没有修改平衡、兵种、关卡、AI、战斗、寻路、存档或回放格式，也没有加入自动指挥。

## 玩家看到的变化

| 环节 | 原有表现 | 本轮 |
|---|---|---|
| 过关与勋章 | 勋章条件主要在战前和战后出现 | 目标栏并列出海过关和抵达耐久 ≥75%。实到耐久向下显示，74.99% 不会显示为 75%。判定仍取原始耐久 |
| 南岸 C 站 | 提示派地面部队进圈 | 显示可调、选中、行进或圈内的陆军数。按 G 或点陆军，按 O 或点目标，再右键或轻点塔身。丢站及争夺都暂停装船，夺回后续计 |
| 24 秒装船 | 已有一名单位在护航就可能隐藏准备提示 | 舰、机分列计数。已下令含排队，正在接近须有实际位移且距离缩短，在侧护卫复用原半径 `max(11, 5 × r)`。后两项属于已下令，不相加。已派气垫艇另列 |
| 海上交火 | 依赖自行观察 | 方位以归港号为中心、按小地图指北。只读取可见且实际瞄准本船或在侧护卫的射手。未读取隐藏目标、私有集火指令或未来航线 |
| 抢修空投 | 低于 64% 且冷却完毕时优先提醒 | 低于勋章线时提示可用性。按 C 或点扳手再点船位，花 260 资金和 4 潮晶，最多恢复满耐久的 45%，冷却 66 秒。点不可用技能会解释雷达、供电、冷却、资金或潮晶限制 |
| 战术复盘 | 固定越线标记，缺当时资源上下文 | 取首次跌破 75% 的一步，若未越线取单步最大损失。记录位置、耐久、已派及在侧护航、资金、潮晶、抢修状态和一句下局建议。无损时沿用原复盘。关键时刻可回看前 6 秒 |
| 归港号 | 橙色甲板、原有船号 | 双烟囱后倾，驾驶台用深色衬底托出暖色横灯，左红右绿，保留 317。沿用原引航塔，未添加岸标 |

任务栏沿用原按钮，一次最多高亮一个操作。手动瞄准、自由调度、跟船与退出跟船保留。系统设置可关闭首关指引。回放不显示操作引导。三种复盘路径复用同一组函数，记录来自实际模拟步。原存档里的通讯文本不改写，展示和朗读时才应用首章文案。

## 固定步长回归

使用游戏本身的 `Yn`、命令分派器 `pn`、每秒 15 步。原种子为 1741、1367、2026、810、6552 以及 96977 × 1–25。复核组另取 7000001 + 104729 × i，i 从 0 到 29。各组 30 局。只按任务结局“归港号驶出封锁线”计胜，同时核对 `won` 和独立的 `optional`。

标准第 3 秒派最初 27 个地面单位占 C，转为装船的第一步下护航令。抢修组仅在启航后 `ceil(100 × hp / max) < 64` 时于渡轮实时位置使用一次。不增加生产和其他调度。

| 策略 | 原件过关 | 最终过关 | 最终勋章 | 抢修成功局数 |
|---|---:|---:|---:|---:|
| 只派陆军 | 0 | 0 | 0 | 0 |
| 加两舰 | 10 | 10 | 0 | 0 |
| 两舰加一机 | 25 | 25 | 0 | 0 |
| 两舰加一次抢修 | 30 | 30 | 0 | 30 |

仅两舰，改变陆军出击时点。除见习 24 秒组有 2 枚勋章外，下表各组均为 0 枚。

| 样本 / 难度 | 3 秒 | 12 秒 | 24 秒 | 42 秒 | 60 秒 | 90 秒 |
|---|---:|---:|---:|---:|---:|---:|
| 原种子 · 标准 | 10 | 13 | 13 | 16 | 14 | 25 |
| 原种子 · 精锐 | 26 | 27 | 25 | 17 | 25 | 25 |
| 新种子 · 标准 | 9 | 15 | 23 | 16 | 19 | 27 |
| 新种子 · 精锐 | 23 | 25 | 20 | 18 | 26 | 28 |
| 原种子 · 见习 | 30 | 30 | 30 | 30 | 30 | 30 |

首个原种子标准双舰组也包含在策略表内，不重复用于合并分析。上述数据是固定输入的回归结果，不推断真人通关率。另有一局屏幕演示使用种子 2026，两舰接令 3 秒后增派战机，后段再抢修，抵达耐久 86%。这是组合操作样例，单列于四组之外。

### 为什么第 3 秒两舰早攻时精锐反而更常过关

以下仅适用于首章这套指令。每种难度和时点合并原种子与新种子共 60 局。32 米为诊断用的到达线，游戏逻辑没有这条线。首轮从渡轮首损起取 75 个模拟步，含首步、终点不含。伤害按每次实际扣血累加，含溅射、去除溢出，记录值保留两位小数。

| 观测 | 标准 3 秒 | 精锐 3 秒 | 标准 90 秒 | 精锐 90 秒 |
|---|---:|---:|---:|---:|
| 过关 | 19 | 49 | 52 | 53 |
| 下令至装船中位秒数 | 8.3 | 8.3 | 17.5 | 17.7 |
| 启航至首艘敌舰入圈中位秒数 | 28.5 | 28.5 | 28.9 | 28.9 |
| 启航至渡轮首损中位秒数 | 32.7 | 32.7 | 33.6 | 33.5 |
| 启航至首次实际锁船中位秒数 | 33.8 | 33.8 | 34.3 | 33.9 |
| 首轮平均损失 | 196.3 | 225.3 | 250.8 | 233.2 |
| 首次补舰资金中位数，仅计尝试者 | 3504 | 368.5 | 1846 | 324 |
| 首次补舰缺钱 / 有尝试 | 0/60 | 49/60 | 3/51 | 52/60 |
| 增援舰入圈局数 | 60 | 21 | 43 | 17 |
| 增援巡洋舰向渡轮开火局数 | 38 | 1 | 14 | 1 |
| 增援舰对渡轮的平均伤害 | 499.1 | 94.0 | 186.2 | 76.3 |
| 敌机对渡轮的平均伤害 | 586.4 | 650.8 | 436.0 | 188.9 |

- **交火顺序**　3 秒组标准有 53 局、精锐有 50 局首损来自瞄准护舰的炮弹溅射。以 1741 标准为例，第 974 步我巡洋舰从 (−13.77, 56.60) 向敌快艇 (10.49, 61.43) 开火。敌巡洋舰第 989 步选中我快艇，996 步发射，1016 步溅射位于 (−15.72, 62) 的渡轮，实损 56.55。1038 步才改锁渡轮，1040 步收到集火命令。首轮共损 217.55。
- **后段补舰**　首章敌军 42 秒前的生产目标为 29，之后标准 52、精锐 75。工厂、兵营和起降场先于船坞占用资金。65 秒后存舰不足两艘且其他条件允许时才尝试补舰，巡洋舰 930、快艇 440。1741 标准第 1209 步船坞有 3871 资金，1412 步补出巡洋舰。精锐第 1138 步只余 9 资金，订舰失败。
- **空军与时机**　精锐初始战机先去 C 站，3 秒组有 57 局在渡轮首损之前阵亡，标准 0 局。但精锐的全程空袭均损仍更高。90 秒出击时两组均已被敌人占 C，夺站过程变长。标准首次增援入圈时至计划抵达的剩余时间中位数从 29.2 秒缩短到 14.4 秒。此处用实际胜局共同的 1309 步航时计算，沉没局也按预计航程计。中间各时点没有单调趋势。

仅在浏览器测量副本中分别改变一个条件，均为原种子与复核组合计，不进入游戏页。

| 每组 60 局的过关数 | 原规则 | 排除增援舰对渡轮的伤害 | 互换首波飞机是否调往 C | 互换生产目标 52 / 75 |
|---|---:|---:|---:|---:|
| 标准 3 秒 | 19 | 60 | 36 | 50 |
| 精锐 3 秒 | 49 | 57 | 47 | 19 |
| 标准 24 秒 | 36 | 60 | 28 | 54 |
| 精锐 24 秒 | 45 | 58 | 36 | 20 |
| 标准 90 秒 | 52 | 57 | 37 | 53 |
| 精锐 90 秒 | 53 | 56 | 55 | 26 |

互换生产目标后，3 秒组的首次补舰缺钱局数变成标准 27、精锐 0，进入观测圈的增援舰变为 49、60 局。支出顺序、补舰和持续接敌时间是早攻差异的重要原因。改变首波空军或生产目标也会改变随机数消耗与后续交战，90 秒组的占站时间尤其容易变化。实验仍在实际转入装船时发令，不能把各列差值相加或推广到其他战术。当前不调数值，保留见习和原有多条可行路线。

## 复跑与核验

以下命令在隔离工作树根目录使用 PowerShell。先安装仓库开发依赖并准备 Playwright Chromium。可以用 `ZEROTIDE_CHROME` 指定本机浏览器。游戏本身不依赖 Node、Python 或网络。验收包中的脚本供在完整仓库内复跑。若要保留封存的截图和日志，请在另一份隔离副本运行，重跑会刷新同名结果。

本次先在原件上执行 `node docs/game-curation/replay.mjs ZeroTide`，保存初始输出。该目录是工作区原有的未跟踪材料，不随本提交分发。下列脚本能单独生成完整的原件对照，结果保存到 `output/playwright/zerotide`。用二进制方式读取 Git 对象可避免 Windows 文本重定向改变离线页。

```powershell
$out = 'output/playwright/zerotide'
$old = "$out/backup/ZeroTide.html"
node -e "const fs=require('node:fs'),cp=require('node:child_process'),p=process.argv[1],b=cp.execFileSync('git',['show','15b2e4b:games/ZeroTide.html'],{maxBuffer:32000000});fs.mkdirSync(require('node:path').dirname(p),{recursive:true});if(!fs.existsSync(p))fs.writeFileSync(p,b,{flag:'wx'});require('node:assert/strict')(fs.readFileSync(p).equals(b))" "$old"
node scripts/build-site.mjs
npm run test:zerotide
node scripts/zerotide/guidance.mjs
node scripts/zerotide/compat.mjs
node scripts/zerotide/storage-ui.mjs dist/games/ZeroTide.html
node scripts/zerotide/offline.mjs dist/games/ZeroTide.html "$old"

foreach ($mode in @('strategies','timing','holdout','cadet')) {
  node scripts/zerotide/runs.mjs $mode "$old" "original-$mode"
  if ($LASTEXITCODE -ne 0) { throw "原件对照失败 $mode" }
  node scripts/zerotide/runs.mjs $mode games/ZeroTide.html "final-$mode" "$out/original-$mode.json"
  if ($LASTEXITCODE -ne 0) { throw "模拟结果变化 $mode" }
}
node scripts/zerotide/controls.mjs
node scripts/zerotide/analyze.mjs final original
node scripts/zerotide/replay-check.mjs "$out/original-strategies.json" dist/games/ZeroTide.html
node scripts/zerotide/walkthrough.mjs games/ZeroTide.html walkthrough desktop-win mobile-win desktop-lost mobile-lost desktop-loss mobile-loss mobile-medal landscape-win small-medal
```

- `runs.mjs` 的校验摘要覆盖指令、结局、时间、耐久、统计与随机状态。跨版逐局详比由 `analyze.mjs` 执行，包括生产、实际换目标、开火与命中。三批双舰时机轨迹和四组策略共 1020 条均与原版匹配。既有 18 组 540 局汇总也一致。
- `strategies.csv` 记录 120 条策略，`timing.csv` 记录 900 条时机对照，`events.csv` 记录 175172 条按步排序的事件。0 为我方，1 为敌方，C 站 −1 表示中立。交火坐标是双方单位中心，伤害坐标是目标的命中位置。进圈分别记敌军首次进入 8.55 米 C 圈及敌海空首次进入渡轮 32 米范围，飞机飞过 C 不产生占领权。实际目标变化与 AI 发令分列。原始日志包含未公开的敌方数据，仅用于离线诊断。
- `replay-check.mjs` 用原版 120 局指令驱动实时复盘，每个模拟步调用任务栏。共 213295 步，原版指令、终局、随机状态与耐久均一致。装船、启航、抢修后和终局共 390 个完整存档与回放读入器一致。
- `v1-87dbbb4.json` 来自原始游戏的全新测试档，含第 337 步的存档、导出文件与失败录像指令。测试覆盖直接续玩、真实文件选择与下载、损坏备份拒绝、另存再读、开关指引、胜负回放、回退重播、实时与后台复盘。
- `walkthrough.mjs` 在临时页固定种子、暂停帧累积，使用原始 `simulate()` 推进。键盘、鼠标和模拟触屏执行主要操作。失站用例另通过原指令接口撤离及重新夺站。界面覆盖 1280×720、390×844、844×390、320×568。离线构建产物测试使用未注入页面。手机为浏览器模拟，未测实体设备性能。

## 单页与模型边界

原件将六份 gzip + Base64 的 GLB 写入 `window.__glbs`，随后为压缩脚本和内嵌复盘 Worker。游戏还保存单独的远景索引流。提示提交仅替换原页的 24 处局部片段，未全量格式化。对原单页和回包单页分别做了空回包，整页字节均相同。

`glbs.mjs verify [页]` 校验六份数据和结构。提取语法为 `extract 目录 ferry|all|资源名 [页]`，回包语法为 `pack 目录 输出页 [源页]`。资源名为 `hangar`、`orbit`、`theatre0` 到 `theatre3`。未修改的数据沿用原 Base64，变更时校验元数据、索引与边界，拒绝覆盖内容不同的已有文件。只将 `ferry.glb` 放到局部回包目录，不与整份 `hangar.glb` 混放。

```powershell
node scripts/zerotide/glbs.mjs verify games/ZeroTide.html
node scripts/zerotide/glbs.mjs extract "$out/ferry-source" ferry "$old"
node scripts/zerotide/glbs.mjs pack "$out/ferry-source" "$out/identity.html" "$old"
$scriptPath = (Resolve-Path -LiteralPath scripts/zerotide/ferry.py).Path
& blender-launcher.exe --background --factory-startup --disable-autoexec --python-exit-code 1 --python "$scriptPath"
node scripts/zerotide/assets-test.mjs "$old" games/ZeroTide.html "$out/model/ferry"
node scripts/zerotide/model-check.mjs "$old" original
node scripts/zerotide/model-check.mjs games/ZeroTide.html final
```

制作脚本从 `ferry-source/ferry.glb` 读取原始 59 号节点。默认写入全新的 `model/ferry`，重做时可在命令末尾追加 `-- "<原始局部 GLB 绝对路径>" "<新输出目录绝对路径>"`。重开 .blend 后生成 `done.json`，核对源、模型和 Blender 文件的 SHA-256。独立重复制作的 GLB 相同。局部 GLB 复用自定义材质与 32 字节交错布局，游戏内渲染为最终参照。

25,326 个顶点、63,318 个索引中只改了 1,180 条上层顶点记录。保留 +X 船头、原锚点、包围盒、水线与动画范围。脚本解出的四档远景索引数依次为 11064、5826、2112、846，没有新增退化三角形。其余 119 个节点、其余五份压缩资源及地形不变。同帧对比视距为 38.8125、69、115 及近景 14 的两个方向。

## 体积、断网与回退

| 版本 | 字节 | gzip 级别 9 字节 | 菜单中位耗时 | 部署至响应 G 中位耗时 |
|---|---:|---:|---:|---:|
| 原件 | 23,730,071 | 16,338,155 | 475 ms | 683 ms |
| 仅提示与复盘 | 23,742,982 | 16,343,527 | — | — |
| 最终 | 23,743,502 | 16,343,606 | 464 ms | 773 ms |
| 增量 | +13,431 | +5,451 | — | — |

Chromium 153.0.8010.12 断网 WebGL，原件与成品各 5 个新上下文交替打开 `file://`，0 次 HTTP 请求。部署耗时包括跳过序章、小地图加载、按 G 和选中装甲单位，受机器负载与缓存影响。构建后单页与源文件逐字节一致。

| 文件 | SHA-256 |
|---|---|
| 原件 | `6ab3c2ce5138b379302ece1271e21a96797f7ca2b7cfc7db3aae6286dbe4386e` |
| 仅提示与复盘 | `c6e5f21eb38966beeede5f6e3e56edee1a1b874789b0f6b5824ae2837399a4f1` |
| 最终单页 | `dfb1d57e9d4680829dbd3970f88c939bd13f1975b4809b681620d74e5f1b3721` |
| 局部 GLB | `037e8a02ae4137236e9d9ec375a33bc1257f07e4a62fa3db552eade6e8f8bf34` |

提示与美术分开提交。先保留后续手改，下列命令在本隔离工作树内任选其一，仅恢复单页的工作副本。切换文件路径时建议先从游戏导出 `.ztsave`，不同 `file://` 路径可能分开存储。

```powershell
# 仅撤回美术，保留提示
git restore --source=9a87925 --worktree -- games/ZeroTide.html
# 或完整恢复原件
git restore --source=15b2e4b --worktree -- games/ZeroTide.html
# 或重新使用含美术的最终版
git restore --source=8869dda --worktree -- games/ZeroTide.html
```

如需从仅提示版重建含美术的单页，可运行 `node scripts/zerotide/glbs.mjs pack "$out/model/ferry" "$out/repacked.html" "$out/backup/guide-only.html"`。源页可用与上述原件相同的方法从提交 `9a87925` 取出。核验输出哈希后再使用。

验收包另附 `output/playwright/zerotide/ZeroTide-Ferry.patch`，包含单页、离线工具、测试和本文档。若需移植到另一份干净的 `15b2e4b` 仓库，先指定补丁的解压路径。下列正向和反向命令分别适用于原件和本轮完整版本，在仓库根目录按需选择一个方向。检查不通过时保留已有改动。

```powershell
$patch = (Resolve-Path -LiteralPath 'output/playwright/zerotide/ZeroTide-Ferry.patch').Path
# 在原件上应用时保留空数组。在完整版本上撤销时改成 @('--reverse')
$direction = @()
git apply @direction --check "$patch"
if ($LASTEXITCODE -eq 0) { git apply @direction "$patch" }
```
