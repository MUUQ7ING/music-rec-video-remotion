# MRV-02 音乐推荐视频工作台

MRV-02 是一个在浏览器里制作音乐推荐视频的工作台。导入歌单后,你可以为曲目绑定音视频素材,给同一首歌剪出多个片段,编排双语歌词和推荐文案,预览转场与特效,最后在本机用 Remotion 渲染 MP4。默认输出 1080p、60 fps。

## 在线预览

**[打开 MRV-02 在线工作台](https://muuq7ing.github.io/mrv-02/)**

在线版可以试用 Track Edit、Sequence Edit、剪辑、文案、特效和快捷键设置。支持 WebGL 的桌面浏览器还可以切换到 3D 工作台。

在线版用封面代替原曲音视频,编辑内容保存在当前浏览器。下载素材、Remotion Studio 和 MP4 导出需要运行本地版。

## 技术栈

后端使用 FastAPI,工作台使用 React、TypeScript 和 Vite,渲染使用 Remotion。界面设计参考 Teenage Engineering,组件包由 Andeus Design 的固定版本构建,源码见 [Andeus Design](https://github.com/ardey26/andeus-design/tree/94c08bb776db5412799ed3f75ac039bc6c5e8121)。

## 项目结构

```text
music-rec-video/
├── .github/workflows/ci.yml        ← CI 校验:类型同步、后端测试、Web 构建与 Remotion 检查
├── server.py                       ← FastAPI 应用入口:中间件、静态挂载、路由注册、启动
├── api/                            ← HTTP 路由层,按领域拆分,只做参数校验和调用
│   ├── access.py                   ←    局域网令牌鉴权与 CORS 来源/方法白名单
│   ├── static.py                   ←    no-store 静态文件服务,找不到时回退到 dist
│   └── routers/
│       ├── system.py               ←    /api/status、日志清理
│       ├── playlist.py             ←    歌单读写、网易云歌单导入
│       ├── projects.py             ←    影片项目增删改查、批量导入
│       ├── media.py                ←    媒体流、波形、本地上传、画面亮度分析、节拍地图读写与分析
│       ├── lyrics.py               ←    歌词读取与重新抓取
│       ├── sources.py              ←    候选检索、B 站登录、YouTube Cookie、音源配置
│       ├── download.py             ←    下载与预处理任务入队
│       └── render.py               ←    音乐转场预渲染、Remotion Studio 与成片渲染
├── backend/                        ← Python 核心业务模块
│   ├── settings.py                 ←    运行配置(路径、端口),测试时可整体替换
│   ├── tasks.py                    ←    任务状态机:日志环形缓冲、下载队列、独占任务
│   ├── playlist_service.py         ←    歌单读写、项目快照、未引用素材清理
│   ├── pipeline.py                 ←    下载、预处理、歌词、视觉分析的后台 worker
│   ├── remotion_runner.py          ←    npx 子进程编排、进度解析、取消与软链接
│   ├── errors.py                   ←    统一的 {detail, message} 错误响应
│   ├── http_client.py              ←    共享线程局部 HTTP 连接池、重试与默认请求头
│   ├── schema.py                   ←    Pydantic 歌单模型,原子写入并剔除运行时字段
│   ├── netease.py                  ←    网易云歌单解析、1:1 官方封面、YRC / LRC 双语歌词抓取
│   ├── netease_audio.py            ←    网易云音源解析与音频下载(FLAC 自动转码为 Remotion 兼容的 M4A)
│   ├── bilibili.py                 ←    B 站开放接口搜索(免登录 Wbi 签名,支持二维码登录)
│   ├── download.py                 ←    1080p MV 下载引擎(yt-dlp + Node.js 运行时 + FFmpeg)
│   ├── preprocess.py               ←    1:1 封面裁剪,EBU R128 响度归一化(-14 LUFS)
│   ├── audio_transitions.py         ←    交接混音 DSP 与 WAV 缓存清单
│   ├── lyrics.py                   ←    YRC 毫秒级逐词与 LRC 双语歌词解析,SRT 导出
│   ├── overlay_assets.py           ←    片段叠加素材（图片/GIF/视频）内容哈希存储与校验
│   ├── analyze_visuals.py          ←    画面分区亮度分析与封面主色板(palette)回填
│   ├── beatmap.py                  ←    纯 NumPy 节拍地图(BPM/强拍/乐句/Drop/Break/高潮段/Camelot 调性)
│   └── stems.py                    ←    按需 150 Hz 低/高频分轨(用于 DJ 式低频交换)
├── web/                            ← React + TypeScript 工作台(Teenage Engineering 工业风)
│   ├── src/                        ←    组件、状态管理、样式与快捷键
│   │   ├── components/RhythmStrip.tsx  ← Monitor 顶栏 BPM/调性读数与 Entry & Cue 中的 BPM 校准/高潮建议
│   │   ├── components/fx/              ← 画面栏修饰器目录(fxCatalog)与 3 组矩阵/显式范围机架(FxRack)
│   │   ├── views/CueView.tsx           ← 画面转场、音乐转场、对拍与试听定位
│   │   ├── components/HudCompanion.tsx ← MRV-03 卡片副机:合辑全局 / 单曲卡片布局、材质、字体与动效
│   │   ├── components/FxCompanion.tsx  ← MRV-02 FX 副机:三段式可拖拽宽度参数机架、预设导入/导出
│   │   ├── components/ui/EdgeCompanionDock.tsx ← 屏幕左/右边缘自动弹出与图钉固定宿主（HUD / FX 副机）
│   │   ├── components/BackdropSettings.tsx ← 背景氛围配色（曲目封面跟随 / 双色自定义）、光学滑块与预设面板
│   │   ├── components/CommandPalette.tsx ← 全局指令面板（⌘/Ctrl + K）
│   │   ├── components/OverlayControls.tsx ← 片段叠加多轨关键帧时间轴 + Entry & Cue 切入衔接整合卡
│   │   └── components/workstation3d/ ← Three.js 3D 硬件工作台:参数化机身、棚拍 PBR、侧面 I/O、3D 控件
│   ├── vendor/                     ←    由 Andeus 上游源码构建的组件包
│   └── dist/                       ←    前端构建产物,由 FastAPI 提供
├── remotion/                       ← Remotion 视频工程(React + TypeScript)
│   ├── remotion.config.ts          ←    ANGLE WebGL2 渲染配置
│   ├── render.mjs                  ←    MP4 导出入口与源码哈希 Bundle 缓存
│   └── src/
│       ├── Root.tsx                ←    Composition 入口,动态计算总帧数
│       ├── types.ts                ←    复用生成的歌单类型,并定义渲染层自有类型
│       ├── types/generated.ts      ←    由 backend/schema.py 生成,请勿手改
│       ├── utils/
│       │   ├── audioAnalysisContext.tsx ← 段级共享窗口化音频解码与 FFT 缓存
│       │   ├── time.ts             ←    时间解析、开场白时长估算、分段文案切分
│       │   ├── motion.ts           ←    确定性弹簧/缓动/错峰/脉冲运动库
│       │   ├── beatPulse.ts        ←    基于节拍地图的脉冲包络与 Drop 震屏
│       │   ├── beatAlign.ts        ←    交接揭开帧(REVEAL)与按拍量化/强拍吸附
│       │   ├── segments.ts         ←    单曲多段展开、按拍量化转场与等功率音频淡入淡出
│       │   ├── audioSources.ts     ←    可解码音频来源判定
│       │   ├── visualParams.ts     ←    39 项视觉动效参数范围与默认值解析
│       │   ├── hudStyle.ts         ←    HUD 卡片样式解析（布局形态、材质、字体、动效）
│       │   └── customTransitions.tsx ← 纯 CSS GPU 合成转场(含甩镜/帷幕/模糊/变焦/闪白/黑场/color_flood/cover_match/title_mask)
│       └── components/
│           ├── PlaylistVideo.tsx   ← TransitionSeries 主时间线、切入黑屏、漏光叠加、吸气/全舞台冲击与音效层编排
│           ├── AudioTransitionLayer.tsx ← 交接混音排程、预渲染缓存与浏览器预加载
│           ├── TransitionSfxLayer.tsx ← 转场音效层(whoosh / riser + impact,按揭开帧对齐)
│           ├── LightLeakOverlay.tsx ← 基于 @remotion/effects 的透明滤色(screen)漏光层
│           ├── LyricGlowTransition.tsx ← 歌词流光入场转场
│           ├── SegmentOverlays.tsx ← 片段媒体叠加（图片/GIF/视频）、入场预警与苏醒入场动效
│           ├── IntroCard.tsx       ← 开场白/结尾/模糊分页文案（支持自动字数加权与 Manual 手动打点）
│           ├── SongSegment.tsx     ← 悬浮毛玻璃底栏、封面、跑马灯、多段文案、双语歌词与音频淡入淡出
│           ├── AudioCoverStage.tsx ← 封面与音频舞台:背景源/亮度、节拍驱动呼吸(无节拍图回退能量)、3D 悬浮、黑胶唱盘/封套
│           ├── AudioSpectrum.tsx   ← 实时对数分频音频频谱
│           ├── BackgroundParticles.tsx ← 景深散景与微粒漂浮层
│           ├── SpectrumTerrain.tsx ← 透视网格频谱地形
│           ├── StageWaveforms.tsx  ← 波形光环（流光/脉冲/双线）、HUD 频谱、环形频谱、LED 矩阵、霓虹丝带
│           ├── FlowLyricsStage.tsx ← 流光(Flow)逐词动力学歌词舞台,支持 YRC 精确时间戳
│           └── VisualEffects.tsx   ← 舞台与 14 项可叠加修饰器合成编排
├── scripts/
│   ├── export_types.py             ← 从 backend/schema.py 生成前后端共享的 TypeScript 类型
│   ├── generate_sfx.py             ← 确定性合成转场音效(whoosh/riser/impact)到 remotion/public/sfx/
│   └── qa_junctions.py             ← 自动审片脚本:生成交接揭开帧 QA 条带与静止区间检测
├── tests/                          ← 后端接口、Schema、类型同步、Remotion 类型检查、Playwright E2E
├── playlist.json                   ← 当前歌单配置
├── requirements.txt                ← Python 依赖清单
└── output/                         ← Remotion 导出的成片目录
```

## 环境准备

需要 **Python 3.10+、Node.js 22.12+ 和 FFmpeg**。在仓库根目录依次执行:

```bash
# 1. 安装 Python 依赖
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# 2. 安装 Remotion 依赖
npm --prefix remotion ci

# 3. 安装并构建 Web 工作台
npm --prefix web ci
npm --prefix web run build
```

## 使用流程

### 1. 启动工作台

```bash
.venv/bin/python server.py
```

用浏览器打开 **[http://127.0.0.1:8022](http://127.0.0.1:8022)**。

- **顶部灵动岛控制坞**：集中收纳项目切换、批量工具与任务日志抽屉、`HUD / FX` 副机固定开关、`2D / 3D` 视角切换、`⌘/Ctrl + K` 指令面板、亮/暗主题切换、背景氛围与光学预设（调色盘图标）以及快捷键设置。触发保存或系统通知时，灵动岛会弹性形变为提示条，3 秒后自动恢复。
- **3D 工作台**：点击灵动岛的 `3D` 键即可在 2D 与 3D 硬件工作台之间切换。3D 工作台支持 360° 旋转，可查看 EP-133 / OP-XY 风格的机身、侧面 I/O 和背板细节，倾斜视角下也能直接操作按键、旋钮和推子。
- **侧边副机（HUD / FX）**：左侧 **MRV-03 HUD** 与右侧 **FX 副机**默认隐藏在屏幕两侧边缘，鼠标贴边自动滑出、离开自动收回；点击副机右上角图钉按钮或顶部灵动岛 `HUD / FX` 键可固定常驻不收回。
- **背景氛围与预设**：点击灵动岛的调色盘图标打开 `BACKDROP STUDIO`，可在「曲目封面自动染色」与「自定义双色氛围」间切换，内置 12 套推荐背景预设，并支持调节模糊度、亮度、光晕浓度、饱和度、点阵强度及保存自定义预设。

**局域网访问**

先把示例 IP 换成本机的局域网 IPv4,再启动:

```bash
MRV_LAN_HOST=192.168.1.20 .venv/bin/python server.py
```

在手机或另一台电脑上打开终端里显示的完整链接。链接中的令牌会换成浏览器会话,服务器重启后需要使用新链接。

**跨源调用**

如果要从独立的 Web 前端跨源调用后端,启动前用 `MRV_ALLOWED_ORIGINS` 填写以逗号分隔的完整来源(协议、域名和端口)。内置工作台走同源访问,不需要额外配置。

### 2. 在 Track Edit 管理单曲素材与剪辑

- **选曲**:在左侧 **Track Rack** 选曲。可以用 ↑ / ↓ 切换,也可以拖拽排序。
- **绑定曲目与素材（素材）**:在 **素材** 栏搜索并绑定网易云或 QQ 音乐的曲目（也可粘贴链接），查看或编辑曲目资料，下载音频和歌词；在「候选视频」搜索 B 站 / YouTube，或上传本地视频、合成封面视频。
- **剪辑与节奏（Monitor）**：Monitor 顶栏右侧显示片段胶囊（支持增删与多片段横向滚动）、`FX` 预览切换与全屏键；OLED 屏顶栏实时显示时间码、媒体体积/响度以及 `BPM · 调性` 遥测读数。下方紧贴波形进度条（含高潮标记与节拍/强拍网格，缩放后右上角悬浮复位胶囊）与单行播控（播放 / 循环 / 聚焦放大 / 强拍吸附 `🧲`，按住 `Alt` 临时反转；`IN` / `OUT` 时间框支持滚轮或方向键 ±0.1s、按住 `Shift` ±1s 精调）。
- **歌词与文案（歌词）**：在 **歌词** 栏头部抓取或导入歌词，在固定 4 行的等高队列里对齐双语歌词、调整偏移或同步 MV（默认开启双语歌词，文字阴影等外观在左侧 **HUD 副机** 中调整）；下方编排推荐文案（自动字数分配或手动打点）。
- **画面与特效（画面）**：在 **画面** 栏显式切换作用范围（`整曲 / 片段 N`），选择视觉舞台，在一屏 3 组 14 键矩阵里开关可叠加修饰器（不可用项会禁用并标注原因，已开启项点 `⚙` 可唤起右侧 **FX 副机** 微调参数），也可配合左侧 **HUD 副机** 调整卡片样式。
- **衔接与转场（Entry & Cue）**：上半区 `RHYTHM & HOOK` 校准 BPM（`÷2 / ×2 / +0.5 / ↻`）与选取高潮建议片段；下半区设置画面转场、音频混音、黑场、入场预警和音频淡入淡出。单曲与整片共用这套衔接控件，操作见下节。
- **片段叠加（叠加）**:在 **叠加** 栏为任意片段叠加背景模糊（支持自动/手动打点分页文案）、图片（带平滑淡入淡出）、GIF 与静音视频，通过多轨关键帧时间轴拖动入出点或一键对齐播放头。
- **保存**:所有编辑统一由顶栏 **保存** 键（带未保存指示灯）或 `⌘/Ctrl + S` 保存。

### 3. 在 Sequence Edit 检查整片

- **修剪交接点**：在波形交界拖动上一首的出点或下一首的入点。想让上一首多播一点，就把出点往右拖。聚焦手柄后，方向键微调一帧，按住 Shift 则移动半秒。修剪后可撤销，并通过 **SAVE** 保存。
- **设置转场**：在 **Entry & Cue** 用 **TRANSITION** 选择画面效果，用 **AUDIO MIX** 选择音乐混音。两者各自使用旋钮和 LED 显示，默认跟随全局，也可逐曲覆盖。到 **INTRO → 全局转场与输出** 可以分别设置画面和音乐的默认效果、时长与单位（秒或拍）。
- **对拍和复听**：波形下方为单行融合传输栏（左：播放/循环；中：`IN` / `OUT` 对拍键与前后曲目 BPM 简链，存在节拍或调性落差时显示紧凑预警图标；右：上一段/下一段/放大聚焦），也可在 **Entry & Cue** 用 **SYNC IN / SYNC OUT** 或 Monitor 顶栏的「全部交接对拍」批量对齐。按 **CUE** 定位到入场前，再按播放试听，也可把播放头拖回重听。**AUDIO MIX** 旁的魔棒用于预渲染当前项目的交接混音。
- 刷新当前浏览器标签页时，会恢复这个项目上次打开的编辑模式和对应的 Inspector 栏目。
- 两种编辑模式都支持视频全屏。工作台内的 Monitor 会在视频留白处显示点阵。

### 4. 视觉动效与逐词歌词

**逐词歌词**:自动抓取并解析网易云 `yrc` 的毫秒级逐词时间戳。没有 `yrc` 的曲目会回退为均匀切分。

**视觉舞台（3 种）**:

- `mv`:原视频画面
- `cover`:居中专辑封面舞台
- `lyric_stage`:3D 侧立封面 + 整词渐亮弹簧滚动双语歌词

**可叠加修饰器（14 种，可在 FX 副机细调 39 项参数）**:

- 画面与质感:`beat_pulse`（鼓点脉冲）、`float_3d`（3D 悬浮）、`glitch`（赛博故障，含数字脉冲 / VHS 撕裂 / 滚动磁带）、`retro_crt`（复古胶片）、`vinyl_sleeve`（封面叠黑胶）
- 音频可视化:`spectrum_terrain`（频谱地形）、`waveform_aura`（波形）、`cyber_hud`（频谱）、`radial_spectrum`（环形频谱，自动切换圆形旋转黑胶）、`led_vu_matrix`（工业电平矩阵）、`neon_ribbons`（霓虹音浪丝带）
- 氛围与排版:`background_particles`（背景粒子）、`grid_background`（矢量网格背景）、`flow_lyrics`（流光逐词歌词）

### 5. 预览与导出

- 点击顶栏的 **STUDIO**,在工作台内打开 Remotion Studio(`http://127.0.0.1:3022`)。
- 点击 **MP4**,在本机渲染 1080p、60 fps 的 MP4,输出到 `output/` 目录。顶栏控制台会实时输出进度日志,你可以随时中断。需要调优导出并发或编码参数时,可在启动前设置 `REMOTION_CONCURRENCY`、`REMOTION_JPEG_QUALITY`、`REMOTION_X264_PRESET`。

## 常用快捷键

点击顶部灵动岛的键盘图标或按 `?` 打开快捷键设置，可以修改按键或恢复默认。按键设置保存在当前浏览器。

| 默认按键                             | 操作                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `⌘/Ctrl + K`                         | 打开全局指令面板                                                            |
| `M`                                  | 在 Track Edit 和 Sequence Edit 之间切换                                     |
| `1`–`5`                              | 切换右栏（Track Edit：素材/歌词/画面/衔接/叠加；Sequence Edit `1`–`3`：片段/舞台/衔接） |
| `⌘/Ctrl + S`                         | 保存当前修改                                                                |
| `⌘/Ctrl + Z` / `⌘/Ctrl + Shift + Z`  | 撤销 / 重做（最多 50 步，连续输入自动合并）                                 |
| `↑` / `↓`                            | 上一首 / 下一首                                                             |
| `Space`（Track Edit 也可用 `Enter`） | 播放 / 暂停                                                                 |
| `←` / `→`                            | 后退 / 前进 0.5 秒，按住 `Shift` 为 2 秒                                    |
| `[` / `]`                            | 上一片段 / 下一片段                                                         |
| `I` / `O`                            | 设置入点 / 出点（Track Edit）                                               |
| `X` / `A`                            | 切换原画面与 FX / 新增片段（Track Edit）                                    |
| `Z`                                  | 切换 Clip Zoom（Sequence Edit）                                             |
| `F`                                  | 切换视频全屏                                                                |

## 测试与开发

```bash
# 修改 backend/schema.py 后,同步生成前端类型(web 与 remotion 各一份)
.venv/bin/python scripts/export_types.py

# 检查生成的类型是否落后于 schema(适合在 CI 或提交前运行)
.venv/bin/python scripts/export_types.py --check

# 运行快速测试:后端 API、Schema、Remotion TS 检查、Playwright E2E
.venv/bin/pytest -v -m "not slow"

# 运行前端 E2E,并把 UI 截图输出到指定目录
MRV_SCREENSHOT_DIR=/tmp/mrv_shots .venv/bin/pytest -v tests/test_frontend_e2e.py

# 运行完整测试套件
.venv/bin/pytest -v
```

### Sequence 音乐交接

音乐混音以后一首片段的起始帧为基准。画面揭开帧供画面效果、对拍和转场音效使用，音乐混音用独立的时长和包络。预渲染 WAV 和版本清单位于 `processed/audio_transitions/`，由 `backend/audio_transitions.py` 生成，`AudioTransitionLayer.tsx` 根据切点匹配并安排播放。

浏览器可以提前下载 WAV，到混音起始帧才挂载音频，并在一次播放期间固定音源。Sequence 播放器在回拖时保持 Web Audio 时钟运行，避免恢复播放时媒体走在播放头前面。修改这一链路后，验证首播、播过交接后回拖、以及直接跳进混音中段后再播。对应浏览器测试为 `test_cached_audio_transition_keeps_time_on_first_play_and_replay`。画面揭开帧可用 `scripts/qa_junctions.py --dry-run` 核对。
