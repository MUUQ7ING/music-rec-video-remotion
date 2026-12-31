# MRV-02 音乐推荐视频工作台

MRV-02 是一个在浏览器里制作音乐推荐视频的本地工作台。导入歌单后，可为曲目绑定音视频素材、切分多片段、编排双语歌词与推荐文案、预览转场与音频反应特效，并由 Remotion 导出 1080p 60 fps MP4。

## 在线预览

**[打开 MRV-02 在线工作台](https://muuq7ing.github.io/mrv-02/)**

在线版可试用 Track Edit、Sequence Edit、剪辑、文案、特效、快捷键与 3D 工作台（使用封面代替原曲音视频，编辑保存在当前浏览器）；素材下载、Remotion Studio 与 MP4 导出需运行本地版。

## 技术栈

后端使用 FastAPI，工作台使用 React + TypeScript + Vite（Teenage Engineering 工业风格，组件包基于固定版本的 [Andeus Design](https://github.com/ardey26/andeus-design/tree/94c08bb776db5412799ed3f75ac039bc6c5e8121)），视频渲染使用 Remotion。

## 项目结构

```text
music-rec-video/
├── server.py                      ← FastAPI 入口（组装路由、静态资源与启动）
├── api/                           ← HTTP 路由层（按领域拆分）与局域网鉴权 / CORS
├── backend/                       ← 下载、预处理、歌词解析、节拍分析、交接混音与任务调度
├── web/                           ← React + Vite 工作台源码与 dist 构建产物
├── remotion/                      ← Remotion 视频工程、静态模板预编译(prebundle.mjs)与导出入口
├── desktop/                       ← 全离线独立版 Electron 桌面客户端（内置满血 Chromium + 便携 Python 3.12 + 静态 FFmpeg）
├── scripts/                       ← 类型生成(export_types.py)、音效合成与 QA 审片脚本
├── tests/                         ← 后端 API、架构规则、类型同步与 Playwright E2E 测试
├── docs/UI_WORKSTATION_SPEC.md    ← 工作台 UI 视觉、交互与中文提示规范
├── requirements.txt               ← 基础 Python 依赖（纯 NumPy 节拍分析兜底）
├── requirements-beats.txt         ← 可选神经节拍分析与 DTW 对齐环境（.venv-beats）
├── playlist.json                  ← 当前歌单配置
└── output/                        ← Remotion 导出的 MP4 成片目录
```

## 环境准备

需要 **Python 3.10+、Node.js 22.12+ 和 FFmpeg**。在仓库根目录依次执行：

```bash
# 1. 安装 Python 依赖
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# 2. 安装 Remotion 与 Web 工作台依赖并构建前端
npm --prefix remotion ci
npm --prefix web ci
npm --prefix web run build
```

> 可选：如需神经网络节拍分析（`beat_this`）与 MV 歌词 DTW 自动对齐（`synctoolbox`），可按 [requirements-beats.txt](requirements-beats.txt) 创建 `.venv-beats`；未安装时自动回退到内置纯 NumPy 分析。

## 使用流程

### 1. 启动工作台

```bash
.venv/bin/python server.py
```

浏览器打开 **[http://127.0.0.1:8022](http://127.0.0.1:8022)**。

- **全局控制台**：顶部灵动岛收纳项目切换、批量抽屉、`HUD / FX` 副机固定、`2D / 3D` 硬件工作台切换、`⌘/Ctrl + K` 指令面板、主题、背景氛围预设（`BACKDROP STUDIO`）与快捷键设置；左右两侧边缘分别停靠 **MRV-03 HUD** 与 **FX 副机**（贴边滑出，可图钉固定）。
- **局域网与跨源**：使用 `MRV_LAN_HOST=<本机局域网IPv4> .venv/bin/python server.py` 生成带会话令牌的局域网访问链接；独立前端跨源调用时通过 `MRV_ALLOWED_ORIGINS` 配置逗号分隔的允许来源。
- **工作区与配置目录分离**：默认在仓库根目录读写数据；也可通过 `MRV_DATA_DIR`（工程与媒体工作区）、`MRV_CONFIG_DIR`（跨工程 Cookie 与音源配置）、`MRV_CACHE_DIR`（Remotion 渲染缓存与桥接目录）及 `MRV_APP_DIR`（只读应用包路径）将程序与用户数据完全分离。

**桌面客户端（全离线开箱即用版 · 满血 Chromium + 内置 Python 3.12 & FFmpeg）**

```bash
npm --prefix desktop install
npm --prefix desktop run dev

# 预编译 Remotion 静态模板、打包便携 Python 3.12 + 静态 FFmpeg/FFprobe 并生成 macOS 安装镜像 (.app / .dmg，输出至 desktop/release/)
npm --prefix desktop run build:mac

# 生成 Windows x64 免安装文件夹与 .zip（macOS / Windows 上都能打，需先安装 uv 和 remotion/ 依赖，输出至 desktop/release/）
npm --prefix desktop run build:win-portable
```

Windows 免安装版另外内置 Node、Remotion 渲染组件与无头浏览器，首次导出也不用联网；工程、账号与缓存都放在程序旁边的 `data/` 里，整个文件夹可以直接拷走。

桌面安装包内置了满血 Chromium 音视频与 WebGL2 引擎（保证 60fps 切歌混音与网页版零差异）、可重定位便携版 Python 3.12（含 `yt-dlp` / `FastAPI` / `NumPy` 等全部运行依赖）及静态编译 `ffmpeg` / `ffprobe`，**普通用户无需安装 Python、Homebrew 或 FFmpeg，双击即可离线秒开工作台**；同时剥离了 265 MB 的 `remotion/node_modules` 与 2 GB 的 PyTorch（首次导出 MP4 按需拉取离线渲染组件），支持从菜单栏热切换工作区、一键热更新 `yt-dlp` 与按需安装 `.venv-beats` 高精度节拍/对齐引擎。

### 2. Track Edit（单曲素材与剪辑）

- **选曲与素材**：在左侧 **Track Rack** 选曲或拖拽排序（曲目卡展示 `BPM · 调性` 边框徽章并相对当前选曲着色高亮节奏/调性和谐度，`INTRO` 可切换全片序号正序/倒序）；在 **素材** 栏绑定网易云 / QQ 音乐曲目、检索 B 站 / YouTube 候选并在中间 **Monitor** 直接原生 `<iframe>` 预览确认；在顶栏灵动岛 **BATCH & CONNECTIONS** 抽屉中可按 `01 寻找素材 → 02 下载素材 → 03 响度预处理 → 04 歌词与分析 → 05 智能排歌` 分步推进，或一键执行 **AI 一键智能备料**（增量跳过已就绪曲目，支持复用本机 **Codex / Gemini / Claude 订阅 CLI** 或 OpenAI / Gemini / Ollama 兼容 API）。
- **剪辑与节奏（Monitor）**：顶栏切换片段与 `FX` 预览/全屏；OLED 屏实时显示时间码、媒体响度与 `BPM · 调性`；下方 `60px` NLE 时间轴（`16px` 顶部时间标尺 + `44px` 波形轨 + `18px` 轨道头）支持视频与纯音频音源波形渲染、高潮标记、节拍网格、米白色精密 `IN / OUT` 括号手柄（拖动期间实时局部预览、松手一次性提交）及播控（播放 / 循环 / 缩放 / 强拍吸附 `🧲`，`IN / OUT` 支持滚轮或方向键精调）。
- **歌词、文案与叠加**：在 **歌词** 栏抓取/导入并对齐双语歌词、编辑推荐文案；在 **叠加** 栏通过多轨关键帧时间轴叠加背景模糊分页文案、图片、GIF 与静音视频。
- **画面、特效与衔接**：在 **画面** 栏按 `整曲 / 片段` 选择视觉舞台并开关修饰器（点 `⚙` 在 **FX 副机** 细调参数）；在 **Entry & Cue** 校准 BPM 与高潮片段，并配置画面转场、音乐混音、黑场、入场预警与淡入淡出。所有修改由顶栏 **SAVE** 或 `⌘/Ctrl + S` 保存。

### 3. Sequence Edit（整片编排与交接）

- **NLE 时间轴与 `1T / 2T` 双轨**：与单曲剪辑共享同一套 `60px` NLE 时间轴外框（`16px` 顶部时间标尺 + `44px` 轨道主体 + `18px` 独立轨道头），切换零跳动。`1T` 模式显示 `44px` 单轨波形与交界修剪手柄（聚焦手柄后方向键微调 1 帧，`Shift` + 方向键移动 0.5 秒）；`2T` 模式切换为 `22px + 22px` 无波形 A/B 双轨，点击标尺拖动播放头，点击片段仅选曲，左右拖拽片段调整叠轨重叠（`audio_overlap`，拖动锁定时间比例并自动磁吸 `0s` / 播放头 / 上一曲强拍，按住 `Option / Alt` 临时关闭，聚焦按 `← / →` 微调 `0.1s`，双击清零）。
- **片段边缘修剪、淡入淡出与重叠试听**：`2T` 模式下每个片段内置左右边缘 `IN / OUT` 修剪柄与顶部淡入淡出角点（水平拖拽调整 `audio_fade_in` / `audio_fade_out`，双击恢复默认自动交叉淡化）；点击重叠区时长标签（如 `1.2s`）自动跳到重叠前 `1.5s` 试听。
- **转场与对拍**：在 **Entry & Cue** 独立设置 **TRANSITION**（画面）、**AUDIO MIX**（音乐）与 **OVERLAP**（叠轨重叠），可在 `INTRO` 设置全局默认值；使用 `IN / OUT`、`SYNC IN / SYNC OUT` 或 `SYNC ALL` 对齐强拍，点击 `CUE` 试听交接，点击魔棒预渲染非叠轨交接混音 WAV。所有修改支持撤销与 **SAVE**。

### 4. 视觉舞台与修饰器

- **逐词歌词**：自动抓取并解析网易云 `yrc` 毫秒级逐词时间戳，缺失时回退为均匀切分。
- **视觉舞台（4 种）**：`mv`（原视频）、`fluid`（流体背景）、`cover`（居中专辑封面）、`lyric_stage`（3D 侧立封面 + 弹簧滚动双语歌词）。
- **流体背景**：Apple Music 风格。几张放大的封面叠在一起缓慢漂移、弯折，像大光圈近拍一样只有一道折痕对上焦，压暗后当背景。鼓点轻推景深和缩放：拍点前收焦并微微放大，过拍后慢慢化开；响的段落漂得更快。流体自带律动，所以纯 `fluid` 舞台上不再叠加鼓点脉冲。没有 MV 的曲目默认落到 **`cover`（保留前景专辑封面）**，同时 `cover` 与 `lyric_stage` 的背景来源「自动」默认在底层使用流体背景；可在 **FX 副机** 的 `BACKGROUND SOURCE` 切回静态模糊封面，或切到纯 `fluid` 舞台隐藏前景封面。`律动强度 / 流动速度 / 鲜艳度 / 背景亮度` 可调。封面图片无法读取像素或设备不支持 WebGL2 时，退回模糊封面。
- **可叠加修饰器（14 种）**：覆盖画面质感（鼓点脉冲、3D 悬浮、赛博故障、复古胶片、封面叠黑胶）、音频可视化（频谱地形、波形、HUD 频谱、环形频谱、电平矩阵、霓虹丝带）与氛围排版（背景粒子、矢量网格、流光逐词歌词），均可在 **FX 副机** 调节细节参数。

### 5. 字体

在 **MRV-03 HUD** 的 `FONT FAMILY` 选衬线、黑体、等宽，或点 **更多字体** 从运行工作台的电脑里挑任意已安装字体。编号、推荐语、底栏、各种歌词画面、开场白、结尾与黑场文案都跟随同一选择；可对整个歌单设置，也可单曲覆盖（开场与结尾始终用歌单的字体）。所选字体缺的字由当前预设补上。字体文件不随工程走，换电脑导出前要先装好同一款字体。

### 6. 预览与导出

- 点击顶栏 **Studio** 打开 Remotion Studio（`http://127.0.0.1:3022`）。
- 点击 **MP4** 在本机渲染 1080p 60 fps 成片至 `output/`，控制台实时输出进度并支持中断。可通过环境变量 `REMOTION_CONCURRENCY`、`REMOTION_JPEG_QUALITY`、`REMOTION_X264_PRESET` 调优导出性能与画质。

## 常用快捷键

点击灵动岛键盘图标或按 `?` 可自定义快捷键（保存在当前浏览器）：

| 默认按键 | 操作 |
| --- | --- |
| `⌘/Ctrl + K` | 打开全局指令面板 |
| `M` | 切换 Track Edit / Sequence Edit |
| `1`–`5` | 切换右栏（Track Edit `1`–`5`；Sequence Edit `1`–`3`） |
| `⌘/Ctrl + S` | 保存当前修改 |
| `⌘/Ctrl + Z` / `⌘/Ctrl + Shift + Z` | 撤销 / 重做（最多 50 步） |
| `↑` / `↓` | 上一首 / 下一首 |
| `Space`（Track Edit 也可用 `Enter`） | 播放 / 暂停 |
| `←` / `→` | 后退 / 前进 0.5 秒（按住 `Shift` 为 2 秒） |
| `[` / `]` | 上一片段 / 下一片段 |
| `I` / `O` | 设置入点 / 出点（Track Edit） |
| `X` / `A` | 切换原画面与 FX / 新增片段（Track Edit） |
| `Z` | 切换 Clip Zoom（Sequence Edit） |
| `F` | 切换视频全屏 |

## 测试与开发

```bash
# 修改 backend/schema.py 后同步生成 TypeScript 类型（web 与 remotion 各一份）
.venv/bin/python scripts/export_types.py

# 检查生成的类型是否与 schema 同步
.venv/bin/python scripts/export_types.py --check

# 运行快速测试（后端 API、架构规则、编辑器完整性、类型同步、Remotion TS 检查，不含 Playwright E2E）
.venv/bin/pytest -v -m "not slow and not e2e"

# 运行完整非慢速测试（含全部 Playwright E2E，可用 MRV_SCREENSHOT_DIR 输出截图）
.venv/bin/pytest -v -m "not slow"

# 交接揭开帧与静止区间 QA 检查
.venv/bin/python scripts/qa_junctions.py --dry-run
```

### Sequence 音乐交接

音乐混音以后一首片段的起始帧为基准。画面揭开帧供画面效果、对拍和转场音效使用，音乐混音用独立的时长和包络。预渲染 WAV 和版本清单位于 `processed/audio_transitions/`，由 `backend/audio_transitions.py` 生成，`AudioTransitionLayer.tsx` 根据切点匹配并安排播放。

浏览器可以提前下载 WAV，到混音起始帧才挂载音频，并在一次播放期间固定音源。当后一首设置了 `audio_overlap > 0`（双轨叠轨）时，`backend/audio_transitions.py` 自动跳过该交接的 WAV 预渲染，由 Remotion 按 `audio_fade_out` / `audio_fade_in` 实时混音并在重叠中点切分画面。Sequence 播放器在回拖时保持 Web Audio 时钟运行，避免恢复播放时媒体走在播放头前面。修改这一链路后，验证首播、播过交接后回拖、以及直接跳进混音中段后再播。对应浏览器测试为 `test_cached_audio_transition_keeps_time_on_first_play_and_replay` 与 `test_sequence_dual_track_overlap_toggle_drag_persist_and_replay`。画面揭开帧可用 `scripts/qa_junctions.py --dry-run` 核对。

### 本地 AI 配置与歌词隐私

可参考 [agent_config.example.json](agent_config.example.json) 在本机配置模型。请勿提交包含密钥的 `agent_config.json`。曲风分析会向所选模型或 CLI 提供歌名、歌手、专辑、BPM、调性、是否有本地 MV 和最多 16 行歌词节选（含可用翻译）。启动服务前设置 `MRV_AI_INCLUDE_LYRICS=0` 可关闭曲风分析的歌词读取与传输。
