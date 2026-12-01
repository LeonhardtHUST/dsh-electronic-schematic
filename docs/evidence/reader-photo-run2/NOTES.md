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

## 五次尝试的共同结论（2026-12-02 01:07）

前四次失败都不是模型或图片问题，而是**运行中的 Host 仍加载旧模块**：安装副本已包含 `image_paths`/`sample_root`，但 DSH 进程对同一路径的 ESM 模块有进程内缓存，`plugin_manager` 的 disable→enable 只重建 Cordis 树、不会重新导入磁盘上的新文件。

- 需要一次**服务器重启**才能让新模块生效；重启后用同一条 options 调用即可。
- 已具备的条件：安装副本 `src/host/reader.js`、`src/host/operations.js` 都含样本根支持（`grep -c sample_root` = 3），回归 7 项通过，`image_paths` 校验只允许 `docs/evidence/` 下的 png/jpeg/webp。
- 未发生的事：没有任何模型调用，因此**没有** Reader 视觉能力的结论，也没有 token 用量。
