# 交接文档：架构分析与 P0 重构

> **最后更新**：2026-12-04
> **面向对象**：接手本项目的其他 Agent / 开发者
> **阅读顺序**：第 1 节（现状）→ 第 3 节（已完成）→ 第 5 节（约定与雷区）→ 第 6 节（进度与待办）
> **当前分支状态**：`main`，包含 2026-12-04 完成的卡片副机、多轨叠加时间轴、切入黑屏/苏醒/独立淡入淡出、4-Tab 布局重构、材质与外壳修复，以及「群推歌」（65 首）歌单配置。

---

## 1. 项目定位与现状快照

### 1.1 这是什么

一个**单机单进程的本地视频制作工具**：

- 浏览器是纯编辑器 UI，无鉴权、无数据库；
- Python（FastAPI）负责抓素材、写文件、管子进程；
- Remotion 把 `playlist.json` 渲染成 MP4；
- **`playlist.json` 是系统唯一的状态来源**。

对单人本地工具而言，这个选型是正确的，不要为了"架构好看"引入数据库或服务端状态存储。

### 1.2 代码规模（重构后）

| 模块 | 规模 | 说明 |
|---|---|---|
| `server.py` | **83 行**（原 1672） | 仅 app 组装、中间件、静态挂载、启动入口 |
| `api/` | 11 个文件 / 8 个 router | 按域拆分的路由 + 静态服务（含叠加素材上传与 `/api/events` SSE） |
| `backend/` | 23 个 `.py` 模块 | 含 `settings`/`tasks`/`playlist_service`/`pipeline`/`remotion_runner`/`overlay_assets`/`errors`/`qq_music`/`netease_auth` 等 |
| `web/src` | 81 个 TS(X) | 含 4-Tab 检查器、`workstation3d/` 3D 工作台、`HudCompanion`（MRV-03）与 `FxCompanion`（MRV-02） |
| `remotion/src` | 25 个 TS(X) | 含 `SegmentOverlays`/`LyricGlowTransition`/`StageWaveforms`/`SpectrumTerrain`/`visualParams`（34 项参数），时间线 `segments.ts` 同时被前端复用 |
| `scripts/` | `export_types.py` | Pydantic → TS 类型生成器（同步输出至 `web` 与 `remotion`） |

### 1.3 路由分布（重构后）

```
api/routers/system.py    2 条   /api/status, /api/logs/clear
api/routers/playlist.py  3 条   /api/playlist (GET/POST), /api/netease
api/routers/projects.py  5 条   /api/projects 增删查 + activate + import
api/routers/media.py     6 条   /api/media, /api/waveform, /api/audio,
                                /api/upload_media, /api/composition-media,
                                /api/analyze_visuals
api/routers/lyrics.py    2 条   /api/lyrics/{index} (GET/POST)
api/routers/sources.py  10 条   /api/candidates, 网易云搜索, YouTube cookies,
                                B站登录/二维码/登出, 音源配置
api/routers/download.py  5 条   /api/download_single|all,
                                /api/netease_audio/download_single|all,
                                /api/preprocess
api/routers/render.py    3 条   /api/remotion/studio|cancel|render
```

---

## 2. 架构分析结论（重构前的判断，仍然有效）

### 2.1 分层结构

```
浏览器 UI (React 19 + Vite)
      │  fetch JSON / EventSource /api/events
      ▼
FastAPI (server.py → api/routers/*)
      │
      ├─► services 层 (backend/pipeline, playlist_service, remotion_runner)
      │        │
      │        ├─► 抓取 (bilibili / netease / download)
      │        ├─► 处理 (preprocess / lyrics / analyze_visuals)
      │        └─► 渲染 (Node 子进程调用 Remotion Renderer)
      │
      └─► 文件系统 (playlist.json / raw / processed / covers / audio / lyrics / output)
                ▲
                │ 符号链接暴露媒体
          remotion/public/
```

### 2.2 四条主链路

1. **素材链路**：`/api/candidates`（B站 Wbi 签名 + YouTube 搜索）→ `/api/download_single`（yt-dlp 子进程）→ `/api/preprocess`（1:1 封面裁剪 + EBU R128 归一化）→ 写回 `raw/ processed/ covers/`。
2. **编辑链路**：前端内存改 `playlist` → 防抖 `POST /api/playlist` → Pydantic 校验 → 临时文件 + `os.replace` 原子落盘 → 写盘前剔除 `RUNTIME_SONG_FIELDS`。
3. **预览链路**：`@remotion/player` 直接 `import ../../../remotion/src/utils/segments`，与最终渲染**共用同一套帧数/转场计算**。
4. **渲染链路**：`/api/remotion/render` → Node 子进程复用 bundle 并读取本次歌单快照 → 结构化进度 → `output/{project_id}/*.mp4`。

### 2.3 原设计做对的地方（**重构时刻意保留了**）

- **单一真相源 + 原子写**：`schema.py` 的 `_PLAYLIST_IO_LOCK` + `fsync` + `os.replace` + 运行时字段剔除。
- **任务互斥**：一把锁把下载/渲染/切项目串行化，避免 ffmpeg 与 Remotion 抢 CPU 和文件。
- **清理有边界**：`CLEANABLE_MEDIA_DIRS` 白名单 + 跨项目引用比对，不无脑 `unlink`。
- **静态 demo 降级**：`publicDemo.ts` 把 fetch 拦截成 localStorage，同一套代码可部署 GitHub Pages。
- **测试隔离**：`conftest.py` 用 monkeypatch 重定向所有目录，不碰真实数据。
- **共享时间线数学**：预览与成片同源，避免"预览和成片不一致"这类难查 bug。**这条是项目最值得保留的设计。**

### 2.4 结构性欠账（P0 已处理前两项）

| # | 问题 | 状态 |
|---|---|---|
| 1 | `server.py` 1672 行承载全部路由 + 调度，无服务层 | ✅ P0 已解决 |
| 2 | 前端单一 Context 2459 行，任意 setState 全树重渲染 | ✅ 播放位置和候选缓存已切片 |
| 3 | 类型三处维护（schema.py / web types / remotion types） | ✅ P0 已解决 |
| 4 | `tasks_state` 进程内可变全局，只能 2s 轮询 | ✅ SSE 已接 |
| 5 | 渲染每次 `npx` 冷启动重新打包，进度靠正则匹配 | ✅ bundle 已复用，进度来自 Renderer 回调 |
| 6 | `allow_origins=["*"]` + 无 token，仅靠 127.0.0.1 兜底 | ✅ P2-4 已解决 |

---

## 3. 已完成：P0 三项改造（含验证结果）

### 3.1 配置与任务状态外置

**新增 `backend/settings.py`（62 行）**

`Settings` dataclass 承接原来散落在 `server.py` 顶部的全局常量：

```python
settings.base_dir / web_dir / covers_dir / playlist_file / bili_cookies_file
settings.web_port / studio_port          # 支持 MRV_WEB_PORT / MRV_STUDIO_PORT 环境变量
settings.raw_dir / processed_dir / audio_dir / lyrics_dir / output_dir
settings.remotion_dir / projects_dir     # 全部由 base_dir 派生
settings.ensure_dirs()
```

**关键收益**：`raw/processed/audio/lyrics/output` 改为 property，消除两套路径来源；测试只需 patch `settings.base_dir` 一处即可整体隔离。

**新增 `backend/tasks.py`（167 行）**

`TaskManager` 收口了原 `tasks_state`、`task_lock`、`_job_queue`、`_remotion_*_proc`：

| 方法 | 用途 |
|---|---|
| `snapshot()` | 返回状态副本（含 logs 拷贝），`/api/status` 用 |
| `log(msg)` / `clear_logs()` | 写日志并广播事件 |
| `set_progress(current_song, progress_percent)` | 更新进度并广播 |
| `start_exclusive(target, args, label, flag)` | 互斥启动后台线程，返回是否成功 |
| `enqueue(label, fn, *args)` | 入队，返回排队位置 |
| `busy()` | 是否有任务在跑 |
| `subscribe()` / `unsubscribe()` / `publish()` | **为 SSE 预留的订阅接口，已可用** |
| `reset()` | 测试用，清空全部状态与进程句柄 |

单例：`from backend.tasks import tasks`

### 3.2 服务层 + 路由拆分

**服务层（业务逻辑从 handler 中彻底下沉）**

| 模块 | 行数 | 职责 |
|---|---|---|
| `backend/playlist_service.py` | 218 | 歌单读写、路径解析、`make_song_key` / `resolve_song_index`、孤儿媒体清理、项目目录与快照（`saved_projects` / `activate_project`） |
| `backend/pipeline.py` | 504 | 7 个后台 worker：`worker_download_single/all`、`worker_netease_audio_single/batch`、`worker_preprocess`、`worker_analyze_visuals`，以及 `preprocess_after_download` / `auto_search_yt_url` |
| `backend/remotion_runner.py` | 224 | npx 编排、`ensure_public_links()`（符号链接 / Windows mklink /J）、`start_studio`、`worker_render`、`start_render`、`cancel_render`、进度正则解析 |
| `backend/errors.py` | 21 | `ApiError` + 统一异常处理器 |

**路由层**：8 个 router，handler 只做参数校验 + 调用服务层，不再含业务分支。

**`server.py` 现在只剩**：`create_app()`（中间件、include_router、`/` 与静态挂载）+ `app = create_app()` + `uvicorn.run`。

**`api/static.py`**：`NoCacheStaticFiles`（`index.html` 与静态资源禁缓存）+ `resolve_web_dir()`。

### 3.3 类型单源

**新增 `scripts/export_types.py`（115 行）**

- 从 `backend/schema.py` 的 Pydantic 模型生成 TypeScript interface；
- 输出到 `web/src/types/generated.ts` 与 `remotion/src/types/generated.ts`；
- 自动剔除 `RUNTIME_SONG_FIELDS`（运行时计算字段不进配置模型）；
- `--check` 模式：有差异时非零退出，**可直接进 CI**。

**接线方式**

- `web/src/types/studio.ts`：删掉手抄的 `ResolutionConfig` / `IntroConfig` / `TransitionConfig` / `SongClip` / `PlaylistConfig`，改为从 `generated.ts` re-export；`SongItem` 用交叉类型叠加运行时字段与 `DetectedBright`。
- `remotion/src/types.ts`：同样复用 `./types/generated`，只保留 `LyricWord` 等项目自有类型。

**守护测试**：`tests/test_generated_types.py`（31 行）断言生成结果与磁盘文件一致。

### 3.4 测试缝更新

**核心约定：模块间一律通过模块对象调用**（`download_mod.download_mv`、`schema.save_playlist`、`netease_audio_mod.*`），**不要用 `from x import y`**。这样每个协作者只有一个稳定的 patch 目标。

| 原 patch 目标 | 新 patch 目标 |
|---|---|
| `server.BASE_DIR` / `PLAYLIST_FILE` / `RAW_DIR` | `settings.base_dir` / `settings.playlist_file` |
| `server.tasks_state` / `task_lock` | `tasks.snapshot()` / `tasks.lock` |
| `server._start_exclusive_task` | `tasks.start_exclusive` |
| `server._worker_*` | `pipeline.worker_*` |
| `server._is_port_open` | `remotion_runner.is_port_open` |
| `server._remotion_*_proc` | `tasks.studio_proc` / `tasks.render_proc` / `tasks.render_cancelled` |
| `server.save_playlist_model` | `schema_mod.save_playlist` |
| `server.download_mv` / `preprocess_song` / `fetch_and_save_lyrics` / `analyze_song_visuals` | 各自 backend 模块 |

涉及文件：`tests/conftest.py`、`tests/test_api_states.py`、`tests/test_frontend_e2e.py`。

### 3.5 验证结果

| 检查项 | 命令 | 结果 |
|---|---|---|
| 后端快速测试 | `pytest -m "not slow" --ignore=tests/test_frontend_e2e.py` | **42 passed**, 2 deselected |
| 全量（含 Playwright E2E） | `pytest -m "not slow"` | **66 passed, 1 failed** |
| web 类型检查 | `npm --prefix web run typecheck` | 通过 |
| web 构建 | `npm --prefix web run build` | 通过，dist 1.4MB |
| remotion 类型检查 | `./remotion/node_modules/.bin/tsc --noEmit -p remotion` | 通过 |
| 类型同步 | `python scripts/export_types.py --check` | up to date |
| 路由注册 | `TestClient` 冒烟 `/api/status` `/api/playlist` `/api/projects` `/` | 全部 200 |

**P0 阶段的基线失败（P1-2 已处理）**

`tests/test_frontend_e2e.py::test_monitor_multiclip_lyrics_sync_and_manual_copy`
现象：按 `ArrowRight` 后 seek 未生效，期望 `2.0`，实际 `1.5`。
已用 `git stash` 回到改造前代码复现同样失败，**确认非重构引入**。修它是 P1 的一项独立任务。

### 3.6 工作区变更清单

```
修改：AGENTS.md  README.md  server.py
      remotion/src/types.ts  web/src/types/studio.ts
      tests/conftest.py  tests/test_api_states.py  tests/test_frontend_e2e.py
新增：api/（11 个 .py）
      backend/{settings,tasks,playlist_service,pipeline,remotion_runner,errors}.py
      scripts/export_types.py
      tests/test_generated_types.py
      web/src/types/generated.ts  remotion/src/types/generated.ts
      docs/HANDOFF.md（本文档）
```

---

## 4. 协作约定与雷区

### 5.1 硬性约束（来自 `AGENTS.md`）

- **不要写注释**，除非明确要求。
- **不要硬编码绝对路径**，一律走 `settings.*`。
- `RUNTIME_SONG_FIELDS` 必须保持剔除，写盘必须原子（`backend/schema.py` 已实现，别绕过）。
- **测试绝不能改真实 `playlist.json` / `raw/` / `processed/` / `covers/`**。
- UI 风格：Teenage Engineering 工业风，`data-theme` 控制明暗。

### 5.2 容易踩的坑

1. **跨模块调用必须走模块对象**。写成 `from backend.download import download_mv` 会让 monkeypatch 失效，测试会静默地打真实网络。
2. **`settings` 是可变单例**。新增路径不要直接读 `os.environ`，加进 `Settings` 里。
3. **`tasks` 的 `lock` 是 RLock**，可在持锁时调 `log()`；但 `publish()` 会在锁内复制订阅者列表，不要在订阅回调里做阻塞操作。
4. **路由注册顺序**在 `server.py` 的 `ROUTERS` 元组里，新增 router 记得加进去。
5. **`/api/composition-media/{folder}/{filename:path}` 是 path 通配路由**。前缀足够具体，不会误吞其它路由，但新增媒体类路由时建议放在它之后，保持阅读顺序即匹配顺序。
6. **pytest 临时目录**：本机 `TMPDIR` 有时不可写，跑测试建议显式指定：
   ```bash
   TMPDIR=$PWD/mrv_tmp .venv/bin/pytest -q -p no:cacheprovider --basetemp=$PWD/mrv_tmp/pytest
   ```
   用完记得删掉 `mrv_tmp/`。

### 5.3 常用命令

```bash
# 启动
.venv/bin/python server.py                 # http://127.0.0.1:8022

# 测试
.venv/bin/pytest -v -m "not slow"          # 快速全量（含 E2E）
.venv/bin/pytest -v -m "not slow" --ignore=tests/test_frontend_e2e.py   # 只跑后端

# 前端
npm --prefix web run typecheck
npm --prefix web run build
./remotion/node_modules/.bin/tsc --noEmit -p remotion

# 类型同步
.venv/bin/python scripts/export_types.py           # 重新生成
.venv/bin/python scripts/export_types.py --check   # CI 校验

# Lint
.venv/bin/python -m ruff check server.py api backend
```

---

## 6. 待办清单

### P1-1 状态推送（已完成）

- FastAPI 通过 `GET /api/events` 发送初始状态和后续快照，空闲时用 SSE 注释保活。`GET /api/status` 继续兼容已有调用。
- React 使用原生 `EventSource`，重连时重新接收状态，页面卸载时关闭连接。
- 测试覆盖事件推送、重连快照、渲染取消、后台任务完成后的歌单刷新和未保存编辑保留。

### P1-2 多片段方向键测试（已完成）

- 品牌铭牌获得焦点后会接管方向键移动工作台。测试改为直接让文案输入框失焦，再验证监视器播放头的前进和后退。

### P1-3 视觉分析 F821（已完成）

- 移除没有调用方且引用未定义符号的节拍提取函数。现有亮度分析和静态画面检测仍由 `analyze_song_visuals` 执行。
- `pytest -q -m 'not slow'` 得到 70 passed、2 deselected，`ruff check --select F821 server.py api backend` 通过。

### P1-4 播放位置与候选缓存切片（已完成）

- 播放位置通过 `usePlaybackTime` 单独订阅，由监视器、时间轴和歌词面板消费。
- 候选列表、平台、查询词和加载状态由独立缓存保存，素材搜索面板通过 `useActiveCandidates` 订阅。切项目会清空缓存，曲目删除、重排和重新加载时按索引映射更新缓存。
- 浏览器检查确认播放时间更新时 Track Rack 没有重渲染。歌单保存及素材同步的 epoch 对账留在原有逻辑中。

### Sequence Edit 全屏（已完成）

- 全屏时让预览区域占用可用高度，移除电平表下方的空白。端到端测试验证电平表底边与监视器底边对齐。

### P2-1 导出复用 Remotion bundle（已完成）

- FastAPI 导出通过 `remotion/render.mjs` 启动子进程。首次构建后，按源文件和依赖锁文件的内容复用本地 bundle。缓存位置为 `remotion/.remotion/export-bundles/`。
- 每次导出单独传入当前歌单快照。媒体通过指向当前 public 目录的链接读取，因此新素材和歌单编辑无需重打包。Studio 和独立 CLI 仍通过原入口读取默认歌单。
- 渲染进度来自 Remotion Renderer 回调，以 JSON 传给 Python。完成后的状态仍由 Python 发布。
- 真实导出测试覆盖缓存命中、更新后的分辨率和新增媒体。相同短素材在本机测得缓存未命中时 2.55 秒，命中时 1.24 秒，均为端到端耗时。全量 pytest（含慢速真实渲染）73 项通过。

### P2-2 批量下载并发（已完成）

- 全量 MV 下载使用 3 个工作线程，共享容量为 2 的媒体处理信号量。B 站下载及网易云封面合成继续按各自的限速串行执行。
- 下载成功后原子移动到正式路径；歌单写回在同一把锁内重新读取并更新目标曲目。独占批次期间，排队的单首下载等批次结束再运行。
- 10 首同名曲目的模拟下载和预处理从 0.81 秒降至 0.45 秒，媒体处理峰值为 2。真实平台的耗时取决于网络及来源限速。

### P2-3 媒体文件名加短哈希（已完成）

- 新生成的视频、音频、封面、歌词和处理后的视频使用 12 位哈希区分来源；本地上传还使用文件内容区分不同版本。同名的不同来源曲目可共存。
- 旧歌单继续读取已保存的媒体路径。仅在新下载、重新生成或上传时写入新名字，无需批量移动旧文件。

### P2-4 局域网访问保护（已完成）

- 默认只接受本机访问，同时检查 Host 和 Origin。通过 `MRV_LAN_HOST` 显式绑定本机的局域网 IPv4 后，服务器启动时生成登录链接。浏览器用链接换取 HttpOnly 会话；API 客户端也可使用 Bearer 令牌。
- 同源访问可直接使用。需要额外浏览器来源时，显式配置 `MRV_ALLOWED_ORIGINS`。测试覆盖未登录拒绝、登录后访问、允许来源和未知来源。浏览器验证了登录链接跳转后能加载歌单并建立 SSE 连接。P2 完成时全量测试 77 项通过。

### 2026-12-02 Remotion 音频动效、3D Logs 遮挡与 FX 副机升级（已完成）

- **3 个新 Remotion 音频动效修饰器**：在 `remotion/src/components/StageWaveforms.tsx`、`VisualEffects.tsx` 与 `web/src/types/studio.ts` 新增 `radial_spectrum`（环形频谱，开启后 `AudioCoverStage` 自动切换为圆形旋转黑胶）、`led_vu_matrix`（28×12 工业电平矩阵）、`neon_ribbons`（三层谐波霓虹丝带）；修饰器总数 10 → 13。
- **3D 工作台 Logs 浮层遮挡修复**：`web/src/components/workstation3d/scene.ts` 为 WebGL `<canvas>` 动态设置 `clip-path: polygon(evenodd, ...)` 挖空 `.task-console` 投影区，`controls.ts` 排除 `.task-console button` 挤出；明暗双主题 3D E2E 与截图核验通过。
- **FX 渲染一致性修复**：
  - `AudioCoverStage.tsx` 将背景模糊对齐默认封面（`blur(36px)` + `scale(1.1)` + `brightness(0.38)` + `saturate(1.15)`，仅 `coverBrightness < 1` 时叠暗角），解决开启鼓点脉冲后背景变糊变暗问题。
  - `VisualEffects.tsx` 将 `grid_background` 从 CSS `1px linear-gradient` 改为 SVG 矢量 `<path>`，解决 2D 低倍率缩放（`~0.24x`）下网格线被子像素采样丢弃的问题。
- **FX 副机（MRV-02）布局重构与参数细化**：
  - `backend/schema.py`（`VisualParams`）与 `remotion/src/utils/visualParams.ts` 扩展 14 项细化参数（合计 22 项，保留总 `amplitude` 与旧版 v1 预设兼容），并通过 `scripts/export_types.py` 同步生成 TS 类型。
  - `FxCompanion.tsx` / `fx-companion.css` 重构为固定顶栏 + 3 分类修饰器矩阵 + 独立滚动可折叠参数卡 + 吸底操作舱；桌面端（`>= 1500px`）左侧支持拖拽调宽（`280`–`520px`，双击复位 `336px`，持久化至 `localStorage`）。
  - `matte-shell.css` 与 `nothing-dark.css` 同步主机明暗双主题材质与描边体系。
- **本轮验证（2026-12-02）**：`scripts/export_types.py --check`、`tsc --noEmit -p remotion`、`npm --prefix web run build` 均通过；后端快速测试 `66 passed`；Stage FX / FX 副机 E2E `2 passed`；3D 工作台明暗双主题 E2E `2 passed`。

### 2026-12-04 三联工作台、多轨叠加、切入衔接与 4-Tab 布局重构（已完成）

- **MRV-03 卡片副机（`HudCompanion.tsx` + `hudStyle.ts`）**：新增合辑全局 / 单曲级 HUD 样式配置（`HudStyleParams`：3 种布局形态 `wide_bar`/`compact_float`/`minimal_center`、4 套材质预设、字体、阴影、入场动效与图层开关），`Cmd+S` 联动主台统一保存。
- **网易云歌单完整导入修复**：`backend/netease.py` 改用 v6 `trackIds` + v3 `song/detail` 分批补全，解除 10 首截断；前端导入弹窗支持 `0 = 全部`。
- **视觉动效与舞台扩展（14 项修饰器 / 34 项参数）**：
  - 新增 `vinyl_sleeve`（封面叠黑胶）修饰器，兼容 `cover` 与 `lyric_stage`；
  - 新增背景源/亮度控制（`bg_source` / `bg_brightness`）、VHS 磁带撕裂故障（`glitch_style` / `glitch_band_y`）、波形光环 3 种形态（`wave_style`：流光平滑 / 左右均衡 FFT 尖锐脉冲 / 双线对称）。
- **片段叠加多轨关键帧时间轴与模糊文案**：
  - `backend/overlay_assets.py` + `SegmentOverlays.tsx` + `OverlayControls.tsx` 实现图片（`0.4s` 淡入 + `0.35s` 淡出）、GIF、静音视频及背景模糊叠加；支持播放头拖动、入出点手柄拖拽、`±1F/±0.1s` 微调与多文件批量上传；
  - 背景模糊支持分页文案及 `AUTO / MANUAL` 手动打点（`ClipOverlay.text_mode` / `text_timings`），贴边（开头/结尾）模糊自动保持满强度与 HUD 隐藏；片尾 `outro` 结束后 HUD 持续保持隐藏。
- **切入衔接四件套**：
  - 在 `backend/schema.py` 新增 `IncomingBlack`（含 `wake_style`：`none` / `eye_open` 睁眼苏醒 / `flash_wake` 闪白苏醒 / `light_rise` 晨光渐醒）与单曲独立 `audio_fade_in` / `audio_fade_out`。
- **4-Tab 专业检查器与 2D 外壳/材质统一**：
  - 顶栏重构为 `Lyrics & Copy` ｜ `Overlays`（绝对定位零尺寸抖动角标）｜ `Stage & FX` ｜ `Source`；
  - `Stage & FX` 整合为「舞台画面」+「`Entry & Cue` 切入与衔接」4 合 1 LED 手风琴卡片；`Track Details` 与 `1:1 COVER` 归位至 `Source`；
  - 移除 `.workbench-surface::before/::after` 固定假底座（消除 2D 双层与滚动露底 bug），补齐 `WorkbenchBackdrop` 滚动监听，并将主台、双副机及新增面板统一至亮色磨砂颗粒噪点材质。

---

## 7. 后续

- YouTube 传 URL 获取文件的专用接口仍是独立需求，现有仓库仅做过比较，人机验证问题尚未解决。
- SSE 已验证实时更新和重连快照，200 毫秒延迟目标还未单独测量。
