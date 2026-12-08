# 独立复审记录（2026-12-08）

本页记录独立 verifier 的只读复审结果与实施方处理。verifier 未修改仓库；其结论为**有条件通过**，未发现新增高严重度问题，未发现凭据、标准原件或审核包越界泄漏。

## 复审范围

- 仓库 HEAD（复审时 `198c5b9`）上的 `docs/AUDIT-REMEDIATION.md` 所列 R-01 至 R-14。
- `exports/schematic-audit-20261208.zip` 的成员计数、`MANIFEST.json` 与包外快照说明。
- 修复后的 `vp run test` / `vp run check` / `vp run verify:client` / `vp run smoke:install` / `vp run smoke:package` 记录。
- T01–T18 计数与 `PASS` 边界未被扩大。

## 复审发现与处理

| 严重度 | 复审发现                                                                                                              | 处理                                                                                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 中     | `CHECKPOINT-CI.md` 把运行 `47523677980` 的平台归因写成仅 windows；`gh api` 显示 ubuntu 与 windows 两个 job 均 failure | 已改为 `failure（ubuntu 与 windows）`                                                                                       |
| 中     | 工作树存在未跟踪的 `exports/README.md` 时，`vp run check` 报格式问题，导致“582 个文件格式合格”的声明不能直接复现      | 已格式化该说明；复跑 `vp run check` 为 **584 个文件格式合格、276 个文件无 lint 告警**。`exports/` 仍不在审核包与 git 跟踪中 |
| 低     | “完整运行台账”实际只列 17 条，GitHub 总运行数更多                                                                     | 改为“已观察运行台账（17 条；只列本轮引用并复核的运行，不是全部 95 次运行历史）”                                             |
| 低     | `ci-run-index.test.mjs` 只扫描 `docs/*.md` 顶层                                                                       | 已改为递归扫描 `docs/**/*.md`；当前仍只有同一组 17 个运行号，测试通过                                                       |
| 低     | 修复记录写“12 个修复提交均 G”，复审时已是 15 个                                                                       | 删去固定计数，改为“修复提交（见提交映射）均 G”                                                                              |
| 低     | 对象库核对写 2,611 个 blob，复审时当前 HEAD 为 2,656 个                                                               | 标注扫描于基线 `656ea6f`，并说明当前计数变化不改变“914 B blob 为 0”的结论                                                   |
| 低     | `RUNNER-DEPLOYMENT.md` 正文说 systemd 用 0700，示例仍写 0750                                                          | 示例改为 `RuntimeDirectoryMode=0700`                                                                                        |
| 低     | `DELIVERY-HANDOFF.md` 把 462,632 字节包写成“当前”                                                                     | 改为“当时 462,632 字节包”                                                                                                   |
| 低     | 包台账的 `f234ee4` 测量未归档 tarball/stdout                                                                          | 台账补上 `package scope smoke OK: 97 members, 494774 bytes` 原文，并标明未归档 tarball                                      |
| 低     | 包台账把提交时间 00:40 的 `e5235d8` 排在 00:56 的 `4a64ed2` 之后                                                      | 已按提交时间调整行序                                                                                                        |

## 复核确认（2026-12-08）

verifier 在修复后再次确认：

- `CHECKPOINT-CI.md` 的运行 `47523677980` 已标为 `failure（ubuntu 与 windows）`。
- 复审时 HEAD `18a7cec` 的 `vp run check` 退出码 0，输出为 584 个文件格式合格、276 个文件无 lint 告警。
- `exports/schematic-audit-20261208.zip` 为 823 个文件；`MANIFEST.json` 为 `tracked_files:820 / metadata_files:3 / files:823`；SHA-256 `4d2f0aab34d7651fc0100632b47c57fdd397468d3191b974a99886277a85d9c3` 与同名 `.sha256` 一致。

verifier 确认的是 `18a7cec` 的包（`4d2f0aab…`）。其后只追加本页确认记录与提交映射，成员计数与 `MANIFEST` 字段不变；最终重出包的 SHA-256 以 `exports/README.md` 为准。该确认只覆盖上述三项；全量测试、真实后端/Reader/安装仍按本文“未验证”边界处理。

## 未验证 / 边界

- verifier 未独立复跑 `vp run smoke:package`：实施方记录输出 `package scope smoke OK: 97 members, 494774 bytes`，但 tarball 与 stdout 未归档。
- verifier 未独立复跑全量 `vp run test`：实施方记录 1,594/1,594；本页不把该数字写成 verifier 的独立运行。
- CI 运行 `47816742613`/`47816904184` 的失败步骤摘要已读（许可记录断言未同步），未做完整日志审计。
- 复审是独立只读复核，不重跑真实后端、Reader、安装或 Web 交互，不替代标准许可、技术签署或发布授权。
