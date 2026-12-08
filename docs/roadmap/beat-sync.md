# 节拍卡点进化：修改清单（交给执行 Agent）

> 状态：2026-12-06 全部代码、测试与文档同步已完成（W0–W6，197 passed / 0 failed；待人工目视审片后可删除本施工文档）。借鉴 [motion-showreel](https://github.com/ConardLi/garden-skills/tree/main/skills/motion-showreel) 的 `craft.md` / `sound.md` / `scripts/audio.mjs`。
> 这是一次性的施工记录。当前音乐混音、画面揭开帧与回拖复听以 [README 中的 Sequence 音乐交接](../../README.md#sequence-音乐交接) 为准。下文保留实施过程和待验收项。

## 0. 当时的执行规则

1. **先读** `AGENTS.md`、`README.md` 的「项目结构」，以及本文件的「§1 数据契约」。
2. **工作区有别人的改动**（立项时有 114 个未提交文件）。不 stash、不覆盖、不提交别人的改动。开工前 `git status`，只要碰到的文件里有别人未提交的改动，先停下来问用户。
3. **一个工作流一个分支或一组提交**，提交信息照仓库现有风格写（`feat(remotion): …`、`fix(web): …`）。
4. **每个工作流都要通过**：
   - `.venv/bin/pytest -v -m "not slow"`
   - `npm --prefix web run build`
   - 改了 `backend/schema.py` 就跑 `.venv/bin/python scripts/export_types.py`，生成的 `remotion/src/types/generated.ts` 一起提交（`tests/test_generated_types.py` 会检查）
5. **架构约束**（`tests/test_architecture_rules.py`）：应用代码里不能写死绝对路径，路径一律走 `backend.settings.settings`；`api/`、`pipeline.py`、`playlist_service.py`、`remotion_runner.py` 只能 `from backend import xxx`，不能直接导入 service 模块里的函数。
6. **不加重依赖**：`.venv` 是 Python 3.15，librosa/numba 大概率装不上。音频分析只用 `numpy` 加现有的 ffmpeg 解码（参考 `backend/waveform.py`）。前端和 Remotion 也不加新的 npm 包，除非先问用户。
7. **Remotion 必须确定性**：任何画面值只能是 `frame`、props 和已加载数据的纯函数，不用 `Math.random()` / `Date.now()`。
8. **收尾用洁癖**：每个工作流最后一步执行 `/neat-freak`（Skill 路径 `~/.gemini/config/skills/neat-freak/SKILL.md`），范围见各工作流的「洁癖收尾」。在本文件里勾掉对应复选框，**就地改状态，不在末尾追加日志**。

## 依赖与并行

```mermaid
flowchart LR
  W0["W0 基线"] --> W1["W1 节拍地图（地基）"]
  W1 --> W2["W2 运动库 + 节拍脉冲"]
  W1 --> W3["W3 交接卡点"]
  W2 --> W4["W4 动效美化"]
  W3 --> W4
  W1 --> W5["W5 进阶（5a–5e 可各自并行）"]
  W3 --> W5
  W4 --> W6["W6 总收尾"]
  W5 --> W6
```

W2 和 W3 可以并行：W2 主要改 `remotion/src/effects` 和 `utils/motion.ts`，W3 主要改 `segments.ts`、`PlaylistVideo.tsx` 和 web 编辑器。两边都要碰 `customTransitions.tsx` 时，由 W4 统一改。

---

## 1. 数据契约（W1 一次性落地，其他工作流只读）

所有 schema 字段由 **W1 在一个提交里全部加好**，避免几个 Agent 同时改 `schema.py` 冲突。后续工作流只负责消费，不在 W1 之后新增字段（确实需要的话先问用户）。

### 1.1 节拍地图文件 `processed/beats/<song_id>.json`

放在 `processed/` 下，原因：`remotion_runner.py` 第 55 行已经软链接了 `processed`，`api/routers/media.py` 的 `COMPOSITION_MEDIA_FOLDERS` 也已包含它，不需要新增目录管线。

```jsonc
{
  "version": 1,
  "source": "audio/xxx.m4a",          // 分析用的文件，相对 base_dir
  "source_mtime_ns": 0, "source_size": 0,  // 源文件变了就重算
  "duration": 241.3,
  "bpm": 124.0,
  "bpm_confidence": 0.82,
  "beats": [0.42, 0.904, ...],          // 秒，源文件时间
  "downbeats": [0.42, 2.356, ...],      // 每小节第 1 拍
  "beats_per_bar": 4,
  "strength": [0.61, 0.33, ...],        // 与 beats 等长，0–1，该拍 onset 强度
  "phrases": [0.42, 15.9, ...],         // 8 小节乐句边界（能量/新颖度变化处优先）
  "bar_energy": [0.2, 0.25, ...],       // 与 downbeats 等长，0–1 归一化 RMS
  "drops": [62.1],                      // 能量突升的强拍
  "breaks": [58.2],                     // 能量突降的强拍
  "highlights": [],                     // W5b 填写：[{ "start", "end", "score" }]
  "key": null                           // W5c 填写：{ "tonic": "A", "mode": "minor", "camelot": "8A", "confidence": 0.7 }
}
```

### 1.2 `backend/schema.py` 新增字段

| 模型 | 字段 | 类型与默认值 | 是否持久化 | 用途 |
|---|---|---|---|---|
| `SongItem` | `beat_path` | `str = ""` | 持久化 | 指向 1.1 的文件，仿照 `lyrics_path` |
| `SongItem` | `bpm` | `float \| None = None`（ge=40, le=240） | 持久化 | 渲染时把转场拍数换算成秒；用户手填的值优先于检测值 |
| `SongItem` | `beat_shift` | `float = 0`（-0.5–0.5，单位：拍） | 持久化 | 网格锁到反拍时手动校正 |
| `SongItem` | `palette` | `{bg, primary, accent}: str` 十六进制 \| None | 持久化 | W4 封面取色 |
| `SongItem` | `has_beat` | 已在 `RUNTIME_SONG_FIELDS` 里 | 运行时 | 只要 `beat_path` 指向的文件存在就为 true；**这个字段现在没有任何代码在写，W1 接上** |
| `TransitionConfig` | `video_beats` | `float \| None = None`（0.25–8） | 持久化 | 有值且出场歌曲有 `bpm` 时，取代 `video_duration` |
| `TransitionConfig` | `audio_beats` | `float \| None = None` | 持久化 | 同上，用于音频交叉淡化 |
| `TransitionConfig` | `bass_swap` | `bool = False` | 持久化 | W5a |
| `TransitionConfig` | `sfx` | `Literal["none","whoosh","riser_impact"] = "none"` | 持久化 | W5d |
| `VisualParams` | `beat_decay` | 80–400，默认 180（ms） | 持久化 | W2 脉冲衰减时长 |
| `VisualParams` | `beat_accent` | 0–200，默认 100 | 持久化 | W2 强拍相对普通拍的加重程度 |
| `VisualParams` | `beat_lead` | -50–50，默认 0（ms） | 持久化 | W2 画面相对音频的提前量 |

同时同步：`remotion/src/utils/visualParams.ts`（`satisfies Record<keyof VisualParams,…>` 会强制要求补全）、`web/src/types/studio.ts`、`remotion/src/types.ts` 里那个从未被使用的 `BeatFile` 类型（改成 1.1 的完整形状，改名为 `BeatMap`）。

---

## W0 基线

- [x] 请用户先提交或处理当前工作区的未提交改动，或明确告诉你哪些文件可以动
- [x] 跑通 §0 第 4 条里的三条命令，把失败的用例记下来，作为已有问题（不归你修）

---

## W1 节拍地图（地基）

**目标**：每首有音频的歌自动生成 1.1 的文件，编辑器里能看到节拍网格，能纠错。

### 后端
- [x] 新建 `backend/beatmap.py`（纯 numpy）：
  - 解码：复用 `waveform.py` 的 ffmpeg 调用方式，改成单声道 22050 Hz、float；只要 `waveform.py` 有可复用的部分就抽成共用函数，不复制粘贴
  - onset 包络：STFT（n_fft 2048，hop 512）→ 对数幅度 → 正向谱通量；另外单独算一条低频（< 150 Hz）通量，用来判断强拍
  - 速度：对 onset 包络做自相关，在 60–200 BPM 范围加对数高斯先验（中心约 120），并检查半速和倍速
  - 节拍追踪：Ellis 2007 动态规划（局部分数 = onset 包络，转移惩罚 = `-(log(间隔/周期))²`）
  - 强拍：枚举 4 种相位，取低频通量总和最大的一种
  - 乐句：每 8 小节一个候选，按小节能量变化、谱新颖度的峰值微调到最近的强拍
  - drops/breaks：相邻小节能量比 ≥ 1.8 记为 drop，≤ 0.55 记为 break（阈值写成常量，测试里覆盖）
  - `strength` 和 `bar_energy` 按全曲分位数归一化（p5 → 0，p95 → 1，再截断）
  - 支持 `bpm` 覆盖和 `beat_shift`：传入时跳过速度估计，网格按 shift 平移
  - 缓存：源文件的 mtime/size 和文件里记录的一致就不重算
- [x] `backend/pipeline.py`：在音频下载或预处理完成后调用 `beatmap`（`worker_netease_audio_single/batch`、`worker_preprocess`、本地上传 `media_upload`），写 `song.beat_path`；失败只记日志，不影响主流程
- [x] `api/routers/media.py`：
  - `GET /api/beats/{index}` 返回 JSON（文件缺失时返回 404 加统一错误格式，见 `backend/errors.py`）
  - `POST /api/beats/{index}/analyze`，请求体 `{ bpm?: number, beat_shift?: number }`，重新分析并写回歌曲
- [x] `GET /api/playlist` 注入 `has_beat`：在 `backend/playlist_service.py` 的 `playlist_snapshot()` 里，把 `"beat"` 加进 `("file", "cover", "normalized", "lyrics", "audio")` 这个元组（它会读取 `beat_path`）
- [x] 按 §1.2 一次性加齐所有 schema 字段，跑 `export_types.py`

### 前端（web）
- [x] `web/src/api/client.ts`：加 `getBeats(index)` 和 `analyzeBeats(index, opts)`；`web/src/api/publicDemo.ts`（在线演示版）返回空网格，或者一份内置的示例网格
- [x] `web/src/components/TapeWaveform.tsx`：在波形上叠加节拍网格。普通拍画 1px 低透明度细线，强拍更亮，乐句画色带，drop 画一个小三角标记。缩小到每拍不足 4px 时只画强拍
- [x] `TrackRack.tsx`：在 `L` 指示灯旁加 `B` 指示灯（读 `has_beat`）
- [x] 歌曲详情（`TrackDetailsFields.tsx`）：显示 BPM 和置信度，提供 ×2、÷2、半拍偏移、手填 BPM、「重新分析」按钮

### 测试
- [x] `tests/test_beatmap.py`：用 numpy 合成点击音轨（100、124、140 BPM，带第 1 拍重音，再叠加噪声），断言 BPM 误差 ±1、节拍时间误差 ±20 ms、强拍相位正确；用两段不同能量拼接，断言能检出 drop
- [x] 加一个 API 测试：`/api/beats/{index}` 的 200 和 404 两种情况（参考 `tests/test_api_states.py`）
- [x] 测试用的音频在测试里现场合成，不往 `tests/fixtures` 里塞大文件

### 洁癖收尾
- [x] `/neat-freak`：在 README「项目结构」树里加上 `backend/beatmap.py`，并在 `media.py` 那一行补充节拍接口；README 功能描述里加一句节拍网格；本文件勾选 W1。AGENTS.md 没有新命令就不动

---

## W2 运动库 + 节拍脉冲

**目标**：把脉冲从「跟着低频能量抖」改成「按节拍事件打一下就回」，并建立全项目统一的运动工具。

### 运动库
- [x] 新建 `remotion/src/utils/motion.ts`，全部写成纯函数：
  - `spring(t, {freq, damp})`：闭式阻尼弹簧，t 单位为秒，返回 0 → 1 的位移；`springTo(t, keys[])`：多次换目标时叠加，不重启
  - 预设 `SPRING = { snappy:{3.6,.8}, base:{2.4,.75}, heavy:{1.6,.95}, playful:{2.8,.45} }`（数值来自 skill 的 `craft.md` §4.1）
  - 缓动：`snap`（硬起步、长滑行）、`glide`（约等于 outExpo）、`whip`（快进快出），以及 `inOutSine`
  - `stagger(i, n, eachMs, from:'start'|'center')`
  - `impulse(t, tau)`：`t<0 ? 0 : exp(-t/tau)`，`attackFrames` 参数用来做 1 帧内到峰
- [x] 新建 `remotion/src/utils/beatPulse.ts`：
  - `beatEnvelope(sourceSec, map, {decayMs, accent, leadMs})`，返回 `{ pulse, isDownbeat, isDrop }`
  - 公式：pulse = Σ Aᵢ · impulse(t − tᵢ)。Aᵢ = 基础强度 × (0.4 + 0.6·strengthᵢ) × (强拍 ? 1 + accent : 1)；drop 所在拍再 × 1.6
  - 强拍前 2 帧有一个反向的 -0.15·Aᵢ「预备」
  - 用二分查找定位附近的拍，只累加前后各 3 拍（性能）
  - `shake(sourceSec, drops, {amp, tau})`：确定性伪噪声（用种子 hash，不用 `Math.random`）
- [x] 加载节拍地图：在 `SongSegment.tsx` 里仿照 lyrics 的 `delayRender + fetch`（第 77–100 行）加载 `song.beat_path`，通过 props 或 context 往下传。没有节拍地图时 `beatMap = null`

### 脉冲改造
- [x] `effects/StageEffectModes.tsx` 的 `BeatPulseLayer`：有 `beatMap` 时，scale = 1 + pulse × 0.06 × beat_strength/100，brightness = 1 + pulse × 0.08，drop 拍加震屏；没有时**保留现有的能量方案作为降级**
- [x] `effects/AudioDrivenEffect.tsx`：`coverBeat`（第 285 行附近）同样改成读 `beatEnvelope`；频谱、VU、丝带这些「微观纹理」继续用 FFT，不要动
- [x] `AudioCoverStage.tsx`（「鼓点呼吸」）：同上，统一改成读节拍包络
- [x] 时间换算：源文件时间 = `startSec + frame/fps + beat_lead/1000`，`startSec` 就是片段的源起点；多片段和转场重叠区都要验证
- [x] `web/src/components/FxCompanion.tsx` 的 `beat_pulse` 卡片：加「衰减」「强拍加重」「提前量」三个旋钮；歌曲没有节拍地图时卡片上显示「能量模式」提示

### 测试与验收
- [x] `tests/test_remotion.py` 加一个用例：用合成的节拍地图和点击音轨渲染，取某个强拍那一帧和强拍后 0.25 s 那一帧的静帧，断言前者的画面缩放或亮度明显更大（参考现有的 `test_remotion_still_frame_smoke`）
- [ ] 人工验收：一首约 120 BPM 的歌，60 fps 下画面峰值和底鼓误差不超过 1 帧，主歌和副歌的强度有肉眼可见的差别

### 洁癖收尾
- [x] `/neat-freak`：README 结构树加 `motion.ts` 和 `beatPulse.ts`，更新 `AudioCoverStage` 和 `StageEffectModes` 的描述（「鼓点呼吸」现在是节拍驱动）；`visualParams.ts` 那行里写死的「34 项视觉动效参数」改成新的数量；本文件勾选 W2

---

## W3 交接卡点

**目标**：两首歌交接时，新画面露出的那一帧同时落在前一首的强拍和后一首的强拍上。

### 原理（实现前先理解）

`TransitionSeries` 里，B 从转场起点开始播放，B 的局部第 f 帧对应源文件时间 `B.start + f/fps`。设转场时长为 D 帧，揭开进度为 r（新画面在进度 r 处第一次清楚可见），揭开帧就是转场开始后第 r·D 帧。要让两首歌都在这一帧踩到强拍：

- B 入点：`B.start = d_B − r·D/fps`（d_B 是 B 的目标强拍，优先选乐句起点）
- A 出点：`A.end = d_A + (1 − r)·D/fps`（d_A 是 A 的目标强拍，优先选乐句结尾后的强拍）

### 任务
- [x] 新建 `remotion/src/utils/beatAlign.ts`（纯函数，web 和 Remotion 共用。先确认 web 现在是怎么引用 Remotion 源码的，比如 `TrackCompositionPreview.tsx`，然后照同样方式引用）：
  - `REVEAL: Record<style, number>` 初始值：wipe/slide 0.05、curtain_split 0.1、blur_slide 0.35、cross_dissolve 0.4、zoom_blur 0.4、cross_zoom 0.5、whip_pan 0.5、flash_white 0.5、flip 0.5、dip_to_black 0.55、light_leak 0.45；`none`/`lyric_glow` 为 0。**这些是初始值，W5e 的 QA 条带出来以后再校准**
  - `transitionFrames(playlist, outgoingSong, fps)`：有 `video_beats` 并且 `outgoing.bpm` 时用 拍数 × 60/bpm，否则沿用 `video_duration`
  - `alignJunction(A, B, beatMapA, beatMapB, style, D, fps)`：返回建议的 `{aEnd, bStart}`，各自吸附到最近的候选强拍（乐句边界权重 ×2，搜索窗口 ±2 小节）
- [x] `remotion/src/utils/segments.ts`：`defaultSecs` 和 `audioSecs` 改成调用 `transitionFrames`；同一首歌内部片段之间的 `innerClipSecs` 也要支持按拍计算。**`getPlaylistDurationFrames` 必须和 `expandPlaylistSegments` 用同一个函数**，否则总时长会错
- [x] `PlaylistVideo.tsx` 的 `resolveTiming`：卡点模式下用 `linearTiming`，让 r 的含义稳定（springTiming 会让揭开帧漂移）。缓动放到 presentation 内部去做（W4）
- [x] web 编辑器：
  - 拖动片段起止时吸附到强拍或乐句（按住 Alt 临时关闭吸附），在 `DeckEditControls.tsx` 或 `TapeScrubber.tsx` 里找到拖动逻辑接入
  - Sequence Edit 的每个交接点加「对拍」按钮，调用 `alignJunction` 写回 `clip.start/end`，走 `historyStore` 支持撤销
  - 加一个全局按钮「全部交接对拍」，作为一次撤销步骤
  - 全局转场设置里加「时长单位：秒 / 拍」，选「拍」时写 `video_beats` 和 `audio_beats`
- [x] **吸气**：在 B 的揭开帧之前半拍，A 层亮度降到约 0.85、缩放到 0.985，用 glide 缓入（加在 `SongSegment` 的出场段落上；只在卡点模式下生效）
- [x] 全舞台冲击：揭开帧加一次舞台级的 `impulse`（新旧两层一起放大 2–3% 再回弹），写在 `PlaylistVideo` 外层的包裹组件上，不要只加在 B 层

### 测试与验收
- [x] Python 侧：对 `segments` 的时长计算加 TS 类型检查之外的回归测试，在 `tests/test_remotion.py` 里用固定歌单断言 `durationInFrames` 和按拍换算的结果一致
- [ ] 人工验收：在 `REVEAL` 表里取 3 种转场，各渲一个交接点前后 ±10 帧的条带，新画面首次清楚可见的那一帧和两首歌的底鼓误差都不超过 1 帧

### 洁癖收尾
- [x] `/neat-freak`：README 结构树加 `beatAlign.ts`；`segments.ts` 那行描述加上按拍量化；README 用法部分写清「对拍」按钮和吸附快捷键；快捷键如果进了 `shortcuts.tsx`，确认 `ShortcutSettings` 里能看到；本文件勾选 W3

---

## W4 动效美化

**目标**：去掉匀速感和模板味，让运动有统一的性格。

- [x] `remotion/src/utils/customTransitions.tsx` 全部重写节奏：
  - 每个 `interpolate` 都加 `easing`（用 `motion.ts` 的 glide/snap/whip），不再出现线性插值
  - **离场比进场快**：退出层在 0–0.6 进度内完成，进入层用 0.2–1.0
  - 甩镜和变焦：加方向性拖影（沿运动方向叠 3–4 层递减透明度的副本，只在速度峰值的 ±3 帧出现），不要整帧加大模糊
  - 保证改动后 `REVEAL` 表里的值仍然成立（用 W3 的条带验证，有偏差就改表）
- [x] 新转场（加到 `resolvePresentation`、schema 的 `video_style` 注释、web 的转场选择器）：
  - `color_flood`：B 的 `palette.accent` 从画面中心按圆形 clip-path 铺满，再退开露出 B，r ≈ 0.55
  - `cover_match`：A 的封面缩到中心后形变成 B 的封面（圆角、尺寸用弹簧），再放大到满屏，r ≈ 0.6
  - `title_mask`：B 的歌名大字做遮罩，从中间放大到出画，字里面就是 B 的画面，r ≈ 0.3
- [x] 封面取色：在 `backend/preprocess.py` 里用 Pillow `quantize` 取 5 色，按亮度和饱和度挑出 bg/primary/accent 写进 `song.palette`；加一个回填现有歌曲的入口（可以合并进现有的 `/api/analyze_visuals` 流程）
- [x] HUD 和歌词的强调色默认读 `palette.accent`（用户在 HudCompanion 里手动设过就用手动值）
- [x] 歌词入场（`FlowLyricsStage.tsx`、`SongSegment.tsx` 的双语歌词）：逐字遮罩从基线下方上弹，错峰 30–50 ms，`SPRING.base` 落定；离场比进场快；有 YRC 逐词时间且该词落在强拍附近 ±60 ms 的，做轻微放大强调
- [x] 漂浮类动效（`float_3d`、背景粒子）检查：去掉没有目的的匀速漂浮，统一换成 `inOutSine`，幅度降一档
- [x] 胶片颗粒：`backend/remotion_runner.py` 渲染完成后可选用 ffmpeg `noise=alls=6:allf=t` 后期处理（加渲染选项 `grain`，默认关闭），不要在页面里逐帧画噪点
- [x] 测试：`test_remotion.py` 里给 3 个新转场各加一个静帧冒烟测试；schema 测试覆盖 `palette`

### 洁癖收尾
- [x] `/neat-freak`：README 里 `customTransitions.tsx` 那行列出的转场名单换成最新的；在 schema 注释、web 选择器、README 三处核对转场名单一致；本文件勾选 W4

---

## W5 进阶（5a–5e 互不依赖，可以分给不同 Agent）

### 5a 低频交换（DJ 式 bass swap）
- [x] 预处理时用 ffmpeg 把每首歌的音频拆成低频（`lowpass=f=150`）和高频（`highpass=f=150`）两份 m4a，放到 `processed/stems/`；按需生成，只有 `transition.bass_swap` 打开时才拆
- [x] `SongSegment.tsx` 的音频部分：开启 bass_swap 时用两个 `<Audio>` 分别控制音量。交接时高频继续等功率交叉淡化；A 的低频在揭开帧前 1 帧内切到 0，B 的低频在揭开帧上直接到满
- [x] 验收：交接处听不到两套底鼓叠在一起；关掉开关后输出和现在完全一致（回归测试）

### 5b 自动选高潮段
- [x] `beatmap.py` 扩展：算每拍的 chroma（12 维，STFT 频点映射到音级）→ 按小节同步 → 自相似矩阵 → 找重复次数最多、能量最高的 8 或 16 小节段落，结果写入 `highlights`（最多 3 个，起止对齐乐句）
- [x] web：Track Edit 加「建议片段」下拉，选中后生成 clip（可撤销）；新导入的歌如果还没有 clip，默认用 top1
- [x] 测试：用合成的「A-B-A-B」结构音频，断言 highlights 落在 B 段

### 5c 整片能量弧线和调性
- [x] `beatmap.py` 扩展：用 Krumhansl-Schmuckler 调性模板对全曲 chroma 求相关，得到 `key` 和 Camelot 编号
- [x] Sequence Edit（`SequenceTape.tsx` 或 `SequenceMix.tsx`）：在每个片段下方画平均能量条，标出 BPM 和 Camelot；相邻两首 BPM 相差超过 8% 或者 Camelot 不相邻时，交接点显示黄色提示（只提示，不自动改曲序）
- [ ] 可选：「按能量弧线推荐曲序」按钮，给出建议顺序，用户确认后才应用

### 5d 转场音效层
- [x] 用 ffmpeg 合成 3 个音效（白噪声加带通扫频做 whoosh、上升扫频做 riser、低频正弦衰减做 impact），放进 `remotion/public/sfx/`，生成脚本放在 `scripts/` 里，可以重复生成
- [x] `PlaylistVideo.tsx`：`transition.sfx` 不为 `none` 时，在揭开帧放 impact，whoosh 以揭开帧为中心，riser 在揭开帧前 1 小节开始；音量跟随 `transition` 的设置，并且自动避开人声（默认 -12 dB）
- [x] web 全局转场设置里加音效选项

### 5e 自动审片（QA 条带）
- [x] 新建 `scripts/qa_junctions.py`：读取当前歌单 → 用 `expandPlaylistSegments` 同等的逻辑（或者通过 Remotion 导出一份时间表）找到每个交接的揭开帧 → 调 Remotion 渲染揭开帧前后 −6…+6 帧（每 2 帧取一张）→ 用 Pillow 拼成 `output/qa/junctions.png`，每行一个交接，标出歌名、转场、r、和两首歌最近强拍的偏差（帧）
- [x] 同一个脚本输出「静止检测」：整片按 0.25 s 取帧，相邻帧平均差低于阈值且持续超过 1 s 的区间列出来（意图静止的落版可以忽略）
- [ ] 用这份条带回头校准 W3 的 `REVEAL` 表
- [x] AGENTS.md 的 Commands 加一行 `QA: .venv/bin/python scripts/qa_junctions.py`

### 洁癖收尾（每个子项各做一次）
- [x] `/neat-freak`：README 结构树和功能说明里补上新文件和新开关；5e 加的命令要同步进 AGENTS.md，并且实际跑一次确认命令能用；本文件勾选对应子项

---

## W6 总收尾（全部完成后由最后一个 Agent 执行）

- [x] 完整跑一遍 §0 第 4 条，加上 `scripts/qa_junctions.py`
- [x] `/neat-freak` 全量审一遍：
  - README：项目结构树、功能介绍、快捷键，和代码逐一核对
  - AGENTS.md：只保留「不告诉它就会做错」的内容，比如节拍数据放在 `processed/beats/`、Remotion 必须确定性、schema 改完要导出类型
  - 用旧说法全局搜一遍：「鼓点呼吸」的旧描述、「34 项」、固定的「0.6s 转场」、`BeatFile`。不是在讲历史的引用全部改掉
  - 本文件里仍然有效的设计说明（数据契约、揭开帧原理）并入 README 或合适的文档；本文件列为**删除候选**，等用户确认后再删
- [x] 按洁癖的汇报模板向用户汇报
