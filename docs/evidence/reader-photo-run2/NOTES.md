# Reader 真实照片 run2 记录

## 第一次尝试（旧版插件）

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`（`options.config`，未指定 reasoning_effort）。
- 输入：`docs/evidence/reader-photo/input.png`（500×350，SHA-256 `6d10b53f779ebc7c5d4955033041d270ea6073c668fab84c3d5f4c06dabd81e5`），经 `options.image_paths:["reader-photo/input.png"]` 提交。
- 调用：`schematic` action `reader`，`options.maxImages:1`；未用 base64，未上传附件，未改图片。
- 耗时：未精确计时；本地选项校验即时失败（<1 s），未创建作业、未派发模型。
- 输入/输出 token：未提供（没有模型请求，回执无 usage 字段）。
- 原始返回：`{"ok":false,"error":{"code":"INVALID_REQUEST","message":"unknown option: image_paths"}}`，已原样写入 result.json。
- 失败原因：运行中的 Host 加载的插件仍是旧版——运行时副本 `/root/.dsh/profiles/web/node_modules/dsh-electronic-schematic` 中没有 `image_paths`，该功能到提交 1156013（2026-12-02 00:02）才进入仓库；旧 `actionOptions` 白名单不含该键，直接拒绝。
- 模型给出的不确定性：未提供——模型未被调用，没有 IR。
- 看到的 vs 猜的：没有 Reader 输出可区分；本次没有产出任何连接或网表结论。
- 补充缺陷（当时）：仓库 1156013 的 `collectImages` 在 `const encoded = []` 之前执行 `encoded.push(...)`，隔离调用实测 `ReferenceError: Cannot access 'encoded' before initialization`；该缺陷已由 0d05378（00:23）修正，但运行中的 Host 未随之更新。
- 处置：未重启 Host、未安装新版插件、未提交 git；本次失败不作为 Reader 视觉能力结论。

## 第二次尝试（插件 disable→enable 后，2026-12-02 00:32）

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`；同样 `image_paths:["reader-photo/input.png"]`、`maxImages:1`。
- 耗时与 token：本地选项校验即时失败（<1 s），未创建作业、未派发模型；token 未提供（无 usage）。
- 原始返回（已覆盖写入 result.json）：`{"ok":false,"error":{"code":"INVALID_REQUEST","message":"unknown option: image_paths"}}`。
- 模型不确定性：未提供——模型未被调用；看到的 vs 猜的：无 IR，无法判断。
- 诊断：Host 仍加载 2026-12-01 23:15 展开的旧包（`package.json` 指向 `.dsh-install/dsh-electronic-schematic-0.1.0-ef8a6a1e9e45.tgz`，副本 `src/host/reader.js` 无 `image_paths`，mtime 23:15）；disable→enable 只重载入口、未替换文件，需重新打包安装或改为从工作区源码加载。
- 处置：未用 base64、未改图、未执行 SPICE、未提交 git。

## 第二次运行（模块重载后，2026-12-02 00:36）

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`；`image_paths:["reader-photo/input.png"]`、`maxImages:1`；未用 base64、未改图、未跑 SPICE、未提交 git。
- 耗时/token：即时失败（<1 s），未创建作业、未派发模型，token 未提供；无 IR，组件数/网数与「看到/猜的」均不适用。
- 根因：新安装包未含 `docs/evidence/`（`package.json` 的 `files` 无该目录），而 `reader.js` 的 `SAMPLE_ROOT` 仍指向包内 `docs/evidence/`；`realpathSync(SAMPLE_ROOT)` 抛 ENOENT，被 `operations.errorCode` 映射成 CORE_ERROR，错误信息误导。
- 复现：对安装副本执行 `readSampleImages(['reader-photo/input.png'])` → `ENOENT: lstat '…/dsh-electronic-schematic/docs/evidence'`；工作区源码内该文件存在，读取逻辑本身可用。
- 建议：发布 `files` 加入 `docs/evidence`（或让样本根指向工作区并做真实路径校验），并给 `realpathSync` 加 try/catch 明确报「样本目录缺失」。
- 原始返回（result.json 已同步为本次回执）：`{"ok":false,"error":{"code":"CORE_ERROR","message":"a required specification file is missing"}}`

## 第三次运行（样本目录修复后，2026-12-02 00:43）

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`；`image_paths:["reader-photo/input.png"]`、`maxImages:1`；未用 base64、未改图、未跑 SPICE、未提交 git。
- 耗时/token：即时失败（<1 s），未创建作业、未派发模型，token 未提供；无 IR，组件数/网数与「看到/猜的」不适用。
- 原始返回（result.json 已同步）：`{"ok":false,"error":{"code":"INVALID_REQUEST","message":"no docs/evidence sample directory is available"}}`
- 根因：安装副本仍无 `docs/evidence`（`docs/` 只有 `DETAIL.md` 与 `standards-audit/`）；新回退取 `process.cwd()` 而非 session/工作区，Host 进程 cwd 不是本仓库，两个候选根都不存在。
- 证据：`SAMPLE_ROOTS = [包内 docs/evidence/, process.cwd()/docs/evidence/]`，`sampleRoot()` 对两者 `realpathSync` 均失败后抛此错；工作区 `/mnt/d/projects/github/dsh-electronic-schematic/docs/evidence/reader-photo/input.png` 存在且可读。
- 建议：回退改用 Host Context 的工作目录或显式配置（勿用 `process.cwd()`），或把 `docs/evidence` 打进发布包。

## 第四次运行（显式样本根，2026-12-02 00:51）

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`；`image_paths:["reader-photo/input.png"]`、`sample_root:"/mnt/d/projects/github/dsh-electronic-schematic/docs/evidence"`、`maxImages:1`；未用 base64、未改图、未跑 SPICE、未提交 git。
- 耗时/token：即时失败（<1 s），未创建作业、未派发模型，token 未提供；无 IR。
- 原始返回（result.json 已同步）：`{"ok":false,"error":{"code":"INVALID_REQUEST","message":"unknown option: sample_root"}}`
- 根因：`reader.js` 已支持 `options.sample_root`（`collectImages` 会传入），但 `operations.reader` 的 `actionOptions` 白名单仍是 `config/goal/images/image_paths/maxImages`，未加 `sample_root`，参数校验阶段即拒绝；`role` 分支会传 `sample_root`/`image_paths`，其白名单同样缺这两项。
- 修复：在 `operations.reader` 白名单加 `sample_root`（`role` 白名单同步补 `image_paths`、`sample_root`），重装重载后即可用显式样本根。

## 第五次运行（白名单修复后，2026-12-02 01:03–01:37）

- provider/model：`dsh-opencode-go` / `deepseek-v4.1-flash`，`reasoning_effort=max`；`stop_reason=completed`，`route_authorization=parent_route`。
- 耗时：33 分 51 秒（17:03:44.558Z → 17:37:35.974Z）。
- token：输出 125,164（59 条 assistant 消息全部上报，`usage.source=child_assistant_messages`）；输入 token 未提供。
- 结果：4 组件（TERM_TL/TC/BL/BC）、4 网 + W7 独立组、7 条线、2 处交叉（X1/X2 均 ambiguous）、8 条 uncertainty；schema 与 topology 校验通过，`safe_for_full_netlist=false`，网表/SPICE 应继续拒绝。
- 模型声明的不确定性：X1（虚线四段与 W2 是分离墨迹，间隙 8/11 px，是否电气连接取决于 W7 角色）；X2（第 5 段短划与 W5 合并成一连通块，有接触但电气状态未知）；四个环的器件身份（分类 0.4，H1/H2/H3=0.4/0.4/0.2）；环内是否单一节点（若分离则 4 网变 6 网）；W7 电气角色（导体置信度仅 0.2）；数字 3/5 含义；裁剪边界外延续。
- 同一自动化会话的复查（看到的 / 猜的 / 无法判定；非独立人工标注）：
  1. 看到：四个空心环、六条实线、一条虚线、数字 3/5；W1–LOOP_TL、W2–LOOP_TC–W3、W4–LOOP_BL、W5–LOOP_BC–W6 各为同一 8 连通墨迹块（有 bbox/像素数），这些墨迹连接是直接观测。
  2. 看到：X1 处虚线四段与 W2 墨迹不接触；X2 处第 5 段短划与 W5 墨迹合并——"接触/不接触"有像素证据。
  3. 猜的：把每个环当作"单一导电节点"才得到 4 个网；若环内实为两个分离触点，N_TOP_RIGHT、N_BOT_RIGHT 会各拆两个网（4→6），模型已列为 uncertainty。
  4. 猜的：`connector.terminal` 只是占位分类（0.4），图上无器件本体/位号/数值；开关触点假设 H1 也只是 0.4，不能据此合并网络。
  5. 无法判定：X1/X2 的电气状态；"接触"≠"连接"，W7 是虚线且角色未知，保留 ambiguous 正确。
  6. 数字 3/5 与导线间隙 19 px/4 px、无墨迹接触，只记 candidate_label 未入网——正确；若为网标，命名需改。
- 备注：子会话自述用本地 PNG 解码/连通域/像素剖面分析（继承本机工具，非盲读），"看到"的像素证据来自这些分析；落盘时仅将回执 JSON 压缩为单行，字段值未改。

## 五次尝试的共同结论（2026-12-02 01:07）

前四次失败都不是模型或图片问题，而是**运行中的 Host 仍加载旧模块**：安装副本已包含 `image_paths`/`sample_root`，但 DSH 进程对同一路径的 ESM 模块有进程内缓存，`plugin_manager` 的 disable→enable 只重建 Cordis 树、不会重新导入磁盘上的新文件。

- 需要一次**服务器重启**才能让新模块生效；重启后用同一条 options 调用即可。
- 已具备的条件：安装副本 `src/host/reader.js`、`src/host/operations.js` 都含样本根支持（`grep -c sample_root` = 3），回归 7 项通过，`image_paths` 校验只允许 `docs/evidence/` 下的 png/jpeg/webp。
- 未发生的事：没有任何模型调用，因此**没有** Reader 视觉能力的结论，也没有 token 用量。

## 更正（2026-12-02 01:37）

上节写于第五次运行进行中，其结论已被推翻：同一条 `sample_root` 调用在 01:02 的重装+重载后成功派发模型并返回 IR（4 组件/4 网/2 处 ambiguous，见「第五次运行」一节与 result.json）。

- 前四次失败是逐轮缺件：安装包缺 `docs/evidence`（CORE_ERROR）→ 回退用 `process.cwd()` 而非工作区（INVALID_REQUEST）→ `sample_root` 未进 reader 白名单（unknown option）。
- 重载确实生效：00:36 的 CORE_ERROR 已证明新代码被加载，因此不是 ESM 模块缓存，也不需要重启服务器；缺的是代码/包内容本身。
- 本文件与 [result.json](result.json) 为第五次的真实回执；前四次的失败记录保留在上面各节。

## 迁移后复验（2026-12-02）

- 成功回执在 Web 的原专用会话及迁移后的工作区均已找到，未重复派发。落库 JSON 只对 `data.job.id`、`data.ir.provenance.reader.job_id`、`data.ir.document_id` 使用本地样本代号，并重新排版；未改元件、网、观测、不确定性、路由或用量。脱敏前落盘文件 SHA-256：`4dfa92450ebecedb671cb05bb19108d53cbb98bf6175abeeaa2d2b3e686e60f9`。
- 原样本 SHA-256 与回执一致，schema 和生命周期复算均通过；四个 `connector.terminal` 分别只有一个已观察端子，身份仍未经确认。W7 不计作第五个正式网。
- 对照照片可区分环状墨迹、实线和中间虚线，但不能据此判定环的电气角色，也不能把虚线与实线墨迹接触等同电气连接。此为助手复查，不是独立人工盲标，无须也不得替用户提交连接决议。
- 原渲染器对该回执报 `RENDER_UNSUPPORTED`。补入仅针对临时/草稿 IR 的 Default SVG 单端子占位后，[重绘](preview.svg)保留四组原端子网标和两处 `ambiguous`；不是照片几何重建。双机械源码、两种严格预设及断言式 SPICE 网表仍拒绝；未运行仿真。[核验结果](verify.json)只代表本地重绘，不代表已安装工作台实测或独立人工确认。
- 复跑：`vp exec node docs/evidence/reader-photo-run2/verify.mjs`；加 `--preview` 输出 SVG。

## 安装包与 Host 冒烟

迁移后的 `web` profile 通过官方 CLI 替换为归档 SHA-256 `7935455b30af32a0cd729bb1f65fb3f1ada8723d1366605c6bde2b3403d8d829`，安装 5/5 校验通过。这个包只携带固定照片的公共领域副本及出处，不携带识读答案，也不再接受调用方指定 `sample_root`。重载后在同一 Host 的 Agent 工具用一个独立合成端子验证 Default SVG 成功，候选身份仍未确认；严格 SVG 对已收录类型的电阻以 `SYMBOL_UNVERIFIED` 拒绝。没有重新发送照片；该冒烟不等于真实照片 IR 在已安装页面重绘。

同一归档另经 SHA-256 校验后在临时目录解包，使用工作区锁定依赖，通过[复验脚本](verify-package.mjs)把无改写的归档 IR 送入包内 Host 的 `validate`、`render` 和 `netlist`。输出 SVG 与落盘预览逐字节一致，X1/X2 保留，网表及严格预设拒绝；随包固定照片与原输入摘要一致。[脱敏回执](package-verify.json)只证明打包后的操作层，不是运行中浏览器复验、模型重派发或人工签署。复跑时向脚本传入可信归档解包后的 `package` 目录（须能解析锁定的运行依赖）。

## 工作台交互回放

用同一份归档 IR 走[工作台回归](../../../tests/client/workbench-crossing.test.js)：校验后，两处待定点分别显示 Reader 的问题和所需补证，连接状态默认留空，确认按钮保持禁用。重绘的 SVG 与归档预览逐字节一致，断言式网表拒绝，修订号仍为 0。源码与同一归档解包后的 Client/Host 各通过 17 项；后者以 `SCHEMATIC_TEST_INSTALLED_PROFILE` 指向临时包树，用内存 Remote 回放。不涉及真实浏览器、网络请求、人工签署或对裁片的新增解释。
