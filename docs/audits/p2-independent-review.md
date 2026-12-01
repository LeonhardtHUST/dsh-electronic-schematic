# P2 独立复核报告（证据与判定）

日期：2026-12-01。复核对象为当前工作树的 P2 文档与证据。未修改代码、`spec/` 或 `glyph-records.yaml` 的 `reviewer` 字段；本报告不评价标准合规，也不把侧车文件回读当作客户端证据。

## 1. 复核范围与方法

只读核对 PRD §12、[acceptance.yaml](../../spec/delivery-v1.0/acceptance.yaml)、[P2-ACCEPTANCE.md](../P2-ACCEPTANCE.md)、[ACCEPTANCE.md](../ACCEPTANCE.md) T01–T18 表、[eprj3-passive 证据](../evidence/eprj3-passive/README.md)、[standards-audit](../standards-audit/README.md) 及其引用的 JSON/YAML。主要命令：

- `vp exec node scripts/page-connectivity.mjs docs/evidence/page-connectivity/wrapper.json`，将 stdout 与 `groups.expected.json` 深比较；
- `vp exec node --test tests/core/page-connectivity.test.js scripts/page-connectivity.test.mjs`、`tests/core/scoped-label-baseline.test.js`；
- `vp exec node scripts/benchmark-page-connectivity.mjs`，并与 `benchmark.measurements.json` 对表；
- `vp exec node scripts/export-eprj3-design.mjs …` 重算 passive/RLC design 摘要；`scripts/export-eprj3-flat-pages.mjs …` 复核两页投影；
- `node` 从 `ir-pipeline/measurements.json` 四个 run 合并 22 个样本，按最近秩重算 p50/p95；从 P2 文内原始样本重算观察层 p50/p95；
- `sha256sum scripts/benchmark-page-connectivity.mjs`、`git diff --stat 00047ac/1030d6e`、`git ls-files`、`git status --untracked-files=all`；
- `vp exec node --test scripts/verify-eprj3-bound-pages-enet.test.mjs scripts/mixed-gates-evidence.test.mjs`；在 `/tmp/enet-review/` 构造正反例后运行 `scripts/verify-eprj3-bound-pages-enet.mjs`（只写 `/tmp`，未写仓库）；
- 尝试运行 `scripts/rebuild-eprj3-rlc-fixture.mjs` 被本复核环境的决策引擎以“只读范围”拒绝；未执行 EDA 客户端、CDP/bridge 或联网。

## 2. 逐项核对结果

|   # | 声称（来源）                                                                       | 实测（证据/命令）                                                                                                                                                                           | 结论                                             |
| --: | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
|   1 | 页连接固定夹具 10 端子、5 等价类、1 参考地（P2:42）                                | CLI 输出与 `groups.expected.json` 深比较相等：10/5/1                                                                                                                                        | 一致                                             |
|   2 | 页基准 2/8/16 实例的组、端子、局部网、导线、p50/p95、RSS、304,490 字节（P2:50–56） | `benchmark.measurements.json` 逐项相等；重跑同脚本得 16 实例 2,018 组、4,064 端子、304,490 字节                                                                                             | 一致                                             |
|   3 | 页基准脚本 SHA-256 `5d70ff…acb5`（P2:48）                                          | `sha256sum` 相等；`page-connectivity.mjs` 与 `1030d6e` 无差异，依赖未变                                                                                                                     | 一致                                             |
|   4 | 17 实例、2,049 局部网、显式传递短接、末页未决交点均拒绝（P2:56）                   | `verifyBoundaryCases` 四种断言均由测试覆盖并通过；CLI 16 实例上限测试通过                                                                                                                   | 一致                                             |
|   5 | 观察层 Windows 表 p50/p95（P2:82–86）                                              | 从文内 11 个原始样本按最近秩重算，三个档位逐项相等                                                                                                                                          | 一致                                             |
|   6 | 观察层 WSL2 表 p50/p95（P2:100–104）                                               | 同上，三个档位逐项相等                                                                                                                                                                      | 一致；历史 commit 00047ac 的 provenance 无法核对 |
|   7 | IR 管线表 22 样本 p50/p95 与 RSS（P2:120–128）                                     | 四个 run 合并重算，六项逐项相等；RSS 244.98/244.30 与 216.75/217.67 MiB 相符                                                                                                                | 一致                                             |
|   8 | 基准摘要、核心摘要、当前实现（P2:120–128）                                         | `benchmark_sha256` 相等；当前 `topology.js`/`ir-lifecycle.js` 摘要等于 optimized 摘要                                                                                                       | 一致                                             |
|   9 | 单页 RC 6 端子、3 网、REF、pinCount 7、12 线（P2:62）                              | `readback.json` 相符；IR/footprints/design 三个摘要重算相等                                                                                                                                 | 一致                                             |
|  10 | 单页 RLC 4 网、8 端子、REF、pinCount 9、16 线（P2:62）                             | `readback-rlc-v0.4.4.json` 相符；design 摘要重算相等                                                                                                                                        | 一致                                             |
|  11 | 0.4.2 与 0.4.4 回读除 sha256 外相等（README:32）                                   | 两份 JSON 去 `sha256` 后深比较相等；index/schematic/pcb 哈希不同                                                                                                                            | 一致                                             |
|  12 | 2026-12-01 用“同一命令”重建并得 `archive_match: true` 回执（P2:62、README:57）     | 回执字段为 `schema_version/connector/format_gate/digests/readback(对象)`；当前脚本输出为 `scope/version/project_index/readback(路径)/archive_match/client_readback`，无法由文中命令直接产生 | 不一致                                           |
|  13 | 两页平面 4 器件、2 页、10 线、4 个 BUS 端口、1 个 REF_A、格式 0 错（P2:66）        | design 为 4 器件/2 页；readback 0 错 0 警，BUS flags 2+2、REF_A flags 1；`verify-flat-two-sheet` 断言每页 5 线                                                                              | 一致（线数/端口数由校验脚本断言，归约回执未列）  |
|  14 | 两页布局 lint 100/100、Windows MCP 读到 0 悬空（P2:66）                            | evidence 目录无 lint 输出、无 MCP 回执；仅 `flat-two-sheet.readback.json`                                                                                                                   | 无法核对                                         |
|  15 | 绑定页 8/8 器件端子、每页 4 线、NET_4/NET_2（P2:74–76）                            | `bound-pages.readback.json` 的 8 个器件端子与每页 3 组相符；`verify-bound-pages.mjs` 断言每页 wireCount 4                                                                                   | 一致                                             |
|  16 | 绑定页两次一致、lint 两次 100/100、Windows MCP 复验（P2:74–76）                    | 仅一份 `bound-pages.readback.json`；无第二次运行、lint、MCP 归档                                                                                                                            | 无法核对                                         |
|  17 | T16 输入/输出 token 合计 398,281/161 等（ACCEPTANCE T16）                          | `t16-three-arm/summary.json`、`verify.json` 三组数值相符                                                                                                                                    | 一致                                             |
|  18 | T07 照片 500×350；T13 17 条 glyph 全部 pending（ACCEPTANCE）                       | reader-photo README 为 500×350；`glyph-records.yaml` 恰 17 条，reviewer/license 全 pending、runtime_release false                                                                           | 一致                                             |
|  19 | “18 项限定 PASS，FAIL/BLOCKED/NOT_IMPLEMENTED 均为 0”（ACCEPTANCE:5）              | `acceptance.yaml` 18 项全部 `status: NOT_IMPLEMENTED`、`evidence: null`，表中无映射说明                                                                                                     | 不一致                                           |
|  20 | “当前只跑合成反例”（P2:74）                                                        | ENET 测试同时含合成正例（返回 0）和多类合成负例；并非只有反例                                                                                                                               | 不一致                                           |
|  21 | “能区分…重复位号”（P2:74）                                                         | 重复 `Designator` 使验收器抛 `BOUND_PAGES_ENET_UNSUPPORTED`、退出 1；不是差异分类输出                                                                                                       | 不一致（措辞过强）                               |
|  22 | ENET 验收器会拒绝错误输入                                                          | 自带 14 项测试通过；`/tmp` 构造：合法 rc=0、纯改名 rc=2、版本 2.0.1/`#PWR01`/无 Designator 端口/BOM 均 rc=1                                                                                 | 一致（仅合成 schema）；真实 `.enet` 未验证       |
|  23 | “Windows MCP 通过 WSL … 0 悬空”（P2:66）                                           | 只有 README:59 说明这是同版侧车跨 OS 文件访问、不是客户端；P2 句未加限定，且无回执                                                                                                          | 无法核对，且表述混同                             |
|  24 | P2:8“当前只允许带显式直流源的 op”与 T15“op/tran/ac”（ACCEPTANCE T15）              | 代码 `EXECUTION_ELIGIBILITY` 仅 op+DC；T15 的 tran/ac 来自隔离 runner，非 Host runner；P2 未区分                                                                                            | 不一致（表述冲突）                               |
|  25 | 页连接 CLI 限制 2 MiB/16 实例/8 级/2,048 网/4,096 端子与观察（P2:35）              | `page-connectivity.mjs` 常量与失败分支逐项相符                                                                                                                                              | 一致                                             |

## 3. 发现的矛盾或风险（按严重度排序）

1. **高｜rebuild 回执不可由文中命令产生。** [rebuild-2026-12-01.json](../evidence/eprj3-passive/rebuild-2026-12-01.json) 的字段集合与 [rebuild-eprj3-rlc-fixture.mjs](../../scripts/rebuild-eprj3-rlc-fixture.mjs) 的 stdout 不同；README:57 和 P2:62 把它当作“复跑同一命令”的回执。即使拓扑数字与历史 readback 一致，这份回执仍缺少可复现的生成链；应注明来源/命令/版本，或重跑后按脚本原样归档。脚本和回执目前均未入库。
2. **高｜ENET 验收器未覆盖真实夹具的端口/旗标。** 绑页夹具每页各有 1 个 `NET_1` 端口和 1 个 `REF` 旗标（共 4 个端口/旗标组件；P2:74–76、readback flags），但验收器遇到“无 Designator 且有引脚”的组件、`#PWR*` 位号或 UTF-8 BOM 都直接判 `BOUND_PAGES_ENET_UNSUPPORTED`（在 `/tmp` 已实测 rc=1）；自带测试只有 4 个 R 组件，无端口/旗标/BOM。真实 `.enet` 若包含这些元素，正确导出会被误判为不通过；步骤照做前必须先验证真实导出。
3. **高｜侧车回读与客户端证据混同。** P2:66 的“Windows MCP 通过 WSL 共享路径另读到…0 悬空”是同一 lceda-connect 侧车跨 OS 读取，不是 EDA 客户端导出；README:59 已明确，P2 句未带此限定，且没有归档回执。P2:74 的“Windows 客户端验收”实际也只跑合成文件。应统一写明“侧车文件层回读，未取得客户端 `.enet`”。
4. **中｜T01–T18 与权威契约状态不一致。** `acceptance.yaml` 仍全为 `NOT_IMPLEMENTED`/`evidence: null`，而 ACCEPTANCE:5 宣称 18 项限定 PASS；表内只说“原文件保持未改”，没有解释状态字段口径或映射。建议在表头明确“契约状态字段为初始占位，本表为证据台账”，或提供逐项映射，避免“限定 PASS”无法由契约复算。
5. **中｜多个“两次/0 悬空/lint/ERC”只有叙述。** 0.4.4 两次新目录复跑、`flat-two-sheet` 的 lint 100/100、单页 RC/RLC 的 `W001`、绑页的两次一致/lint/Windows MCP 复验都没有归档输出；只能看到一份 readback JSON 或文字。应补回执或明确标为“未归档、无法复核”。
6. **中｜P2:74 对 ENET 验收能力的描述过强。** “当前只跑合成反例”与测试事实不符；“重复位号”是被当作不支持输入拒绝，不是可分类的差异。建议改为“合成正反例；重复位号直接拒绝；真实 `.enet` 未取得”。
7. **中｜两页/绑页证据与验收脚本未入库。** `git status --untracked-files=all` 显示 `flat-two-sheet.*`、`bound-pages.*`、`rebuild-2026-12-01.json`、两个 `verify-*.mjs` 与 `export-eprj3-flat-pages.mjs` 均未跟踪；P2 链接依赖这些未提交文件，当前 HEAD 无法复现两页/绑页结果。交付前需纳入版本库（不改 spec）。
8. **低｜观察层 commit provenance 无法核对。** P2:98 称基准脚本、核心源码、包配置/锁文件与 `00047ac` 一致；`scripts/benchmark-topology.mjs` 确实相同，但当前 `src/core/topology.js` 和 `package.json` 与 `00047ac` 不同（后续 `86fbf7c`）。数值表可由文内样本重算，历史 provenance 只能标注为无法复核。
9. **低｜纯改名会被 shell 视为失败。** `renamed.enet` 实测 rc=2、`topology_matches: true`；README:87 的“只展示差异计数/不判完全匹配”与“只要错接就不通过”并列，自动化 `exit 0` 检查或粗读会把改名当成失败。建议分离退出码或在步骤中写明“rc=2 表示拓扑正确、命名不同”。
10. **低｜P2:8 与 T15 的执行范围表述冲突。** 代码只允许 Host `simulate` 的 op 执行；T15 的 tran/ac 来自隔离 runner。P2 句若不加“Host 受信 runner”，读者会认为 T15 证据与边界矛盾。

## 4. 对 P2 判定的建议

- **保持**：页连接固定夹具与性能表、观察层两组 p50/p95、IR 管线 22 样本表、单页 RC/RLC 的 readback 数字。这些均可由仓库内证据重算，尚未发现数值错误。
- **收紧**：P2:62 先撤回“可重复构建入口已产生同摘要回执”的完成式表述，待 rebuild 回执与脚本输出对齐后恢复；P2:66 把“Windows MCP … 0 悬空”改写为“同版侧车经 WSL 共享路径读取（非客户端），回执未归档”；P2:74 改为“合成正反例；重复位号按不支持输入拒绝；真实 `.enet` 未取得”。
- **补证**：为 lint、ERC `W001`、两次复跑、绑页两次一致各补一份原始输出（或删除相应断言）；为 Windows 客户端步骤补一份真实 `.enet` 的只读回执，并在取得前不要把“Windows 客户端验收”写成已具备可执行证据。
- **修验收器**：在声称“可按步骤验收”前，先处理无 Designator 的端口/旗标组件、BOM、真实 `.enet` 的额外组件；并增加一个含 BUS/REF 端口但不含真实客户端依赖的合成夹具，验证预期分组 0 通过。
- **T 表**：保留“限定 PASS”但加一句“契约状态字段未更新，本表是证据台账”；T15 的 op/tran/ac 与 P2:8 统一为“Host 受信 runner 仅 op；隔离 runner 另验 tran/ac”。不要改动 `glyph-records.yaml` 的 reviewer 字段。

## 5. 本次复核未覆盖的内容

- 未打开嘉立创 EDA 专业版、未连接 CDP/bridge、未导出真实 `.enet`，因此无法确认 ENET 字段、端口/旗标组件、BOM、全工程合并范围及客户端版本行为。
- `scripts/rebuild-eprj3-rlc-fixture.mjs` 因复核环境只读策略被拒绝，未实际重跑；其回执问题由静态字段对照得出。
- 未重跑旧 commit 的性能基线；性能结论以归档原始样本重算为准，未验证历史运行环境。
- 未复核视觉、lint、ERC、PCB 或仿真结果的内容正确性；未做标准合规判断；未审查 P2 之外的实现代码或未提交改动。
