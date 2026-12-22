# 3DGames

基于 Three.js 构建的单页面 3D 游戏合集。在线访问：**https://game.jeremyxie.com/**。

## 游戏列表

| 游戏 | 类型 | 入口 |
| --- | --- | --- |
| **Midnight Port · 午夜港口** | 3D 战术射击，人质营救、档案回收、信标争夺与经典清场 | [`games/cs.html`](games/cs.html) |
| **Sky Post · 云端邮差** | 3D 街机飞行，收集邮件穿过 18 座航标 | [`games/flappy.html`](games/flappy.html) |
| **Turbo Kart 3D · 极速卡丁车** | 3D 卡丁车竞速 | [`games/kart.html`](games/kart.html) |
| **Ace Archipelago · 王牌群岛** | 3D 现代海岛空战（[场景清单与验收](docs/ace-scene-review.md)） | [`games/ace.html`](games/ace.html) |
| **Prism Vault · 棱镜密室** | 3D 光学解谜：在十间密室中用镜子、棱镜与滤色晶体引导光束 | [`games/prism.html`](games/prism.html) |
| **Iron Core Arena · 铁核竞技场** | 俯视角机甲生存：三款机甲、八波攻势与波间模块改装 | [`games/ironcore.html`](games/ironcore.html) |
| **Skyhold Bastion · 浮空要塞** | 3D 塔防：在三座浮岛上搭配五种防御塔，抵御地面与空中攻势 | [`games/skyhold.html`](games/skyhold.html) |
| **Rift of Champions · 峡谷争锋** | 单机 5v5 MOBA：用键鼠操控英雄，与四名 AI 队友分三路推塔，攻破敌方主水晶 | [`games/rift5v5.html`](games/rift5v5.html) |
| **Ringbreak · 星环突围** | 3D 飞行战役，护送方舟、穿越云顶、扫描卫星并从旗舰撤离 | [`games/ringbreak.html`](games/ringbreak.html) |
| **Zero Tide · 零号潮汐** | 单人即时战略：指挥海陆空部队，争夺中继站或摧毁敌方基地 | [`games/ZeroTide.html`](games/ZeroTide.html) |

## 零号潮汐 · 锈湾中继

[在线游玩](https://game.jeremyxie.com/games/ZeroTide)或下载 `games/ZeroTide.html`，用支持 WebGL 2 的浏览器离线打开。游戏使用中文界面，模型、字体和引擎已内嵌，构建时原样发布。

从「开始战役」进入四章故事，第一关要夺取南岸 C 站，护送归港号出海。也可在「遭遇战」选择地图、阵营和胜利规则。按 G 集结陆军、N 选择舰队、F 选择空军，右键下令。触屏可轻点下令、单指拖动地图、双指缩放。

## 午夜港口

从[中文入口](https://game.jeremyxie.com/games/cs?lang=zh)或[英文入口](https://game.jeremyxie.com/games/cs?lang=en)进入，任选起始地图。反恐精英可选鱼鹰和霜刃，恐怖分子可选余烬和沙丘。拖动可旋转角色，用预览按钮切换全身和近景。选择阵营会同步切换任务。

| 地图 | 反恐精英 · 人质营救 | 恐怖分子 · 档案回收 |
| --- | --- | --- |
| 七号码头 | 从西船坞出发，接应中央通道的领航员，沿坡道登上北海关连廊撤离。 | 从东客运厅出发，前往连廊取回档案箱并带回大厅。 |
| 琥珀市集 | 前往北城东西两市，任选接应顺序。南侧两座庭院都能撤离，可分两趟护送。 | 收集北宫长廊和南市的两只档案箱，前往东市交接。 |
| 极光车站 | 先在天桥恢复中继，再接应西站和高架候车廊的乘客，从东换乘站撤离。 | 恢复中继后，在东换乘站和高架候车廊取得两只档案箱，送到西南出发厅。 |

支持全屏的浏览器会在大厅音量按钮旁和暂停页右上角显示全屏按钮。对局时退出全屏会暂停游戏，恢复后需要重新按下移动或开火键。

浏览器未能锁定鼠标时，会自动启用自由视角。光标到达窗口边缘时，按住鼠标中键把光标移回中央，松开就能继续转身。也可以用未绑定其他动作的方向键转动视角。按 **Esc** 暂停后，可选择「重试锁定鼠标」。

展开大厅的「操作按键」或进入暂停页，点击「自定义按键」即可修改键盘操作。选中动作后按字母键（M 除外）、方向键、Shift 或空格。使用已分配的键会互换两个动作，按 Esc 可取消当前录入。点击「应用」保存。下文采用默认键位。

靠近目标按住 **E** 交互，在绿色区域停留一秒完成撤离或交接。按住 **Tab** 暂停查看路线。按 **1 / 2** 指定接应或回收顺序，市集护送时按 **3 / 4** 选择撤离庭院，按 **0** 恢复自动导航。按 **Q** 临时绕去拿货单，拿到后回到之前的路线。触屏可点地图上的编号或下方按钮。

战术地图上方为北，比例尺表示 20 米。标记上方或下方的小尖角表示目标比你高或低。高架通道在头顶时显示虚线，登上高架后显示实色。多人聚在一起时，暂停地图会把编号错开，用细线指回原位。实时雷达上的红点和高低提示都取自对手开火时的位置。

触屏轻推摇杆慢走，站立时向前推满冲刺。下蹲后摇杆和下蹲键会亮起青色，推满仍保持蹲行。滑动画面转向，也可以按住开火键拖动瞄准。在暂停页把「开火键位置」设为左侧，摇杆就会换到右边。轻点「切换」轮换武器，长按后滑到想用的武器上松手，滑到空白处松手可取消。长按目标提示交互，点「地图」可以切换路线。

连接采用浏览器标准映射的手柄后，按 **X** 展开操作表。十字键选项，**A** 确认，**B** 返回，右摇杆滚动，**Menu** 出发或暂停。界面按 Xbox 键位标注。若浏览器阻止自动播放声音，可先点击页面或按一次键盘按键。

- 左摇杆移动，向前走时按下左摇杆冲刺。右摇杆转向，按下快速切枪。**A** 跳，**B** 蹲，**X** 换弹，**Y** 交互或下达小队指令。
- **LT** 瞄准或预览投掷轨迹，**RT** 开火。**LB / RB** 轮换武器。十字键上打开补给，下切匕首，左投手雷，右投烟雾弹。
- **View** 开关地图。左右选择目标，**A** 确认，**X** 切换货单路线。结算时按 **Y** 看回放，**X** 看队伍战绩。回放中按 **Y** 切换跟随视角，右摇杆旋转，按下复位。

在暂停页可调转向灵敏度、开镜倍率和垂直视角方向。开镜倍率默认为 1，调低后方便远距离微调准星，不影响普通转身。鼠标和手柄默认按住开镜，触屏默认点按切换，三种操作方式的偏好分开保存。触屏改为按住时，可直接拖动瞄准键跟踪目标，松手收镜。

「垂直视野」可在 66° 到 100° 之间调整，点角度数值恢复默认的 84°。普通转身速度、枪械模型的大小和各枪的开镜视野保持不变。「动态效果」默认跟随系统，选择「始终减弱」会减弱画面晃动、枪口闪光和爆炸白光，保留受击方向，取消冲刺时的视野拉伸，并在打开回放时停在起点。

暂停页的准星设置会用当前地图作预览。动态十字会随移动和开火张开，固定十字保持相同间隙，圆点模式只留下中心点。准星有三档大小和四种颜色，瞄准、狙击镜和第一视角回放共用所选颜色。更换准星不会改变武器精度。

瞄准时看中央的小圆点。M4 的光学环会跟随准心，手枪和 AK 的准星尖端略低于圆点，方便观察目标。命中普通部位显示白色标记，要害命中带金色菱形，击倒时标记加长。弹匣打空后有备弹就会自动换弹，弹药数字下方的短条显示进度。

连射时弹着范围会逐渐扩大，开镜或蹲下腰射可以收紧散布。打远处目标时试试两三发一组，最后一发后停 0.22 秒就能恢复首发精度。

子弹最多穿过一层木箱，狙击枪还可穿过薄金属板。命中掩体后的对手时，准星左右各会出现一条短竖线，回放标注「穿透掩体」。穿过木箱后仍可击中后面的油桶，第二层掩体会挡住子弹。

打完最后一发且没有备弹时，自动切到还有弹药的枪。重新按下开火键才会射击。主动切枪优先，滚轮和快速切换会跳过弹药耗尽的枪。没有可用枪械时按 **B** 或点「商店」补给，也可以拾取弹药箱。

用 **5 / 6** 拿出手雷或烟雾弹，用鼠标右键或触屏「轨迹」预览飞行路径，按开火键投出。亮点会随移动和转身更新，反弹处和预计终点的标记更大。按 **G / V** 可快速投掷。投掷时会暂时收镜，正在换弹的枪会在收手后继续换弹。手雷和烟雾弹在起手 0.14 秒后离手，收回武器后才能再次开火。

附近的手雷和起火油桶会显示方向和距离，外圈越短，离爆炸越近，最后一秒会变红。相邻标记合并后显示数量，优先提示没有掩体遮挡的危险。任务交互时，标记移到准星上方，箭头仍指向危险源。

手雷停稳后或油桶起火时，灰蓝色盾牌表示掩体暂时挡住了全部冲击。离开掩体或起身后注意标记变化。只露出一部分身体会减轻伤害和推力。背对爆点可以避开闪光，仍会受到冲击。烟雾只遮挡视线。

按 **C** 蹲行可以无声接近，按 **1** 切换匕首。从背后靠近尚未警觉的敌人，留出一两步距离再出手。贴身会被察觉。战役和经典模式中，旁人看到同伴倒下也会警觉，可以先用烟雾遮住视线。

主线、蓝色货单、限时内完成各得一颗星，超时仍能通关。市集和车站的中间目标、每次过关都会自动存档。返回大厅或刷新页面后，选择相同的起始地图、阵营和难度，点击「继续行动」或按 Enter 即可从上个检查点恢复。重试保留当时的装备、现金和用时，重开本关会回到关卡起点。三关通关后本次存档清空，每张地图的最佳星级和时间继续保留。存档仅存在当前浏览器，禁用本地存储时刷新会丢失进度。

经典清场保留五关和无尽挑战，三张地图都可玩。按住 **Tab** 查看全图，按 **Q** 可追踪货单。剩下一两名对手时，橙色搜索圈每 7 秒更新，箭头会优先引导到能观察该区域的路口。若路口与目标不在同一层，抵达后会提示搜索高处或低处。小地图的红点标记最近的开火位置。

**信标争夺**是单人离线的 3 对 3 模式。你与两名电脑队友对抗另一支三人小队。按 **E**、手柄 **Y** 或点雷达下方的指令，在向你集结和自主抢点之间切换。集结时队友会跟随冲刺，在开阔处向左右分开，遇到窄桥会前后错开。地图显示三处信标与队友，顺着金色箭头可走到当前光圈。上行音表示我方占领，下行音表示对方占领，连续两声短音表示争夺，换点前三秒有倒计时音。

朝信标投掷手雷可以迫使守军暂时离开光圈。守军看见投掷物或听到附近的落地声后，会根据剩余时间就地蹲避或分散撤离。烟雾会遮住飞来的手雷，落地声仍能被听见。爆炸结束后守军会回到当前目标。

结算页的「交火回放」可以查看最后 12 秒的战况。拖动时间轴或用左右键快进快退，按住 **Shift** 微调。上下键和播放键两侧的按钮可以在命中、击倒和受击时刻之间跳转。点击 **1×** 切换半速，按 **Esc** 返回结算。回放在本机内存中重建场景及交火音效，离开本局后清空。

如果交火发生得较早，回放会额外保留一段「关键交火」。优先选择连续击倒最多的一段，击倒数相同时看有效伤害。若撤离前最后 12 秒没有命中或受击，会先播放关键交火。点选片段、按 **H** 或手柄十字键上可来回切换。两段各自记住进度，共用视角和倍速。

回放默认使用第一视角。点击「跟随视角」或按 **V** 查看自己的动作，拖动画面旋转镜头，双击或轻点两次复位。暂停后切换视角，可以在同一时刻对比瞄准方向和掩体外露出的部位。贴墙时若空间不足，镜头会暂时回到第一视角，仍可拖动换个角度。

回放按当时的位置重现枪声、脚步、换弹、投掷和爆炸声。切到跟随视角时，声源方向会随镜头变化。按 **M** 或点击喇叭切换静音，音量和静音偏好与对局共用。拖动进度条时不会播放经过的声音。

大厅的声音开关、暂停页的音量百分比按钮和 **M** 键都可切换静音。游戏记住上次非零音量。静音时，小地图边缘的脚印提示附近敌人上一次迈步的大致方向，上下箭头表示楼层差。可在暂停页的“脚步方位”中常开或关闭。切到后台会暂停行动并静音，回到页面可手动恢复行动。

信标争夺中按住 **Tab** 或点「地图」，可查看双方六人的击倒、助攻、阵亡和守点时间。赛后点「队伍战绩」可再看一次。队友击倒对手前 6 秒内累计造成至少 20 点伤害记一次助攻。一方独占时圈内每位队员都记守点时间，队伍仍只按每秒 1 分计分。

- 每 40 秒换点。独占光圈每秒得 1 分，双方都在圈内时暂停计分。先得 60 分或两分钟后领先的队伍获胜。平分时加时 15 秒，连续独占 2 秒即可获胜，否则平局。
- 倒下 3 秒后返场，保留已购装备，补充弹药和至少 25 点护甲。开火或投掷会提前结束短暂保护。每亲自守点 5 秒奖励 $150，可进补给商店使用。各地图、阵营、难度的胜场和最长守点时间独立保存在本机。

可编辑工程在 [`art/cs/MidnightPort.blend`](art/cs/MidnightPort.blend)。用 Blender 5.3 在仓库根目录运行 `blender --background --factory-startup --python-exit-code 1 --python scripts/model-cs.py` 可从 `scripts/cs_blender/` 重新生成工程和四个 GLB。场景根节点携带碰撞体、坡道与任务坐标，地图和角色共用米制坐标。编辑脚本后重新生成会覆盖现有工程，请另存手工修改。日常部署直接使用已提交的 GLB。

执行 `npm run build` 时会为四个模型各生成一个无损 gzip 包，同时保留原始 GLB。支持原生解压的浏览器优先下载压缩包。启动时只加载角色与选定地图，其余地图首次进入时下载。构建脚本还会把游戏入口与依赖合成带内容哈希的脚本，将大厅和回放样式内嵌到页面。浏览器回归直接运行构建出的页面，修改后需先重新构建。

启动页显示已下载的模型数据量。网络持续有数据时可以继续等待。压缩包损坏、内容不符或连续 15 秒没有数据时，浏览器会尝试原始文件。若启动失败，页面会提示检查连接或 WebGL 2，并提供「重新载入」按钮。

构建后可运行 `node scripts/render-cs-menu.mjs` 重建大厅缩略图。运行 `npm test` 和 `npm run test:cs:browser` 检查物理、导航、角色切换、六条任务路线、分批撤离、检查点、结算和界面。浏览器脚本使用 Playwright Chromium，也可将 `CS_CHROME` 设为本机 Chrome 可执行文件路径。

## 云端邮差

[中文游戏](https://game.jeremyxie.com/games/flappy?lang=zh) · [English](https://game.jeremyxie.com/games/flappy?lang=en) · [下载 Blender 导出的场景 GLB](https://game.jeremyxie.com/games/assets/flappy/sky-post.glb)

点击、轻触、按空格或 ↑ 振翅。穿过灯塔湾、风车果园和钟楼镇，每段六座航标。飞近信封即可收信，收四封信获得一次自动护航，最多保留一次。送达后可以带着分数继续无尽航线。用 ← → 换羽色，按 P 或 Esc 暂停，按 M 开关音效。本机保留原入口的最高分和设置。

[`sky-post.glb`](games/assets/flappy/sky-post.glb) 可独立打开，使用内嵌顶点颜色和 `Postcard` 相机。游戏复用模型中的岛屿、风车、信号塔和角色关节，由 Three.js 绘制天空、动态水面和植被。振翅、眨眼、飘带、光照变化和邮路逻辑在浏览器中运行。

日常构建直接使用已提交的 GLB。美术修改可在仓库根目录用 Blender 5.3 执行下列步骤。第一步生成可直接使用的场景，后两步用可选工具压缩并校验发布版。

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/model-flappy.py
npm install --no-save --package-lock=false --ignore-scripts @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 gltf-validator@2.0.0-dev.3.10
node scripts/pack-flappy.mjs
```

## 星环突围

从[中文入口](https://game.jeremyxie.com/games/ringbreak?lang=zh)或[英文入口](https://game.jeremyxie.com/games/ringbreak?lang=en)出发。在机库中点「机组」查看飞行员林遥和领航机器人小珀。可拖动旋转模型，用放大镜或滚轮切换特写。逐光七号的特写能看到座舱内的机组。

- 用鼠标或方向键、WASD 控制准星，按住左键或空格开火。触屏按住并拖动即可飞行和开火。按 Esc 暂停，按 H 查看手册。
- 按 E、右键或点右下角的护盾。护盾按钮变金时启动可得 300 分，充能缩短到 8 秒。穿环时让准星对准环心，保持到金色圆弧闭合并飞过，获得 1000 分。
- 领航辅助可自动锁定目标、穿环和跟踪卫星。开火和护盾仍由玩家控制。中英文界面均可关闭普通话配音并保留字幕。
- 执行 `npm run build:ringbreak:offline` 可在 `offline/ringbreak.html` 生成包含引擎、模型、贴图和语音的离线单文件。

游戏在本机保留每关的最高分与最佳星级。完成任务获得一星，结算时机体完整度至少为 40% 获得两星，护航时方舟也要达到 40%。在两星基础上完成本关挑战即可获得三星。

| 航段 | 通关目标 | 三星挑战 |
| --- | --- | --- |
| 晨湾警报 | 拦截三批侦察机，清出撤离航道 | 达成 3 连击 |
| 撤离航线 | 护送方舟入港，优先处理带感叹号的追击机 | 方舟入港时完整度至少为 85% |
| 穿越云顶 | 穿过 5 个航标升入轨道，错过可重新对准 | 完美穿环 3 次 |
| 星环寻迹 | 排除干扰，跟住 3 颗卫星各扫描 2 秒，移开后进度保留 | 至少 2 颗卫星一次扫完 |
| 贴舰突防 | 进入射程后摧毁甲板上 4 座护盾塔 | 全程不受光带伤害 |
| 暗潮之心 | 依次击破两侧连接器和核心，穿过撤离环 | 第一次就穿过撤离环 |

在仓库根目录执行 `blender --background --factory-startup --python-exit-code 1 --python scripts/model-ringbreak.py` 可用 Blender 5.3 重建模型。脚本和 `scripts/ringbreak_blender/` 中的机组、机身和场景模块会写入可编辑的 `art/ringbreak/ringbreak.blend` 及七个 Meshopt 压缩 GLB。机组单独导出到 `crew.glb`，避风港、测绘卫星、星球和塔架放在 `horizon.glb`。网页和离线包使用相同的 GLB 及 Three.js 解码器。

`scripts/paint-ringbreak.py` 用 NumPy、Pillow 和 SciPy 生成地表、独立云层、夜间灯光和材质贴图。在 Windows 上用 PowerShell 7 执行 `scripts/voice-ringbreak.ps1` 可重新生成普通话通话，需要 Microsoft Yaoyao、Microsoft Kangkang 和 Python 的 NumPy、SciPy、lameenc。日常构建直接使用已提交的资源，无需安装 Blender 或重新生成语音。

## 目录结构

**单独玩或分享赛车：** 下载原始 `games/kart.html`，用支持 WebGL 2 的现代浏览器打开即可。三辆赛车及车手、三条赛道、道具和渲染引擎都在这个文件内，不需要 Blender、模型目录、CDN 或本地服务器。

玩法、镜头和光照仍可直接编辑 HTML 中的模块脚本。若要替换某个模型，先执行 `node scripts/pack-kart-html.mjs --extract kart-models`，替换导出目录里的对应 GLB，再执行 `node scripts/pack-kart-html.mjs kart-models` 写回 HTML。正常构建和部署不需要执行这两步。

```text
.
├── .github/workflows/   # Cloudflare 自动部署工作流
├── assets/previews/     # 首页游戏实机截图（WebP）
├── art/cs/              # 午夜港口 Blender 工程
├── games/               # 3D 游戏页面与运行资源
│   ├── cs.html
│   ├── flappy.html
│   ├── kart.html
│   ├── ace.html
│   ├── prism.html
│   ├── ironcore.html
│   ├── skyhold.html
│   ├── rift5v5.html
│   ├── ringbreak.html
│   ├── ZeroTide.html
│   ├── assets/cs/        # 三张地图、角色、任务逻辑与大厅
│   ├── assets/flappy/    # 云端邮差场景、固定步长飞行模拟及渲染模块
│   └── assets/ringbreak/ # 飞行场景、贴图、通话字幕和配音
├── scripts/             # 静态站点构建脚本
├── index.html           # 游戏合集首页
├── cloudflare.config.ts # Cloudflare Workers 配置
├── wrangler.config.ts   # Wrangler 静态资源配置
└── package.json
```

首页在常见桌面、平板及手机尺寸下首屏展示十款游戏。桌面用两排海报，竖屏平板分三排，小屏幕改用横向缩略卡。点击截图或按钮都能进入游戏，也可以用 Tab 和 Enter 选择。首页文案、按钮和图片说明均支持中英文。`assets/previews/` 中的图片来自实际游戏画面，统一为 960 × 540 的 WebP。

## 自动部署到 Cloudflare

本仓库通过 GitHub Actions 部署到 **Cloudflare Workers Static Assets**，Worker 名称为 `game`，站点地址为 **https://game.jeremyxie.com/**。账户与自定义域名由 `cloudflare.config.ts` 管理。

### 首次配置

1. 在 [Cloudflare 控制台](https://dash.cloudflare.com/) 选择目标账户，复制 **Account ID**。首次使用 Workers 时，先在 **Workers & Pages** 中完成账户的 `workers.dev` 子域名设置。
2. 在 Cloudflare 账户的 **Manage account → Account API tokens** 创建部署 Token：将 **Specified Workers → game** 的权限设为 **Individual Workers Editor**，并对 **Specified Domains → jeremyxie.com** 授予 **Workers Routes → Edit** 和 **Zone → Read**。限定 Worker 和域名资源，勿使用 Global API Key。当前部署 Token 到期日为 **2027-11-17**，到期前需更新 GitHub Secret。
3. 打开 GitHub 仓库的 **Settings → Secrets and variables → Actions → New repository secret**，添加：

   | Secret | 内容 |
   | --- | --- |
   | `CLOUDFLARE_API_TOKEN` | 上一步创建的 API Token |
   | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID |

4. 将部署配置推送到 `main`，或者在 **Actions → Site validation and deployment → Run workflow** 中选择 `main` 手动运行。
5. 在成功运行的 **Deploy to Cloudflare** 步骤日志中查看站点地址。

### 部署规则

- PR 和 `main` 推送并行运行四组校验，覆盖 Ace 玩法、Ace WebGL、动作游戏（含星环突围）、首页与策略游戏。四项全部成功后，汇总检查 `Validate site` 才通过。校验使用本地构建的 Three.js 依赖包，不读取部署凭据。
- `Deploy production (main only)` 是独立的正式部署任务，仅在 `main` 的 push 或手动运行事件中、且 `Validate site` 成功后执行，检出同一次运行的准确提交重新构建并部署。PR 和其他分支会跳过此任务。
- 构建脚本将首页、游戏页面、预览图、《午夜港口》和《云端邮差》的运行资源，以及 `scripts/package-ringbreak.mjs` 列出的文件复制到 `dist/`，生成共享的 Three.js 模块、GLTFLoader、Meshopt 解码器与 Cloudflare 响应头。只部署 `dist/` 目录。
- `index.html` 为首页，各游戏的直达路径见游戏列表。不存在的路径返回 404。
- 同一分支的发布使用固定的并发组。即使工作流改名，也请保留原组名，让新旧任务继续排在同一队列，避免旧版本晚发布而覆盖新版。手动运行非 `main` 分支只校验，不更新线上站点。
- 若账户中已存在同名 Worker，部署会更新该 Worker；需要另一个站点时，先修改 `cloudflare.config.ts` 中的 `worker.name`。

### 本地校验

需要 Node.js 24（最低支持 22.18）：

```sh
npm ci
npm run build
npm test
npm run test:cs:browser
npm run test:home
npm run test:flappy
npm run test:prism
npm run test:ironcore
npm run test:skyhold
npm run test:rift5v5
npm run test:zerotide
npm run test:ringbreak
npx cf deploy --prebuilt --mode production --dry-run
```

以上命令无需 Cloudflare 凭据，也不会上传文件。浏览器检查需要先运行 `npx playwright install chromium`。首页检查默认测试本地构建产物，也可设置 `HOME_URL` 对线上站点做相同的只读验证。检查覆盖十张卡片及按钮的首屏可见性、中英文切换、真实入口、键盘操作和手机横竖屏。设置 `HOME_SCREENSHOTS` 可保存各尺寸的截图。`npm run test:zerotide` 离线验证战役和遭遇战的加载、集结陆军与暂停恢复。依赖版本由 `package-lock.json` 固定。

如需回滚，在 Cloudflare 控制台打开该 Worker 的 **Deployments**，选择上一版本回滚；同时回退 GitHub 上对应变更，避免下一次推送再次发布问题版本。
