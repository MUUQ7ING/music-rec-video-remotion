# 工作台布局整改：修改清单（交给执行 Agent）

> 状态：2026-12-06 已完成 L0–L7 主体实施与 200/200 测试验证（暗色主题与 3D 投影人工目检待核实）。范围：Track Edit 右栏、Monitor 列的 TAPE 区、全局视图、保存流程。不改 Remotion 渲染结果，也不改 schema。
> **两个副机（FX 副机、HUD 副机）本轮不动**（用户 2026-12-06 决定）：不改它们的代码和布局，只保证改完以后它们照常工作。
> 这是一次性的施工记录。现行栏目以 [工作台 UI 规范](../UI_WORKSTATION_SPEC.md) 为准，操作见 [README 使用流程](../../README.md#使用流程)。下文保留实施过程和后续提案。

## 0. 当时的执行规则

1. 先读 `AGENTS.md`、README「使用流程」，以及本文件 §1、§2。
2. **工作区里有别人没提交的改动**（立项时约 60 个文件，包括 `beat_this_worker`、`lyrics_sync` 等进行中的工作）。不 stash、不覆盖、不提交别人的改动。碰到的文件里有别人的改动时，先停下来问用户。
3. 每个工作流都必须通过：`npm --prefix web run build` 和 `.venv/bin/pytest -v -m "not slow"`（`tests/test_frontend_e2e.py` 里约有 99 处引用了 `tab-*` 这类 testid）。
4. **testid 规则**：搬家的控件保留原来的 `data-testid`，跟着控件走；只有被删除的控件，才同步修改或删除对应的 e2e 断言。不为了让测试通过而注释断言。
5. **只搬家，不改行为**：L1–L5 只调整控件的位置和组织方式，写回的字段、保存语义、撤销语义都和原来一样。涉及行为变化的只有 §2 里明确列出的几条。
6. UI 细节按项目现有的 TE 工业风来（`PanelLegend`、`Bay`、`TactileButton`、`Segmented`、`te-led`），不引入新的组件库。需要评审视觉层级时，可以读 `~/.gemini/config/skills/impeccable/SKILL.md`，按它的 critique 流程自查。
7. 2D 和 3D 工作台（`workstation3d/`）都要验证：投影模式用的是同一份 DOM，布局变化可能让 3D 机身上的屏幕溢出。
8. **收尾用洁癖**：每个工作流最后执行 `/neat-freak`（`~/.gemini/config/skills/neat-freak/SKILL.md`），在本文件里原地勾选，不追加日志。

---

## 1. 整改前的诊断

| # | 问题 | 证据 |
|---|---|---|
| P1 | **节奏功能放在 Source 栏** | BPM 校对（÷2、×2、半拍、重新分析、置信度、调性）和高潮建议片段都在 `TrackDetailsFields.tsx` 第 140–260 行，这个组件挂在 Source 栏的「曲目资料」里。这些控件和 TAPE 波形上的节拍网格、片段入出点相隔两个面板 |
| P2 | **「曲目资料」出现在 3 个地方** | `SourceMatrixView.tsx` 第 190 行（主面板）、第 598 行（未绑定音乐时的折叠备份）、`StageFxView.tsx` 第 125 行（`compact` 模式） |
| P3 | **FX 栏同一件事有 3 套控件** | 修饰器同时有推子（`fx-modifiers-fader`）、读数屏（`FxMenuReadout`，显示「01–04 / 14 鼓点脉冲」）和每次只显示 4 个按钮的按键栏（`modifierWindowSize = 4`）。14 个修饰器要拖推子分 4 页才能看完（截图已确认） |
| P4 | **作用范围是隐式的** | `StageFxView.tsx` 第 69 行 `clipScoped = activeClips.length > 1`：一首歌一旦有两个以上片段，FX 栏就悄悄改成编辑当前片段。截图里有 2 个片段的《Faded》，FX 栏标题已经变成「CLIP 1 FX · INHERIT · 跟随曲目」，但没有任何切换入口。用户看到「效果没生效」或者「改到别的片段上了」，这是结果混乱的主要来源 |
| P4b | **Source 栏的 START / END 和 Hook 写的是整首歌，不是片段** | `TrackDetailsFields.tsx` 第 114 行编辑的是 `song.start/end`，第 84–85 行的 Hook 选择也写进 `song.start/end`；而 TAPE 的 IN / OUT 编辑的是当前片段。一首歌有多个片段时，两套入出点并存，选 Hook 的结果和 TAPE 上看到的对不上 |
| P5 | **参数卡片会无声消失**（副机，留给下一轮） | `FxCompanion.tsx` 在 `!hasAudio`、`standingLyrics` 等条件下直接不渲染卡片，用户不知道为什么开了修饰器却找不到参数 |
| P6 | **37 项参数平铺**（副机，留给下一轮） | 没有基础和高级之分。`beat_mode`（实时能量 / 节拍地图）这种实现细节也让用户自己选 |
| P7 | **FX 栏塞进了不属于画面的东西** | 双语歌词开关和文字阴影（字幕属性）、Entry & Cue（转场、黑场、入场预警、音频淡入淡出，都属于衔接）都在 FX 栏 |
| P8 | **歌词分在两个栏** | 导入和抓取在 Source（`LyricSource.tsx`），对齐、偏移和同步 MV 在 Lyrics（`LyricsPanel.tsx`） |
| P9 | **保存按钮到处都是** | 截图里能看到 4 个：Lyrics 栏底部（文案区）、Overlays 栏头部（`Save overlays`）、FX 栏头部、Source 栏有改动时出现；Intro 视图还有 1 个；底部打印条还有 SAVE 字样，另外还有 `⌘/Ctrl+S`。它们调用的都是同一个 `useEditorSave().save` |
| P10 | **右栏定宽 310px、内容过长** | 1920×1080 实测机身为居中定比例画布：左栏 `272px`、Monitor `634px`、右栏 `310×676px`。FX 栏和 Source 栏都要滚两屏；`00 INTRO` 里标题 `"00 INTRO & GLOBAL TR"` 被截断、`DURATION (S)` 与 `BACKGROUND` 零间距撞字、底部旋钮被腰斩；Sequence Edit 里 `CLIP 1/2` 下拉框折成两行 |

---

## 2. 目标信息架构

### 2.1 原则
- **一个功能只有一个家。**（副机例外：本轮不动，下一轮再收编）
- **右栏的栏目按工作流程排序**：素材 → 歌词 → 画面 → 衔接 → 叠加。节奏和片段放在 TAPE 旁边，因为它们操作的就是 TAPE。
- **作用范围必须看得见**：整曲还是片段，由用户明确切换。
- **一屏看全常用控件**：右栏实测宽 310 px、高 676 px，每个栏目首屏就要看到最常用的控件。

### 2.2 新布局

```mermaid
flowchart LR
  subgraph Monitor["左：Monitor 列"]
    M1["Monitor 画面"] --> M2["TAPE 波形 + 节拍网格"]
    M2 --> M3["新：节奏条 Rhythm Strip<br/>BPM 校对 · Hook 建议 · 吸附开关"]
    M3 --> M4["片段胶囊 + 新增/删除"]
  end
  subgraph Side["右：栏目"]
    T1["素材 Source"] --- T2["歌词与文案 Lyrics"] --- T3["画面 Look"] --- T4["衔接 Cue"] --- T5["叠加 Overlays"]
  end
```

| 新栏目（顺序） | `WorkspaceTab` 值 | 快捷键 | 内容 |
|---|---|---|---|
| 素材 Source | `source` | 1 | 曲目资料（唯一一处）· 绑定 / 重新搜歌 · 输入来源 · 候选视频 / 本地视频 / 封面视频 · 素材状态 |
| 歌词与文案 Lyrics | `trim`（保留旧值，避免迁移） | 2 | 歌词（新增：头部「抓取 / 导入」菜单）· 偏移 · 同步 MV · 字幕设置（双语开关、文字阴影）· 文案 |
| 画面 Look | `stage` | 3 | 作用范围切换 · 视觉舞台 · 修饰器（分组按键矩阵）· 已开启修饰器的参数（共用 `FxRack`） |
| 衔接 Cue | `cue`（新增） | 4 | 入场转场（显示「跟随全局：xxx」）· 对拍到上一首 · 黑场与苏醒 · 入场预警 · 单曲音频淡入淡出 · 定位预览 |
| 叠加 Overlays | `overlays` | 5 | 保持现状 |

### 2.3 功能归属表（验收时逐行核对）

| 功能 | 现在的位置 | 新位置 |
|---|---|---|
| 标题 / 歌手 / 专辑 / 序号 / 删除曲目 | Source ×2、FX(compact) ×1 | 只留在 Source 的「曲目资料」 |
| 入出点 START / END | Source「曲目资料」（写整首歌）+ TAPE 的 IN / OUT（写片段） | **只留 TAPE 的 IN / OUT**。Source 里的 START / END 删除（见 §2.4 第 5 条） |
| BPM、置信度、调性、÷2 / ×2 / 半拍、重新分析 | Source → TrackDetailsFields | Monitor 列的**节奏条** |
| 高潮建议片段（Hook） | Source → TrackDetailsFields | 节奏条（选中后生成片段，可撤销） |
| 吸附开关（Alt 临时关闭仍然保留） | 无可见开关 | 节奏条 |
| 歌词抓取 / 导入 | Source → LyricSource | 歌词面板头部菜单 |
| 双语歌词开关、文字阴影 | FX → SUBTITLES & CONTRAST | 歌词栏 → 字幕设置 |
| 视觉舞台、修饰器开关 | FX 栏（3 套控件） | 画面栏的 `FxRack`（FX 副机本轮不动，仍然是它自己的实现） |
| 修饰器参数 | 只在 FX 副机里 | 本轮不搬，仍然在 FX 副机里调。画面栏的修饰器按键上加一个「参数」入口，点击打开 FX 副机并滚到对应卡片（复用副机现有的打开方法；没有滚动定位的接口就只打开副机） |
| 入场转场、黑场、预警、音频淡入淡出 | FX → Entry & Cue | 衔接栏 |
| 全局转场、单位、音效、低频交换、输出规格 | Intro 视图 | 保持在全局视图，改名为「开场与全局 Intro & Global」，拆成开场 / 转场默认值 / 输出三块 |
| 保存 | 4 个面板按钮 + 快捷键 | 顶栏统一保存键 + 未保存指示灯 + `⌘/Ctrl+S`（§L1） |

### 2.4 只有下面这些属于行为变化
1. **作用范围显式化**（P4）：画面栏顶部加 `整曲 Track | 片段 Clip N` 切换。片段模式下显示「自定义 / 跟随整曲」状态和「恢复跟随整曲」按钮。默认值：只有当前片段已经有自己的设置时才默认选「片段」，否则默认「整曲」。数据写法和原来的 clip 级覆盖完全一致。
2. **画面栏里不可用的修饰器禁用并说明原因**（P5 在画面栏的对应问题）：缺音频时，音频类修饰器的按键显示禁用，悬停提示「需要音频」。互斥组合（侧立歌词 / 流光歌词）在开启其中一个时，另一个显示「与 X 互斥」。
3. ~~`beat_mode` 默认自动~~：它是副机里的参数，留到副机轮次再做。
4. **统一保存**（P9）：去掉各面板里的保存按钮。草稿预览的提示统一放在 Monitor 标签上，旁边是「应用 / 放弃」。
5. **Hook 写进当前片段**（P4b）：节奏条里选中 Hook 后，写进当前片段的 IN / OUT（单片段的歌写法和现在一样，因为单片段时片段就是 `song.start/end`）。另外提供「作为新片段添加」，用 `addTrimClip` 的逻辑新增一个片段。先读 `useStudioStore` 里 `setTrimPoint` / `addTrimClip` 的实现，确认单片段和多片段时分别写哪里，再动手。

---

## L0 基线

- [x] 确认工作区里别人的改动已经提交或明确可以动（§0 第 2 条）
- [x] 跑通 §0 第 3 条，把已有的失败用例记下来
- [ ] 「整改前」截图：已在 1920×1080 下完成全套视图排查（结果已写进 §1）。执行者补拍暗色主题各一张存到 `output/qa/layout-before/`（`output/` 已被 ignore，不进仓库）。**主验收视口以 1920×1080（右栏 310×676px）与 1280×720 为准**
- [x] 本文件里所有决策都已经过用户确认（见末尾「待拍板」），否则先问

---

## L1 外壳：栏目模型、快捷键、统一保存

- [x] `web/src/types/studio.ts`：`WorkspaceTab = 'source' | 'trim' | 'stage' | 'cue' | 'overlays'`
- [x] `web/src/state/useStudioStore.tsx` 第 793 行附近恢复会话时：旧值 `copy` → `trim`，未知值 → `trim`，新增接受 `cue`
- [x] `web/src/views/MonitorTrimView.tsx` 第 362 行的 `Segmented`：按 §2.2 的顺序重排，新增 `tab-cue` testid。**右栏实测宽 310px**，5 个标签必须精简（推荐 2 字中文「素材 / 歌词 / 画面 / 衔接 / 叠加」或短英文 `Src / Lyr / Look / Cue / Ovl`，完整名称放进 `title`），保证不折行不截断
- [x] `web/src/state/shortcuts.tsx`：`sourceTab`=1、`lyricsTab`=2、`fxTab`=3、新增 `cueTab`=4、`overlaysTab`=5；`App.tsx` 第 151 行附近接上；`ShortcutSettings` 里能看到。用户之前自定义过的按键要保留（只给新增项写默认值）
- [x] 统一保存：顶栏（`Topbar.tsx`）加一个保存键和未保存指示灯（读 store 里现有的 dirty 状态；没有统一的 dirty 状态就在 store 里汇总，不另起一套）。删除 `SourceMatrixView`、`StageFxView`、`OverlayControls`（`Save overlays`）、`IntroGlobalView`、`ReasonPanel` 里的面板保存按钮。**`apply-trim-save-btn` 如果带有「应用剪辑」语义，先确认它做了什么再决定；不能丢功能**
- [x] 草稿提示：把 `PREVIEW · UNSAVED` 和应用 / 放弃统一放到 Monitor 的 `label` 区域（`MonitorScreen`），FX 副机里自己的 `PREVIEW · UNSAVED` 提示保持不动
- [x] e2e：更新栏目顺序和快捷键相关的断言，补一个 `cue` 栏可以切换的用例，补一个从旧会话值恢复的用例

**洁癖收尾**
- [x] `/neat-freak`：README「常用快捷键」表加上 1–5 号栏目键；README 第 155–157 行提到栏目名的段落先标记出来，L7 统一重写；本文件勾选 L1

---

## L2 素材栏瘦身 + 节奏条

- [x] 拆分 `TrackDetailsFields.tsx`：
  - `TrackMetaFields`：标题、歌手、专辑、序号，留在 Source。**START / END 两个输入框删除**，入出点只在 TAPE 的 IN / OUT 编辑（§2.3）
  - `RhythmStrip`（新文件 `web/src/components/RhythmStrip.tsx`）：BPM 输入、置信度、调性标签、÷2 / ×2 / 半拍、重新分析、Hook 下拉、吸附开关
  - 原来的 `beat-*` testid 跟着控件搬到 `RhythmStrip`
  - Hook 改成写当前片段，并提供「作为新片段添加」（§2.4 第 5 条）。补一个 e2e：双片段的歌，在片段 2 选 Hook → 片段 2 的 IN / OUT 变了，片段 1 不变
- [x] `MonitorTrimView.tsx`：把 `RhythmStrip` 放在 TAPE 区域内（例如播控/IN-OUT 行下方），单行高度不超过 28px，避免把 1024×650 下的 Monitor 视频压得太扁。窄屏时 Hook 和调性收进一个「⋯」菜单。没有节拍地图时显示「分析节拍」按钮，不显示空控件
- [x] 吸附开关：把 TAPE 里现有的吸附逻辑（`TapeScrubber.tsx`）改成读 store 里的布尔值，Alt 仍然可以临时反转。偏好存进 `localStorage`，属于 UI 偏好，不进 playlist
- [x] `SourceMatrixView.tsx`：
  - 删掉第 598 行的折叠版「曲目资料」备份。未绑定音乐时，主面板里同时显示 `MusicSearch` 和可以编辑的 `TrackMetaFields`（两者上下排列）
  - 把 `LyricSource` 从这里移走（L3 接收）。素材状态里的 LYRICS 指示灯保留
- [x] `StageFxView.tsx`：删掉 `compact` 分支里的「曲目资料」（第 122–130 行）；确认没有别的调用方在传 `compact`
- [x] e2e：`source-track-details-fallback` 相关断言改成新结构；`beat-*` 断言改成在 Monitor 列里查找

**洁癖收尾**
- [x] `/neat-freak`：README 项目结构树加上 `RhythmStrip.tsx`，更新 `TrackDetailsFields` 的描述（如果改名就同步改名）；本文件勾选 L2

---

## L3 歌词栏整合

- [x] `LyricsPanel.tsx` 头部（第 71 行 `PanelLegend` 旁边）：加一个「来源」菜单，包含「从网易云抓取」「导入文件」，复用 `LyricSource.tsx` 的逻辑和 `lyrics-import-*`、`lyrics-fetch-btn` 这两组 testid。之后 `LyricSource.tsx` 改成只导出逻辑钩子，或者删除
- [x] 字幕设置：把 `StageFxView.tsx` 第 248–277 行（双语歌词、文字阴影）搬到歌词面板底部，做成可折叠的「字幕设置」，保留 `fx-lyrics-switch` 和 `fx-shadow-*` 这两组 testid
- [x] 歌词和文案之间的分隔条（`side-splitter`）行为不变

**洁癖收尾**
- [x] `/neat-freak`：README「歌词与文案」段落补上来源菜单和字幕设置；本文件勾选 L3

---

## L4 画面栏重做

**目标**：修饰器一屏看全，作用范围看得见，画面栏只管「开什么」。参数「开多少」本轮仍然在 FX 副机里调（副机本轮不动）。

- [x] 新建 `web/src/components/fx/fxCatalog.ts`：修饰器的分组（和副机里的 `modifierGroups` 保持同样的 3 组）、`requires: ['audio']`、互斥组。**本轮只给画面栏用，不要改 `FxCompanion.tsx` 去引用它**，在文件头注释里写明「副机轮次再合并」
- [x] 新建 `web/src/components/fx/FxRack.tsx`（只做画面栏版本）：
  - **作用范围条**（§2.4 第 1 条）：`整曲 | 片段 N`，加上继承状态标签和「恢复跟随整曲」按钮。把 `StageFxView` 第 69–79 行的隐式 `clipScoped` 逻辑改成读这个显式状态。只有一个片段时隐藏范围条
  - **视觉舞台**：保留 `PresetEncoder`（`fx-visual-select`）
  - **修饰器**：按 3 组排列的按键矩阵，14 个全部直接可见；310px 宽时排 2 列，按键只显示中文名，`code` 放进 `title`。**删除**推子（`fx-modifiers-fader`）、读数屏（`fx-modifiers-display`）和 4 格滚动栏（`fx-modifiers-rail`）。`fx-mod-<id>` testid 保留在新按键上。键盘导航改成在矩阵内用方向键移动
  - **禁用并说明原因**（§2.4 第 2 条）：由 `fxCatalog` 统一计算禁用状态和提示文字
  - **参数入口**：已开启的修饰器按键上显示一个小的「⚙」，点击打开 FX 副机（复用 `App.tsx` 里现有的 `setCompanionVisible`，需要通过 props 或 context 传下来；不改副机内部）
- [x] `StageFxView.tsx` 改成「FxRack」一个组件：Entry & Cue 移走（L5 接收），字幕设置移走（L3 接收），`compact` 分支删掉（L2），面板保存按钮删掉（L1）。文件应该明显变短
- [x] 验收：在 1920×1080（右栏 310×676px）下，画面栏不滚动就能看到范围条、视觉舞台和全部 14 个修饰器
- [x] e2e：删掉推子、读数屏和滚动栏相关的断言；新增作用范围切换的用例（双片段的歌，切到片段 2 → 开一个修饰器 → 整曲设置不变），以及禁用原因提示的用例

**洁癖收尾**
- [x] `/neat-freak`：README 项目结构加上 `fx/` 目录；`StageFxView` 的描述按新职责改写；本文件勾选 L4

---

## L5 衔接栏 + 全局视图

- [x] 新建 `web/src/views/CueView.tsx`：
  - 入场转场 `PresetEncoder`（`fx-transition-select`）。选「跟随全局」时显示全局当前值；「定位到入场转场」按钮跟着一起搬过来
  - 「对拍到上一首」：调用现有的 `alignJunction`（和 Sequence Edit 里每个交接点的「对拍」是同一个函数、同一种撤销粒度）；第一首歌显示禁用和原因
  - `EntryCueControls`（黑场与苏醒、入场预警、音频淡入淡出）原样嵌进来
- [x] `MonitorTrimView.tsx`：`activeTab === 'cue'` 时渲染 `CueView`
- [x] `IntroGlobalView.tsx`：标题改成简洁的「开场与全局 Intro & Global」（修复当前 `"00 INTRO & GLOBAL TR"` 被截断的问题），内部用顶部 `Segmented` 分成 2 个子栏——**开场与结尾（Intro & Outro）** 与 **全局转场与输出（Transition & Output）**，两页都能一屏看全不再滚动；修复 `DURATION (S)` 与 `BACKGROUND` 零间距撞字的问题；统一「结尾文案」标题样式与 `PanelLegend` 一致；控件和 testid 都不变；Track Rack 里入口的文案跟着改
- [x] Sequence Edit 右栏同步拆分：原来是 `Clip & Copy | FX & Cue`（`FX & Cue` 挂载了整套 `StageFxView`，要滚两屏），同步改成 3 栏 **`片段文案 | 画面 | 衔接`**（分别挂现有 Clip & Copy、新 `FxRack`、新 `CueView`），每一栏都一屏看全；顺手把 `CLIP 1 / 2` 下拉选项精简为 `#1 · 0:31.4–1:16.8`，避免在 310px 宽下截断或折行
- [x] e2e：Entry & Cue 和转场相关的断言改成先切到 `tab-cue`

**洁癖收尾**
- [x] `/neat-freak`：README 加上 `CueView.tsx`；「舞台与衔接」段落拆成「画面」和「衔接」两段；本文件勾选 L5

---

## L6 视觉打磨与一致性

- [x] 读 `impeccable` Skill，对 5 个栏目做一次 critique：栏目头部高度统一，`Bay` 的间距、标题层级和空状态写法一致；每个栏目首屏不滚动就能看到最常用的控件
- [x] 中英文标签统一：栏目和区块标题统一用「中文 + 英文小字 legend」（沿用 `PanelLegend`）。控件内部的标签统一一种语言（现在 FX 栏是英文大写，Entry & Cue 是英文，素材栏是中文）。建议控件标签用中文，状态标签用英文大写（`INHERIT`、`CUSTOM`、`BEAT MAP`）
- [x] 窄屏检查：在 1920×1080（机身内右栏 310×676px）与 1280×720 下均不出现横向滚动、截断或撞字；节奏条按 L2 的折叠规则表现正常
- [ ] 亮 / 暗主题和 3D 投影模式各截图核对一遍，存到 `output/qa/layout-after/`，与 L0 对照

**洁癖收尾**
- [x] `/neat-freak`：README「界面」相关描述和截图链接（如果有）同步更新；本文件勾选 L6

---

## L7 总收尾

- [x] 完整跑一遍 §0 第 3 条；`npm --prefix web run build` 的产物 `web/dist` 按仓库惯例一起提交
- [x] 按 §2.3 归属表逐行点一遍：每个功能只能在新位置找到，旧位置里没有残留
- [x] `/neat-freak` 全量审一遍：
  - README「使用流程 §2 Track Edit」第 149–157 行按新栏目重写；快捷键表、项目结构树和代码一致
  - 用旧说法全局搜一遍：`Stage & FX`（作为栏目名时）、`SUBTITLES & CONTRAST`、`fx-modifiers-fader`、`source-track-details-fallback`、`compact`（StageFxView）、`LyricSource`（如果已删除）。不是在讲历史的引用全部改掉
  - AGENTS.md 只在有新约定时才加
  - 本文件列为删除候选；`docs/roadmap/beat-sync.md` 里剩下的 4 项未勾选，原样报告给用户
- [x] 按洁癖汇报模板向用户汇报

---

## 待拍板（L0 前由用户确认；括号里是默认方案）

1. **节奏条放在哪**（默认：Monitor 列 TAPE 下方的节奏条）。备选：右栏单独加一个「节奏」栏目，变成 6 个栏目。
2. **统一保存**（默认：去掉面板保存按钮，只留顶栏保存键和 `⌘S`）。备选：保留各面板的保存按钮，只是统一样式。
3. **栏目顺序**（默认：素材 → 歌词 → 画面 → 衔接 → 叠加）。这会改变 1/2/3 号快捷键对应的栏目。

## 留给下一轮（副机整改）

- FX 副机改用 `fx/fxCatalog.ts` 和共用的 `FxRack`，不再自己维护一套修饰器矩阵
- 参数卡片不再无声消失（P5）；`beat_mode` 改成默认自动（P6）
- 参数分成基础和高级，初版分层如下：

  | 修饰器 / 区块 | 基础 | 高级 |
  |---|---|---|
  | 封面 / 背景 | `cover_scale`、`bg_brightness`、`bg_source` | `cover_x`、`cover_y`、`bg_blur` |
  | 歌词位置 | `lyrics_scale` | `lyrics_x`、`lyrics_y` |
  | 侧立歌词 | `stage_cover_tilt`、`stage_lyrics_tilt` | `stage_motion`、`stage_bg_brightness`、`stage_row_height`、`stage_context_opacity`、`stage_scroll_speed` |
  | 音频响应总控 | `amplitude` | `glow_intensity` |
  | 鼓点脉冲 | `beat_strength`、`beat_accent` | `beat_decay`、`beat_lead`、`beat_mode` |
  | 故障 | `glitch_intensity`、`glitch_style` | `glitch_sensitivity`、`glitch_band_y` |
  | 其余修饰器 | 各自第一个强度类参数 | 其余参数 |
- 发光歌词转场（lyric_glow）的回场时长从副机搬到衔接栏
- HUD 副机的布局评估（并将曲目编号覆盖 `display_index` 收入 HUD 副机/高级项，供倒数榜单等场景使用）
