# 包体台账

本页记录 `vp pm pack` / `vp run smoke:package` 的尺寸与摘要。历史值不改写，也不代表当前 HEAD；新测量在末行追加，引用包体时以本页对应提交的行为准。

| 日期       | 提交      | 场景                                                    | 成员 | 字节    | 摘要 / 来源                                                                            |
| ---------- | --------- | ------------------------------------------------------- | ---- | ------- | -------------------------------------------------------------------------------------- |
| 2026-12-06 | `4cbb0a3` | 第 224 轮 `vp pm pack` + 独立验包器，未安装             | 87   | 458,345 | `ebb39a80…`（文档记录，未复跑）                                                        |
| 2026-12-06 | `75b0bab` | 第 257 轮隔离 profile 安装，五项检查通过                | 87   | 458,540 | `65a523c8…`（[安装回执](evidence/installed-current-2026-12-06/manifest.json)）         |
| 2026-12-07 | `bb9b7f1` | 新增可选执行模块后 `smoke:package`                      | 88   | 461,991 | 文档记录，未归档 tarball                                                               |
| 2026-12-07 | `e5235d8` | 可选执行候选隔离 profile 安装，五项检查通过             | 88   | 462,039 | `7dbce96f…`（[安装回执](evidence/installed-execution-2026-12-06/install-result.json)） |
| 2026-12-07 | `4a64ed2` | 清理沙箱 wrapper 环境后 `smoke:package`                 | 88   | 462,064 | 文档记录；与 `FEATURE-MATRIX` 旧行同值                                                 |
| 2026-12-07 | `7ed9770` | 沙箱加固后 `smoke:package`；`4783743` 记录装入 agent.ts | 88   | 462,632 | 文档记录，未归档 tarball                                                               |
| 2026-12-07 | `886121a` | 独立 runner 接入后 `smoke:package`                      | 97   | 493,522 | 文档记录，未归档 tarball                                                               |
| 2026-12-08 | `656ea6f` | 审计基线现场重跑 `vp run smoke:package`                 | 97   | 493,926 | 本次实测；输出 `package scope smoke OK: 97 members, 493926 bytes`；未归档 tarball      |
| 2026-12-08 | `f234ee4` | 审计修复后现场重跑 `vp run smoke:package`               | 97   | 494,774 | 本次实测；输出 `package scope smoke OK: 97 members, 494774 bytes`；未归档 tarball      |

## 口径

- `成员` 是 `smoke:package` 报告的 tarball 普通成员数；`字节` 是 `.tgz` 归档字节。
- 同一提交可能有多次打包（例如安装回执与 `smoke:package` 分别构建），摘要以对应回执/记录为准。
- `dist/client.js`、`src/**` 或包内文档变化都会改变包体；不能把旧摘要或旧字节引用为当前包。
- 2026-12-08 实测输出：修复前 `package scope smoke OK: 97 members, 493926 bytes`（`656ea6f`）；修复后 `package scope smoke OK: 97 members, 494774 bytes`（`f234ee4`）。两者都未归档 tarball stdout，只有本页记录。
- 本页只记录包体，不代表安装、工作台加载、运行时放行或发布许可。
