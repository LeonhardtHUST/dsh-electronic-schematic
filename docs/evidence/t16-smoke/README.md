# T16 试跑：真实 DSH 会话的单轮用量投影

本目录记录一次**单轮**真实模型请求的脱敏投影，用于验证 DSH rc.5 会话日志能被现有十轮汇总管道读取；它不是 T16 的 idle/auto/always 十轮对照，T16 仍为 `BLOCKED`。

## 观测

- 专用测试会话，DSH `0.2.2-rc.5`，路由 `dsh-opencode-go` / `deepseek-v4.1-flash` / `low`。
- 该轮请求头中的工作台工具为 `schematic_status`、`schematic_activate`；重型 `schematic` 未出现，Reader/符号/提示段标记未观察（`null`，不是 `false`）。
- provider 用量：输入（DSH 的 `totalTokens - outputTokens`，包含 20,045 个未缓存输入）20,045，缓存读取未提供（`null`），输出 132。没有把缓存读量加到输入。
- 该轮在脚本中按 `auto` 标记，因为测试会话是在工作台启用/自动激活路径下创建的；**不能**据此证明 `always` 或 `idle`。

投影文件：[projection.json](projection.json)。脚本只输出白名单字段，不保留提示文本、工具 schema、会话 ID 或附件。

## 复现

```sh
vp exec node scripts/project-dsh-token-log.mjs auto <已授权的 session.v4.jsonl.zstd>
vp exec node scripts/project-dsh-token-log.mjs auto <同一文件> --observations-only
```

第二种输出可直接交给 `scripts/summarize-token-baseline.mjs`。脚本拒绝 delegated/seeded、截断、乱序、重试缺口和用量自相矛盾的日志，错误只返回固定码。`request/header` 是宿主快照，不证明 provider 最终收到的工具投影；真实十轮对照仍需在每组启动时用隔离 `DSH_HOME` 与 `--patch` 固定 `off`/`auto`/`always`，不能通过同一运行中的 profile 切换，也不重启当前 GUI。

## 与 T16 的差距

三组各十轮、请求级工具/提示可见性、缓存字段和跨模式差值均未取得。现有单轮试跑只证明日志投影可工作；T16 状态不变。
