# Reader 真实照片 run2 记录

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash`（`options.config`，未指定 reasoning_effort）。
- 输入：`docs/evidence/reader-photo/input.png`（500×350，SHA-256 `6d10b53f779ebc7c5d4955033041d270ea6073c668fab84c3d5f4c06dabd81e5`），经 `options.image_paths:["reader-photo/input.png"]` 提交。
- 调用：`schematic` action `reader`，`options.maxImages:1`；未用 base64，未上传附件，未改图片。
- 耗时：未精确计时；本地选项校验即时失败（<1 s），未创建作业、未派发模型。
- 输入/输出 token：未提供（没有模型请求，回执无 usage 字段）。
- 原始返回：`{"ok":false,"error":{"code":"INVALID_REQUEST","message":"unknown option: image_paths"}}`，已原样写入 result.json。
- 失败原因：运行中的 Host 加载的插件仍是旧版——运行时副本 `/root/.dsh/profiles/web/node_modules/dsh-electronic-schematic` 中没有 `image_paths`，该功能到提交 1156013（2026-12-02 00:02）才进入仓库；旧 `actionOptions` 白名单不含该键，直接拒绝。
- 模型给出的不确定性：未提供——模型未被调用，没有 IR。
- 看到的 vs 猜的：没有 Reader 输出可区分；本次没有产出任何连接或网表结论。
- 补充缺陷：仓库最新 `src/host/reader.js` 的 `collectImages` 在 `const encoded = []` 之前执行 `encoded.push(...)`，隔离调用实测 `ReferenceError: Cannot access 'encoded' before initialization`；只重载 Host 仍会失败，需先修正（现有测试只覆盖 `readSampleImages`）。
- 处置：未重启 Host、未安装新版插件、未提交 git；本次失败不作为 Reader 视觉能力结论。
