# MRV-02 当前版本评审与云协作推进建议

截至 **2026-12-31（`origin/main` `dab95df`）**，Phase 0 本地可靠性修复、5 阶段结构优化（测试 `e2e` 分层、React FX 草稿与 IN/OUT 拖动渲染性能优化、前端 `SequenceTape`/`App`/`harmony` 拆分、后端 `api/routers/agent.py` 与 `backend/pipeline_prepare.py` 解耦）均已合入并推送。**云端多人协作方案目前仍处于设计储备阶段，尚未部署云服务。**

## Phase 0 本地版更新

下文保留评审时的复现记录。修复后的本地工作台使用以下约定，云协作部分仍是草案。

- [保存队列](../web/src/state/usePlaylistPersistence.ts)与[后台刷新](../web/src/state/usePlaylistSync.ts)共用队列。保存差量包含改动前的字段值，互不重叠的字段可合并。同一字段发生冲突时，后端返回 409，前端保留草稿。遇到冲突请先复制自己的修改，再刷新核对。旧客户端未提交基准值时仍按旧协议处理。
- [项目与曲目身份](../backend/playlist_service.py)用于后台任务提交。重排后跟随曲目，切项目、删曲或换源后拒绝过期写入。片段使用 clip_id，收回单片段时由 main_clip_id 保留身份，旧歌单加载时自动兼容。
- [智能排序](../web/src/state/useMusicAgent.ts)与手动排序同步迁移选择和候选缓存。过期建议需要重新生成。曲风分析只合并目标曲目的 music_profile。歌词选项见 [README](../README.md#本地-ai-配置与歌词隐私)。
- [工作台入口](../web/src/state/useStudioStore.tsx)保留原接口。保存、刷新、历史、剪辑、歌词、节拍、搜索、媒体任务、AI 和服务设置分别维护，避免把其他功能直接接入主文件。
- [回归测试](../tests/test_editor_integrity.py)覆盖编辑期间分析、同名曲目重排、素材替换、复制项目、保存冲突、歌词与共享素材保护。浏览器测试同时覆盖智能排序、工作台和音视频交接。

**本轮验证**　分组运行并按用例 ID 核对，278 项全部通过，包含 11 项慢速渲染用例。前端生产构建和类型同步检查通过。当前歌单 13 处交接各抽取 7 帧，生成 91 帧对照图。测试使用模拟 AI 响应验证写入时序，未评估外部模型的推荐质量。

## 产品判断

最值得保留的体验是每首歌有独立的推荐理由、歌词、片段和视觉设计，最后还能听到它与前后曲目的交接。朋友各自完成一首歌，由主理人串成一场放映，正好沿用 Track Edit 与 Sequence Edit 的分工。优先验证三个人能否各交一首歌、一起看完一个版本。暂缓多人同时拖同一条时间线。

| 现有能力 | 可沿用部分 | 限制 |
|---|---|---|
| 项目与存储 | Pydantic 模型、类型生成、稳定的 song_id、临时文件替换、字段差量保存 | 活动项目与目录仍是进程级状态。原子替换能防文件写一半，不能解决旧内容覆盖 |
| 制作与交接 | 多片段、重叠、独立音画交接、预览和导出共享 Remotion 逻辑 | 预渲染的音频、媒体文件、字体也要与项目版本一起固定 |
| AI 辅助 | 推荐结果可预览，排序有本地算法兜底，舞台建议有约束 | 当前曲风判断依据是元数据、节拍调性与可选歌词，未直接读取波形辨别曲风。建议标注推断依据并允许修正 |
| 工作台 | 已有差量计算、历史记录、候选缓存、定向 `memo` 与 IN/OUT 局部拖动优化 | `useStudioStore.tsx` 已拆至 452 行装配层 + 22 个领域 Hook；`SequenceTape` 与后端 `pipeline`/`agent` 已解耦，可在此基础上推进 Phase 1 云房间 |

## 本地版优先处理（修复前）

### 1. 旧分析结果覆盖新编辑，已复现

在临时目录创建 A、B 两首歌。调用 api/routers/sources.py 的 analyze_song_api，在模拟模型返回前用 playlist_service.patch_song 将 B 改名。读回确认修改成功，待 A 完成后 B 变回旧名。问题位于 377–394 行。前端 useStudioStore.tsx 的 analyzeActiveSongMusicProfile 还会按请求开始时的下标更新结果。

- 模型调用前记录项目 ID、曲目 ID、分析依赖与原 profile。模型运行期间释放锁。
- 返回后在锁内重读，项目或目标已改变则丢弃过期结果。只合并 music_profile，保留其他字段。前端按相同 ID 接收，避免二次提交过期值。
- 回归覆盖重排、删歌、同歌换源、切换项目、另一首歌已保存，以及两个分析请求逆序返回。

### 2. 曲目位置、内容身份与编辑对象混用

backend/playlist_service.py 的 make_song_key / resolve_song_index 使用来源、歌名、歌手和下标。最小验证中，两行内容完全相同但 ID 分别为 a、b，交换顺序后用 a 的旧位置和 key 查找，实际返回 b。api/routers/download.py 多条队列入口仍传递这种 key。

建议把项目与曲目 ID 用于确认写入对象，来源版本用于判断结果是否仍适用，下标仅用于显示。媒体、波形、歌词和节拍请求需逐步迁移。AI 排序返回基准顺序和目标 ID 序列，顺序过期要求重新生成。手动排序与智能排序共用一个提交入口，统一迁移焦点、候选列表、查询词与加载状态。当前手动路径调用 candidateStore.remap，智能排序路径缺少该步骤。

### 3. 歌词上下文缺失，已复现

backend/lyrics.py 生成 orig、trans，backend/music_analyzer.py 的 _read_lyrics_excerpt 只取 text、translation。临时构造一行标准双语数据得到空字符串。建议共用解析函数，测试直接使用歌词生产端的结构。启用外部模型时说明哪些内容会发出，允许关闭歌词传输。

### 4. 提交与构建边界

根目录 agent_config.json 含非空 api_key，当前未跟踪且未被忽略。提交前将其排除，提供空值示例。构建镜像使用明确复制清单，排除凭据、Cookie、用户媒体、项目备份及本机依赖。playlist.json 已被 Git 跟踪，更新时单独审阅。没有证据表明密钥已公开。

另一个可预防的数据风险在 backend/playlist_service.py 的 _delete_unreferenced_media。其他项目读取异常时直接跳过，后续仍可删除候选文件。若无法完整核对引用，建议保留文件并记录待检查项目，测试损坏的项目 JSON 与共享素材组合。

## 对原方案的具体调整

### 权限与隔离

1. 保留链接加昵称。邀请链接换取服务端会话，昵称仅展示。区分房主、编辑、观看，邀请可撤销。房间列表只列已加入房间。第一版建议由房主决定最终排序、导出和放映控制。
2. server.py 当前统一注册所有本地路由及静态封面，api/access.py 的现有访问检查面向 HTTP。云端独立注册允许的路由，对 WebSocket 握手、事件、媒体 Range、成片逐项验证成员资格和操作权限。禁用全局配置、登录凭据管理与本机工具入口。
3. 云端模式缺数据库时启动失败，避免回退到本地工作区。单机模式照旧。房间内使用资产 ID，后端解析到受控目录。不要接受客户端提交的绝对路径、任务状态或推荐人身份。
4. 统一方案中的 /data/rooms 和 /data/media 挂载约定，包含 overlays。新增房间和放映页的直接访问与刷新测试，当前 server.py 只有根路径提供 SPA 入口。

### 存储与并发

- 保留单机 JSON。提取读快照、修改曲目、重排、提交任务产物四个操作，由本地与数据库分别实现。避免通过修改全局 settings 切换房间。
- 导入同一份歌单到两个房间要成功。原方案 songs.id 是全局主键，复制项目可能保留相同 ID。用房间与曲目复合键，或导入时映射新 ID。任务归属也要受房间约束。
- 曲目内容版本、增删排序版本、全局设置版本各自校验。另设房间事件序号供重连补齐，不能用它拒绝其他曲目的编辑。版本、作者和位置以服务端列为准，避免在 JSONB 中重复维护。
- 409 保留本地草稿、基准和远端值。不同字段可三方合并，同一字段要求选择。clips 目前是数组，第一版整体判冲突。每个片段有稳定 ID 后再考虑细粒度合并。
- web/src/state/historyStore.ts 保存整单快照。云端撤销只逆转本人上一步涉及的字段，并再次校验版本。断线后按事件序号补齐或重取快照，保留未提交草稿，忽略重复和过时事件。

### 媒体任务与导出

- 去重至少区分房间、曲目、任务类型、输入版本与参数。同一首歌的下载和歌词分析不能被当成同一个任务。换源后晚到的结果不得覆盖新素材。
- 先用单台机器与 PostgreSQL。任务需有领取期限、重试上限、取消和过期回收，产物先写临时位置再发布。进程内广播只适用于共享同一进程的连接，拆分工作进程后需有跨进程通知。
- backend/remotion_runner.py 已生成 props 快照，但 public 目录链接到共享媒体，并通过 Node 调用 render.mjs。运行镜像需包含 Node、渲染依赖与字体。按导出任务固定素材版本和可见目录，保留渲染引用直到结束。
- 服务器规格和并发数是待测假设。用真实目标片长、1080p60、双轨重叠与重特效测峰值内存、临时盘、导出耗时及多人拖动延迟。设置房间容量、任务额度和留存规则，验证数据库与媒体联合恢复。

### 一起看

先同步固定 render_id 的 MP4。服务端保存片源版本、播放状态、基准媒体时间、服务器时间与递增控制序号。晚加入者取当前快照，客户端估算时钟差，忽略旧指令并避免程序触发的 seek 再广播。测试自动播放受限、缓冲、断线、回拖和切换片源。

LIVE SEQUENCE 后续使用固定的项目快照及素材清单。编辑期间出现新版本时由主持人明确切换。尤其要测试前一首歌被剪短时，各端仍在同一曲目的同一位置。原文 0.35 秒可作为纠偏阈值，0.5 秒同步目标应在指定网络条件下以实测播放位置验收。

## 建议验收顺序

| 阶段 | 能交付的体验 | 必须验证 |
|---|---|---|
| 0 本地可靠性 | 边编辑边分析 | 上述复现全部通过，失败的编辑器回归用例已分类 |
| 1 私密房间 | 三人各编一首，刷新后可恢复 | 不同歌均保存，同歌冲突保草稿，跨房访问被拒，重复导入可用 |
| 2 协作制作 | 在线提示、任务进度、房主定稿 | 断线重连、撤销不影响别人、旧任务失效、重启恢复 |
| 3 成片放映 | 同看一个导出版本 | 中途加入、暂停回拖、重连、新导出不会自动换片 |
| 4 实时放映 | 未导出也能一起审片 | 版本一致、音画交接独立、回拖重播、低配客户端可回退 MP4 |

## 验证记录（修复前）

- 在临时歌单上模拟两页从同一基准修改同一首歌的标题，按当前 executeSave 的请求形状发送差量。两次返回 ok，最终只保留第二次标题。api/routers/playlist.py 支持可选 expected_revision，但 web/src/state/useStudioStore.tsx 第 958 行没有传。当前差量能保留其他字段，无法识别同字段冲突。单机可从基准值核对开始，保留不同字段自动合并能力。
- 类型同步检查、前端构建均通过。构建写到临时目录，存在大于 500 kB 的分包提示。原仓库 pytest 的 not slow 选择器包含浏览器 E2E，与 README 快速测试注释不一致。
- 对照 0bf46fb 的独立临时副本，按钮按压样式与多片段特效的两条断言在两版均失败。不能将它们直接归因于未提交改动。
- 纯音频测试在 1440 × 900 下采用 1.202 秒左右的素材，OUT 位于 1 秒。tests/test_audio_only_waveform.py 第 290–296 行点击 85% 位置时，实测命中 OUT 手柄而非轨道。仅在临时副本改点 75% 后完整用例通过。正式修复建议选取不与手柄重叠的坐标，并单独测试手柄拖动。

### 浏览器回归清单

运行 `.venv/bin/pytest -q -m "not slow" --tb=short`，229 通过、24 失败、11 未选中。两条警告来自 pypinyin 的弃用提示。以下为失败用例在测试文件中的调用行，未逐项确认根因。优先核对保存重试、切换、撤销和控件可达性，再按设计规范核对色值和尺寸。未执行完整视频导出、双客户端云端联调或 VPS 压测。

| 用例 | 调用位置 |
|---|---|
| `test_audio_only_waveform_playback_and_trim_e2e` | [test_audio_only_waveform.py L296](../tests/test_audio_only_waveform.py#L296) |
| `test_create_duplicate_and_switch_video_projects` | [test_frontend_e2e.py L603](../tests/test_frontend_e2e.py#L603) |
| `test_tactile_buttons_recess_when_pressed` | [test_frontend_e2e.py L997](../tests/test_frontend_e2e.py#L997) |
| `test_workstation_moves_without_a_toggle` | [test_frontend_e2e.py L1184](../tests/test_frontend_e2e.py#L1184) |
| `test_workbench_backdrop_tracks_chassis_position[light]` | [test_frontend_e2e.py L1237](../tests/test_frontend_e2e.py#L1237) |
| `test_3d_workstation_disables_sequence_preview_backdrop_blur[True]` | [test_frontend_e2e.py L1500](../tests/test_frontend_e2e.py#L1500) |
| `test_3d_workstation_orbits_and_edits_the_existing_project[light-True]` | [test_frontend_e2e.py L1615](../tests/test_frontend_e2e.py#L1615) |
| `test_3d_workstation_orbits_and_edits_the_existing_project[dark-True]` | [test_frontend_e2e.py L1615](../tests/test_frontend_e2e.py#L1615) |
| `test_multiclip_fx_overrides_stay_independent` | [test_frontend_e2e.py L2051](../tests/test_frontend_e2e.py#L2051) |
| `test_stage_fx_status_tags_use_the_current_theme_material` | [test_frontend_e2e.py L2181](../tests/test_frontend_e2e.py#L2181) |
| `test_fx_companion_keeps_live_drafts_and_applies_presets` | [test_frontend_e2e.py L2217](../tests/test_frontend_e2e.py#L2217) |
| `test_source_matrix_stage_fx_modals_and_escape` | [test_frontend_e2e.py L3528](../tests/test_frontend_e2e.py#L3528) |
| `test_save_failure_preservation_and_retry_flows` | [test_frontend_e2e.py L3648](../tests/test_frontend_e2e.py#L3648) |
| `test_narrow_topbar_keeps_project_and_output_controls_separate` | [test_frontend_e2e.py L3885](../tests/test_frontend_e2e.py#L3885) |
| `test_studio_export_cancel_controlled_api_flows` | [test_frontend_e2e.py L4014](../tests/test_frontend_e2e.py#L4014) |
| `test_multi_viewport_layout_and_long_log_operability` | [test_frontend_e2e.py L4244](../tests/test_frontend_e2e.py#L4244) |
| `test_monitor_headers_align_with_inspector_in_both_edit_modes` | [test_frontend_e2e.py L5174](../tests/test_frontend_e2e.py#L5174) |
| `test_sequence_editor_edits_copy_for_rack_selection` | [test_frontend_e2e.py L5291](../tests/test_frontend_e2e.py#L5291) |
| `test_hud_companion_tri_deck_and_live_preview` | [test_frontend_e2e.py L5627](../tests/test_frontend_e2e.py#L5627) |
| `test_lyric_glow_transition_can_be_selected_and_timed_in_fx_companion` | [test_frontend_e2e.py L5751](../tests/test_frontend_e2e.py#L5751) |
| `test_cover_mv_backdrop_and_visual_stage_save` | [test_frontend_e2e.py L5918](../tests/test_frontend_e2e.py#L5918) |
| `test_metadata_save_commits_visual_transition_fx_and_hud_drafts` | [test_frontend_e2e.py L6014](../tests/test_frontend_e2e.py#L6014) |
| `test_multiclip_explicit_fx_scope_switch_and_reset` | [test_frontend_e2e.py L6099](../tests/test_frontend_e2e.py#L6099) |
| `test_companion_undo_redo_covers_fx_hud_drafts_apply_and_intro` | [test_frontend_e2e.py L6229](../tests/test_frontend_e2e.py#L6229) |
