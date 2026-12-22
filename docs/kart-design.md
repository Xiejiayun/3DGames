# 极速卡丁车 · 美术制作与验证

[中文版](https://game.jeremyxie.com/games/kart?lang=zh) · [English](https://game.jeremyxie.com/games/kart?lang=en)

![维修车库中的 Sprint 27](art/kart/paddock.webp)

## 车队和维修车库

在车库拖动鼠标或手指，可以转动当前车辆。方向键左右切换车辆，问号按钮打开驾驶说明。浏览器在本机记住车辆、赛道和组别，原来的分赛道纪录继续有效。

| 车手 | 车辆 | 美术重点 |
| --- | --- | --- |
| 林飒 | Sprint 27 | 镁合金色轮圈、橙白车鼻、风冷单缸和单出排气 |
| 陆汐 | Aero X · 08 | 电蓝双涡扇、独立叶轮、冷光灯带和上置尾翼 |
| 卫尘 | Titan V8 · 64 | 黄色管架、八根铜色排气歧管、机械增压与横置格栅 |

比赛和车库使用同一组 GLB 和同一个 WebGL 上下文。模型使用米制，游戏空间 Y 向上、Z 指向车头。Blender 脚本把坐标转换为 X、−Z、Y。材质相同的网格按关节合并。轮胎、轮毂和刹车盘共轴，转向支架与滚动分开。手套固定在方向盘，前臂连接肘关节和握把。车身和车手分别侧倾，转向量驱动头盔，发动机与涡扇可单独运动。

Blender 使用 BVH 射线计算近场遮蔽，并写入顶点颜色。车号、胎壁字样、肩章、头盔标识和车身图案共享一张图集。车库的预过滤环境光与三个选车缩略图存储在 `pit.glb` 的 `PitLane` 节点中。HQ 模式在支持浮点颜色缓冲的设备上生成实时地面反射。LQ 保留预计算光照和接地阴影。开启系统的减少动态效果选项会停止展示车的自动转动。

## 重新制作

正常游玩、离线分享和站点构建只需要仓库里的 HTML。美术编辑需 Blender 5.3、Python 3.13 和 Pillow 12，字体优先使用系统的 Arial Black 和 Agency FB，缺少时可用 DejaVu Sans Bold。字体文件不随游戏分发。重建字样会随本机字体变化。

在仓库根目录运行以下命令。`--extract` 目标目录应当尚未创建。下面的流程先保留当前赛道和道具，再覆盖四个车库相关模型。每次替换车身或车库模型后都要重新执行灯光和缩略图烘焙。

```sh
npm ci
npx playwright install chromium
npm install --prefix output/playwright/kart-dev --no-save --package-lock=false --ignore-scripts @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 gltf-validator@2.0.0-dev.3.10
node scripts/pack-kart-html.mjs --extract output/playwright/kart-dev/packed
python scripts/kart/livery.py
python scripts/kart/pit_graphics.py
blender --background --factory-startup --python-exit-code 1 --python scripts/kart/fleet.py -- all 16
blender --background --factory-startup --python-exit-code 1 --python scripts/kart/garage.py
node scripts/kart/optimize.mjs sprint-27 frost volt pit
node scripts/kart/bake-studio.mjs
node scripts/pack-kart-html.mjs output/playwright/kart-dev/packed
npm run build
npm run test:kart
npm run test:home
npx cf deploy --prebuilt --mode production --dry-run
```

默认使用 Playwright Chromium，通过 `KART_BROWSER` 可以指定 Chrome 可执行文件。设置 `KART_SCREENSHOTS` 可选择截图输出目录。浏览器测试只在回归用的临时响应中插入检查接口，禁止外部网络请求。测试包括车库选车及存档、三车网格和材质、轮胎接地与握姿、赛道净空、跳台、道具、视角、触控布局和多次切换的资源回收。测试截图适合检查绘制结果，帧率需在目标设备上另测。
