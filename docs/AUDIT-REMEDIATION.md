# 审计修复记录（2026-12-08）

本页记录对独立审计（session `session-e146c286-93d7-451c-892b-c85c17d1547a`，2026-12-07）所列 R-01 至 R-14 的修复、证据与提交。修复不改变 `spec/`、归档证据字节或 T01–T18 的限定 `PASS` 状态。

## 基线

- 审计基线提交：`656ea6f`（`test(glyph): 更新许可决定断言`）；修复在同一工作树增量提交，未 push。
- 修复前全量回归：`1584/1584`（`vp run test`，2026-12-08）。
- 修复前打包：97 成员 / 493,926 字节（`vp run smoke:package`，`656ea6f`，2026-12-08）。
- 审计包：`exports/schematic-audit-20261207.zip`，816 个非目录条目 = 813 个 `git archive HEAD` 跟踪文件 + 3 个元数据文件（`MANIFEST.json`、`AUDIT-INSTRUCTIONS.md`、`TEST-MATRIX-RESULTS.md`）；旧 `MANIFEST.json` 的 `files: 815` 少计一个。
- 修复前 CI 台账停在 `47641180027`（`9c530a9`，双平台 success）；审计包内 `TEST-MATRIX-RESULTS.md` 自述 `47817459237` 双平台 success，但仓库无记录。

## 决策（审计计划 §5）

1. **CI `47817459237`**：2026-12-08 用 `gh run view` 复核为真实运行，`headSha=656ea6f`，ubuntu-latest 与 windows-latest 两个 job 均 `success`。按真实运行入台账，不再标“仅包内自述”。
2. **HMAC 回执归档**：runner secret 不在仓库，无法独立复核签名回执；保留“运行时校验通过、回执未归档”的措辞，不把人工摘要写成 HMAC 回执。
3. **socket 默认路径**：按计划改为 `${XDG_RUNTIME_DIR:-/tmp}/dsh-schematic-runner-${uid}/runner.sock`，父目录 0700 并校验属主/权限；保留 `DSH_SCHEMATIC_RUNNER_SOCKET` 显式覆盖，部署文档给迁移说明。
4. **repro 证据策略**：采用 P1 最小方案，收窄测试与文档措辞，不新增 `--replay-local` 工具、不归档重建产物。

## 修正前后对照（R-01）

两份清单曾把 `simulation.json` 记为 914 B / `a824ea06…`、`4f4f83e5…`；归档字节实际为 850 B / `bbf9fcad…`、`09072750…`。

| 文件                                                           | 旧清单值            | 实际字节            | 说明                                                  |
| -------------------------------------------------------------- | ------------------- | ------------------- | ----------------------------------------------------- |
| `docs/evidence/runner-remote-2026-12-07/simulation.json`       | 914 B / `a824ea06…` | 850 B / `bbf9fcad…` | 双方自首次提交起均为 850 B；914 B 版本不在 git 对象库 |
| `docs/evidence/plugin-local-runner-2026-12-06/simulation.json` | 914 B / `4f4f83e5…` | 850 B / `09072750…` | 同上                                                  |

对象库核对：`git cat-file --batch-all-objects` 共 2,611 个 blob，0 个 914 B 的 blob 命中上述两个 SHA-256；两份 `simulation.json` 从各自首次提交起即为 850 B。因此这是清单笔误/过期，不是证据被替换；归档证据字节未改。

## 修复项

| ID   | 严重度 | 状态           | 修复                                                                                                                    | 验证                                                                                         | 提交         |
| ---- | ------ | -------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------ |
| R-01 | 高     | 已修复         | 按归档字节重写两份清单；新增清单↔文件一致性回归                                                                         | `node --test scripts/evidence-manifest-consistency.test.mjs`；`sha256sum` 两文件             | 见 §提交映射 |
| R-02 | 高     | 已修复         | runner README 标明归档日志是同日 15:41 直连 e2e，不是 Web 尝试日志；删除无归档支撑的 `RUNNER_DENIED` 断言；同步复现索引 | `grep -rn "RUNNER_DENIED" docs/evidence docs/REPRODUCIBILITY.md` 只余无归档说明              | 见 §提交映射 |
| R-03 | 高     | 已修复（披露） | `agent-web-receipt.json` 标为 `manual-summary`；文档改为“运行时校验、回执未归档”                                        | `jq .kind docs/evidence/runner-remote-2026-12-07/agent-web-receipt.json`                     | 见 §提交映射 |
| R-04 | 中     | 已修复         | 建立 run-id↔commit↔workflow blob 台账；把 HEAD 结论改为已复核到 `656ea6f`/`47817459237`；新增台账回归                   | `node --test scripts/ci-run-index.test.mjs`；`gh run view` 逐条复核                          | 见 §提交映射 |
| R-05 | 中     | 已修复         | 复现索引逐行标注“可复算/仅现场记录”；修正边界句与 Web 行                                                                | 文档链接检查；人工逐行核对                                                                   | 见 §提交映射 |
| R-06 | 中     | 已修复（P1）   | repro 测试标题/注释改为记录一致性；文档去掉“测试重跑后端”的暗示                                                         | `node --test tests/render/mixed-gates-repro.test.js tests/render/opamp-source-repro.test.js` | 见 §提交映射 |
| R-07 | 中     | 已修复         | 新建包台账，历史尺寸标日期/提交/场景；当前包改引台账                                                                    | `vp run smoke:package`                                                                       | 见 §提交映射 |
| R-08 | 中     | 已修复（披露） | T07/T13 的宿主散列标“现场记录、无归档回执”                                                                              | 人工核对验收行                                                                               | 见 §提交映射 |
| R-09 | 低-中  | 已修复         | 审核包元数据改为 813 跟踪 + 3 元数据 = 816，并标明 TEST-MATRIX 为包外快照；重新出包                                     | `unzip -Z1` 计数；`sha256sum`                                                                | 见 §提交映射 |
| R-10 | 低     | 已修复         | 回归计数统一为实测值；签名句改为可复核的区间与抽样表述                                                                  | `vp run test`；`git verify-commit`                                                           | 见 §提交映射 |
| R-11 | 低     | 已修复         | 默认私有 socket 目录 0700；父目录属主/权限校验；保留显式路径覆盖                                                        | `node --test tests/runner/cli.test.js`                                                       | 见 §提交映射 |
| R-12 | 低     | 已修复（披露） | 文档标注 runner 只验签、fingerprint 由 Host 比对                                                                        | `grep -n "topology_fingerprint" src/runner/auth.js docs/RUNNER-DEPLOYMENT.md`                | 见 §提交映射 |
| R-13 | 低     | 已修复         | action 固定 commit SHA；增加 `concurrency`                                                                              | `vp exec node -e` YAML 解析；CI 运行                                                         | 见 §提交映射 |
| R-14 | 低     | 已修复         | 纯 grant 逻辑拆到跨平台测试；补 T17 `startCalls` 派发断言；CI 文档标注跳过范围                                          | `node --test tests/host/grant-signature.test.js tests/host/host.test.js`                     | 见 §提交映射 |

## 提交映射

在本页最后一次性回填；每个提交的主题见下。计划中的 C1（红测试）与 C2（修正清单）合并为一个已测试提交，避免把失败测试留在历史中。

| 计划  | 主题                                                   |
| ----- | ------------------------------------------------------ |
| W0    | `docs(audit): 记录审计修复基线与证据对照`              |
| C1+C2 | `test(evidence): 增加证据清单字节一致性回归`           |
| C3    | `docs(runner): 修正 Web 日志来源与回执披露`            |
| C4    | `docs(ci): 建立运行台账并收窄 HEAD 结论`               |
| C5    | `docs(evidence): 修正可复现性索引的边界与 Web 行`      |
| C6    | `test(render): 收窄 repro 断言表述`                    |
| C7+C9 | `docs(delivery): 统一当前包尺寸与回归计数口径`         |
| C8    | `docs(acceptance): 标注 T07/T13 宿主散列的归档状态`    |
| C10   | `fix(runner): 收紧 socket 目录与权限`                  |
| C11   | `test(host): 拆分平台无关 grant 回归并补 T17 派发断言` |
| C12   | `docs(runner): 标注 fingerprint 由 Host 校验`          |
| C13   | `ci: 固定 action SHA 并增加 concurrency`               |
| C14   | `docs(audit): 修正审核包元数据并重出包`                |
| C15   | `docs(audit): 完成修复记录与独立复审`                  |
