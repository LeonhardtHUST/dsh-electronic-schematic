# 交付交接

## 当前状态（type:state）

恢复基线为 `c36c536`，检出时工作树干净。**当前本地检查点**：2026-12-08 审计修复已推送到 `d79dae7`，运行 `47974449953` 双平台 success；提交后工作树干净；运放五文件已由 `5b0c6fd` 提交并推送，最新 CI 运行双平台通过。以 [T01–T18 证据表](ACCEPTANCE.md) 逐行重数：**18 项限定 `PASS`**，其他状态为 0；先前摘要误写为 19。总体 DoD 未达到。

当前矩阵：P0-0／P0-1／P0-2／P0-3／P0-4 与 P1-1／P1-2 为「部分」，P2 为「原型」（以 [功能矩阵](FEATURE-MATRIX.md) 为准）。已完结的新增项：双平台 CI、Python／安装／打包冒烟、运放回读补丁、固定单页与两页夹具原始 ENET（2026-12-06 重建，`9692dbd3…`／`07417d39…`）。仍开放的外部条件见下表。

近期增量（2026-12-01）：本地标准文献补齐并完成条目级与图元级核对（[记录](standards-audit/README.md)）；参考地、运放等边三角、电感半圆按文本与图修正，并纳入 10 项几何可复算审计；[逐图元机器记录](standards-audit/glyph-records.yaml) 保留 17 条技术复核笔记；许可已由项目所有者确认（2026-12-07），技术原页签署待独立审核、`runtime_release: false`；严格预设不再按类型放行，仍返回 `SYMBOL_UNVERIFIED`。独立复核 5 轮：[P2 证据](audits/p2-independent-review.md)、[标准引文](audits/standards-citations-review.md)、[签署核对](audits/glyph-signoff.md)及[复签](audits/glyph-signoff-round2.md)/[窄范围](audits/glyph-signoff-round4.md)/[第五轮](audits/glyph-signoff-round5.md)，处置见 [audits 索引](audits/README.md)。当前全量离线回归 **1,594 项**（[修复记录](AUDIT-REMEDIATION.md)）、`vp check` 无告警；CI 已在 `656ea6f` 双平台通过（见 [CI 检查点](CHECKPOINT-CI.md)）。EDA 客户端线（2026-12-01）：在 Windows 宿主的嘉立创EDA专业版 V4.1.105 上打开重建的单页与两页工程，取得客户端单页网表及两页整工程网表（[单页](evidence/eda-client-netlist/README.md)、[两页](evidence/eda-client-two-page/README.md)）；固定平面投影的两组跨页绑定与分开的两组局部网在客户端整工程读数中均保留；目标网名在生成阶段已分配。两次内存 `.enet` 文件对象均与各自的 API 读数逐字节相同；2026-12-01 的原件未落盘，当时归档为去标识读数和摘要。2026-12-06 已重建两套夹具并落盘原始 ENET（单页 `9692dbd3…`、两页 `07417d39…`，8 端子核对通过）；历史构建摘要未被逐字节复现。两份清单均记录客户端原理图检查 0 条，单页侧车 ERC 报 2 条 `W001`（规则集不同；没有 PCB DRC 验收）。客户端截图见 [eda-client-shots](evidence/eda-client-shots/README.md)。2026-12-01 核验结束后曾关闭客户端；2026-12-06 为原始 ENET 导出再次启动了客户端并保留若干窗口；复核时（2026-12-06）CDP 端点仍可用，不再声称端点已不存在。

安装后终检（2026-12-01 历史候选）：[归档 `0cb9497b…`](evidence/installed-final-smoke.json) 在隔离 profile 装好后实际渲染出 4,325 字节 SVG、报告带 `audit_records`、严格预设仍 `SYMBOL_UNVERIFIED`，卸载逐字节恢复。

- **安装与宿主**：一键安装脚本已验证。第 224 轮重新执行 `vp pm pack` 并用 `verify-plugin-package-scope.py --match-checkout` 复核**当时的候选包**：458,345 字节／87 个成员／payload 904,335 字节，归档摘要 `ebb39a80…`；`dist/client.js`、`glyph-records.yaml` 与 `src/render/verification.js` 的包内字节与检出一致，`runtime_release: false`、技术笔记存在。包体尺寸见[包台账](PACKAGE-LEDGER.md)：审计基线 `656ea6f` 实测 97 成员／493,926 字节；修复后 HEAD 以台账末行为准；最近一次临时 profile 的完整安装在 462,039 字节候选上通过五项检查（[安装证据](evidence/installed-execution-2026-12-06/README.md)）；当时 462,632 字节包已装入 `agent.ts` 实例并用 ego 确认设置页（未重跑五项检查，未选会话/执行）；第 257 轮安装的是 458,540 字节的先前候选（[历史证据](evidence/installed-current-2026-12-06/README.md)）；历史包未安装，也不是许可或运行时放行结论。DSH `0.2.2-rc.5` 在 [Linux 隔离 profile](CHECKPOINT-82.md)、[Linux 候选归档](CHECKPOINT-83.md)及 [Windows 专用 profile](CHECKPOINT-86.md)有安装/加载/卸载证据。Windows 仅验证 Desktop 自带运行时启动的 Web 工作台，不含 Desktop 窗口内命令、模型、后端。历史 Linux Reader 取证曾使用 `web` profile 的工作区链接与后来停止的测试实例，不等同候选 tarball 验收。[候选 `e6d6dd9`](evidence/installed-synthetic-review/README.md)已用隔离 profile 安装、同一合成 IR 复核与重绘、卸载恢复；[本地对照图快照](evidence/installed-local-review/README.md)完成 14 项已安装内存回放；[最新文本制图候选](evidence/installed-text-authoring/README.md)在同版隔离 profile 用实际安装包复跑 16 项工作台回放、原生命令/工具对照及 Reader 回归，卸载恢复，尚非签名发布。上述 Linux 候选均未加载已认证的浏览器工作台页面（仅隔离 profile 启动/内存回放）。新候选归档每次重新核对哈希，不复用历史摘要。[本轮精简包](HOST-ACCEPTANCE.md#本轮精简归档检查点)已在临时目录解包并执行本地操作层，未安装。
- **绘图与仿真**：[RLC 双后端](evidence/rlc-backends/README.md)和[运放双后端](evidence/opamp-backends/README.md)已直接执行、打开 SVG 和独立回读；特殊器件只有[内置预览](evidence/builtin-package-preview/README.md)证据。真实 ngspice-42 证据仅限固定 RLC 的[工作点](evidence/rlc-ngspice/README.md)与[两份冻结波形](evidence/rlc-ngspice-waveform/README.md)。这些均不证明 DSH 已提供安全执行 runner 或授权界面。
- **Reader 与 Token**：已取得[固定 RLC PNG](evidence/reader-rlc/README.md)、[合成混合标准图](evidence/reader-mixed/README.md)、[低清照片裁片](evidence/reader-photo/README.md)和[负例](CHECKPOINT-85.md)的原生 Reader 证据。在同一安装后工作流里，真实图片结果的人工复核与重绘仍未串起来。T16 [off/auto/always 各十轮](evidence/t16-three-arm/README.md)已完成，证据为单模型宿主快照与实际请求用量，不是最终 provider wire 或因果归因。

## 近期加固索引（第 180–227 轮）

| 主题                    | 关键提交                                   | 说明                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 严格预设优先级          | `d0d780f`                                  | IR 内 `render_request` 不能降级操作者配置的严格档位；`draw_text` 同规则                                                                                                                                                  |
| 复核凭据                | `c1cceef`、`c650713`、`4f72699`            | 凭据须由本进程 `confirm_crossing` 签发；按类型／`document_id`／拓扑指纹绑定；改判撤销旧记录                                                                                                                              |
| 门禁覆盖                | `00ebb9d`、`6fc5b05`、`913adf8`、`3893908` | 仿真与只读分析入口纳入；门禁上移到分派层并覆盖 `options.ir`；图片来源自证约定按复核字段处理                                                                                                                              |
| 字段与历史              | `49cb87a`、`fb42334`、`6cbdc5d`、`a4ea4f0` | 不确定项不得重复交点字段；历史链校验；`validate` 不回显破损状态                                                                                                                                                          |
| 报告披露                | `4fa687a`                                  | 交点报告增列几何、标记、证据强度与人工确认                                                                                                                                                                               |
| 跨平台 CI               | `1e1d05c`、`1c8615a`、`f40bde4`            | LF 检出、路径按平台锚定、行尾策略回归；双平台 CI 已通过（运行 `47600657260` 等）                                                                                                                                         |
| 文档可追溯              | `e601480`、`ccbce78`、`5cb5532`            | 标题锚点校验、根文档纳入、禁止 tests 行号锚点；T01/T03/T07/T10/T17/T18 证据修正                                                                                                                                          |
| 历史候选包（第 224 轮） | `4cbb0a3`                                  | 458,345 字节／87 成员，包内字节与检出一致，未安装；先前候选 458,540 字节已在第 257 轮隔离安装；包体见[台账](PACKAGE-LEDGER.md)（`656ea6f` 实测 493,926 字节）；462,039 字节候选已在临时 profile 安装验证（未加载工作台） |

自 `8b1b6f4` 至 `70a0732` 的 **101 个提交**、以及截至审计基线 `656ea6f` 的 `8b1b6f4..HEAD` 全部 **153 个提交**，均逐一用 `git verify-commit` 验证为 ED25519 有效签名；更早的 24 个历史提交无签名，不在该区间。批量 `git log %G?` 在并发负载下曾短暂显示 B/U，复核后消失，属验证抖动而非坏签名。CI 已在 `656ea6f`（运行 `47817459237`）与审计修复提交 `d79dae7`（运行 `47974449953`）双平台通过；当前候选已隔离安装并通过五项检查；仍未验证的是该候选在浏览器工作台的加载/交互、真实 Reader 运行与发布许可。

Host runner 的两种接入方式与验收前置见 [接入设计](HOST-RUNNER-DESIGN.md)（提案，未实现；默认仍失败关闭）。

## 复现索引

汇总见 [复现索引](REPRODUCIBILITY.md)（RLC／运放／混合门／ngspice／ENET／安装）。

## 复现命令（本地与 CI）

```sh
vp install                 # 依赖
vp run test                # Node 全量（1,594 项）
vp run check               # 格式与静态检查
vp run verify:client       # Client 打包并校验工厂/注册项
vp run check:python        # 5 个 Python 证据回归（无 Python 时失败）
vp run smoke:install       # 安装 CLI dry-run：计划完整、无写入
vp run smoke:package       # 临时目录实际构建打包 + 独立验包器
```

干净归档自测（不含未提交文件、无 `.git` 时跳过 4 项）：

```sh
OUT=$(mktemp -d); git archive HEAD | tar -x -C "$OUT"
ln -s "$PWD/node_modules" "$OUT/node_modules"
(cd "$OUT" && vp exec node --test tests scripts)
```

CI：`.github/workflows/ci.yml` 在 ubuntu-latest 与 windows-latest 执行上述步骤；`gh run list` / `gh run view <id> --log-failed` 查看结果。最新通过运行见 [CI 检查点](CHECKPOINT-CI.md)。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按[功能矩阵](FEATURE-MATRIX.md)和[T01–T18 证据表](ACCEPTANCE.md)推进，不将测试数量或截图作为总体完成凭据。长期范围包括 P1、P2。

## 已试方案与限制（type:dead-end）

- **执行边界**：默认没有部署方注入的隔离 runner 和逐次授权；`render_execute` 返回 `SANDBOX_DENIED`，`simulate_execute` 返回 `SIMULATION_AUTH_REQUIRED`。恢复时 WSL `/var/run/docker.sock` 不存在，Windows `docker.exe version` 无法连接 Desktop 的 Linux engine named pipe；未启动 Docker，也未把可用的本地 `ngspice-42` 当作宿主执行服务。见[执行边界](RENDER-EXECUTION.md)。
- **标准边界**：用户提供的 GB/T 4728 分册可访问，已核对第 4、12、13 分册封面版本，并对第 4 分册 S00555 通用电阻条目与内置 SVG 候选初核；另对[历史双后端 SVG](evidence/rlc-backends/README.md#通用电阻实际矢量几何)回读体框比例和锚点，发现同类图元并非等比缩放。未完成规范几何比对、后端级审定或发布授权。严格输出继续拒绝，见[材料盘点](SYMBOL-AUDIT.md)。

## 仍需外部条件（type:blocked-input）

以下项不能靠本地继续推进，需要环境或授权；命令与判定标准已就绪，条件满足即可执行。

| 项                                    | 需要的条件                                                                                                                                                                                                     | 就绪的入口                                                                                                                                  |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 同纸本照片的 Reader→人工复核→重绘闭环 | 同一母本的实拍与独立人工盲标，再获准把照片派发到已注册 vision 路由。已有弧桥母本及同版式裸 X 对照                                                                                                              | [真图 Reader 规程](READER-ACCEPTANCE.md)、[可打印母本](evidence/reader-review-fixture/README.md)                                            |
| 新版 Web Token 三组对照               | Web 尚未采集；用户要求停止 ego，不再操作。隔离 headless 补齐 Session Controller 后已完成 30/30，不能替代 Web。首采失败记录保留                                                                                 | [Token 规程](TOKEN-BASELINE.md)、[隔离 Headless 回执](evidence/t16-rc5-isolated-go/README.md)                                               |
| 其他夹具/版本的原始 `.enet` 导出      | 固定**单页与两页**夹具的原始 ENET 已归档（2026-12-06 重建：单页 7,658 字节 `9692dbd3…`、两页 7,678 字节 `07417d39…`，分组核对均通过）；历史 `252e78e2…`／`a5092378…` 构建未被逐字节复现，其他夹具/版本仍需导出 | [单页重建](evidence/eda-client-netlist-rebuild-2026-12-06/README.md)、[两页重建](evidence/eda-client-two-page-rebuild-2026-12-06/README.md) |
| Host 受信 runner 与逐次授权           | 部署方注入隔离 runner 与授权策略                                                                                                                                                                               | [执行边界](RENDER-EXECUTION.md)、[仿真边界](SIMULATION-ACCEPTANCE.md)                                                                       |
| 逐图元标准核验                        | 标准原件已补齐并做条目核对（[记录](standards-audit/README.md)、[版权边界](standards-audit/licence.md)）；仍缺逐图元原图比对、独立复核签署与法务确认                                                            | [材料盘点](SYMBOL-AUDIT.md#标准条目核对2026-12-01仍非运行时放行)                                                                            |

## 真实模型运行的环境结论（2026-12-01 复核）

- `dsh --profile headless "…"` 返回 `MISSING_CREDENTIAL`：headless profile 没有 `deepseek-official` 的 API key。
- 用户当前会话使用的 `dsh-opencode-go` 只安装在 `web` profile。用数组形式的 `--patch`（`- insert: [...]`）可把该行插入 headless，`--dump-config` 能看到；再把 `agent-default-model` 改为 `dsh-opencode-go / deepseek-v4.1-flash` 后运行返回 `NO_ADAPTER`——适配器未注册（其账号行含 `apiKeyEnv`/`accounts`，未随行复制）。
- 现有 Web 已在授权路由成功完成[固定照片 Reader 再运行](evidence/reader-photo-run2/NOTES.md)。与旧回执的两把开关不同，本次只有四个端子占位；两处未决都保留。后续用同一份 IR 在发布包的 Host 和工作台交互回放中复算，SVG 与归档逐字节相同；未在新版实际页面重绘。独立人工盲标仍需清晰母本及标注者；不把同一自动化会话的分析当作人签。
- 新版 T16 已在[隔离 headless](evidence/t16-rc5-isolated-go/README.md)用同一候选包完成三臂，并归档脱敏请求级证据；共 30 条匹配的路由、输入及宿主工具快照。Web 的工作台激活仍是 profile 级，单开新会话不隔离其他两臂；没有操作 ego 或改动 Web profile，Web 专项仍缺证。

## 当前工作树检查点

- 第 311 轮把新包 + 独立 runner + bwrap/TeX/Schemdraw 部署到 `agent.ts` 容器；Web 两步确认对话框真实出现。CircuitikZ 的 Confirm 遇到 `gateway/internal: Failed to fetch`；改为 Schemdraw 后 Web UI **成功返回** 5,264 字节 SVG（`2654e8c3…`），runner 端到端通过；runner 在运行时校验 HMAC 回执并失败关闭，但 **HMAC 回执未归档**，独立复核需 runner secret（仓库不保存）（[证据](evidence/runner-remote-2026-12-07/README.md)）。

- 第 310 轮独立 runner 已推送并通过双平台 CI（`47781609749`）：插件 `confirm_execution` 一次性 grant、Unix socket runner、HMAC/nonce/receipt、客户端两步确认；固定 RLC render/Schemdraw/op 端到端通过。runner 入口已作为包内 `bin.dsh-schematic-runner` 打包；仍非 DSH 原生 Host runner。

- 第 309 轮实现独立 runner + 一次性授权：`confirm_execution` 签发 grant，`render_execute`/`simulate_execute` 只接受 grant；runner 走 Unix socket、HMAC、nonce 重放拒绝、签名回执。固定 RLC 的 CircuitikZ/Schemdraw/ngspice 端到端通过；客户端两步确认。仍非 DSH 原生 Host runner。

- 第 308 轮清理 `agent.ts` 测试用 workspace：恢复原 `workspace.json` 备份并重启服务，当前插件仍安装；真实工作台仍因无 workspace/会话无法切换开关，需用户手动 Add workspace。

- 第 297–298 轮真实 Web 设置页：隔离 web profile 改用**固定端口**并带 token cookie 后 `/` 返回 200（此前 `--port 0` 下 404）；经用户授权把当前 tarball 装入 `agent.ts.leonhardt.tech` 的 DSH 容器（profile `web`，原 `package.json`/lock 备份为 `.bak-20261207`，重启 `dsh.service`），ego 打开后侧栏出现 **Schematic workbench**；Advanced settings 中实际看到 **Host settings**、复选框 **Allow backend execution** 与风险提示（[截图](evidence/installed-execution-2026-12-06/host-settings-warning.png)）。因未选会话，面板显示只读，未切换开关或执行后端。

- 第 296 轮按 Flash `low` 对抗复核加固执行沙箱：补 `--cap-drop ALL` 与 IPC/UTS/cgroup 命名空间；超时/取消等待关闭后再清理，清理失败不掩盖原错误；总预算按一次请求计算；补 nofile 限制；探针 PATH 与沙箱环境一致。Windows CI 暴露的「取消先探测 bwrap」问题已修复，双平台通过（运行 `47743110590`）。

- 第 284 轮实现可选本机执行：设置面板新增默认关闭的「允许后端执行」与任意代码执行风险提示；开启后仅在 bwrap 中运行固定 LaTeX/Schemdraw/ngspice 命令。固定 RLC 的 `render_execute` 与 `op` 已端到端通过；不是 Host 受信 runner，也无逐次授权。

- 第 287 轮核对 RC 夹具的侧车按页网表与客户端导出分组，结果一致；归档并加回归（本地提交）。

- 第 286 轮在未推送状态下本地复核：全量 1,485 项通过、`vp check` 干净、`smoke:package` 87 成员/458,540 字节、`smoke:install` 通过、5 项 Python 检查通过；替代性本地检查，不等于双平台 CI。

- 第 285 轮交叉核对平板双页：侧车按页网表并集与客户端整工程 ENET 分组一致；`sidecar-groups.json` 与回归入库（本地提交，未推送）。

- 第 283 轮补平板双页客户端网表：`dsh-flat-two-sheet-fixture` 整工程导出 7,530 字节（`122b8420…`），`BUS` 跨页合并、`REF_A`/`RETURN_B` 分组全部通过；归档与回归入库（本地提交，未推送）。

- 第 282 轮补第三个客户端网表夹具：`dsh-rc-fixture` 单页导出 6,022 字节（`cf647512…`），三网六端子核对通过；归档与回归入库。

- 2026-12-06 按用户授权用 ego 访问 `https://agent.ts.leonhardt.tech/`：页面完整加载（New Session／OpenCode Go／Workspaces）；打开 Plugins 面板时显示「Could not read all plugins, possibly due to a network problem」，只列出内置插件设置。未安装插件、未创建会话、未改动该实例；这不是插件兼容性或 Token 证据。另已生成 [Reader 纸本打印包](evidence/reader-print-pack/README.md)（160×105 mm，300 dpi）。

- 第 272 轮归档混合门复跑：三份冻结源码在 bwrap 中重新编译/执行，三份归档 SVG 全部逐字节复现；矩形门仍属非严格候选（[记录](evidence/mixed-gates-source/repro-2026-12-06.json)）。

- 第 271 轮复跑固定 RLC 的 ngspice 工作点：当前 `exportSpice` 网表与归档 `schematic.cir` 逐字节相同（`319c5c04…`），bwrap 隔离下 `ngspice-42` 得到相同 `.op` 值；日志、回执与回归入库（[复跑](evidence/rlc-ngspice/repro-2026-12-06.json)）。

- 第 269–270 轮归档运放**双后端**可复现记录：CircuitikZ 与 Schemdraw 各四个 show/hide 源码在 bwrap 隔离重新编译/执行，**八个归档 SVG 全部逐字节复现**；命令、退出码、日志与回归入库（[记录](evidence/opamp-backends/repro-2026-12-06.json)）。

- 第 265 轮直接复核 GB/T 4728.4 PDF 12：S00583 四弧无磁芯；S00585 加两端下折直线并采用 S00583；S00586 同位直线断开，支持既有磁芯区分。

- 第 264 轮直接复核 GB/T 4728.4 PDF 9：S00571 在基础电容上多 `+`、S00573 多斜向箭头，两者采用符号均含 S00567，页内无尺寸/公差字段。

- 第 261 轮按 Flash `high` 复核加固当前构建证据：归档第二次编译 SVG／日志／退出码，新增 `readback-polarity.py`（摘要绑定）并按真实回读与极性复算重写测试；更正归档日期与命令文件名。

- 第 260 轮核对运放归档：当前渲染器重新生成两夹具 × 两后端的 show 源码，与归档逐字节相同；新增回归锁定，归档 SVG 仍对应当前源码。

- 第 258 轮在 bwrap 隔离执行**当前 RLC 双后端源码**：CircuitikZ 编译后 `+`／`−` 左/右分置、三组端子一致；Schemdraw 当前输出与归档**逐字节相同**（[证据](evidence/rlc-current-2026-12-06/README.md)）。这是隔离执行证据，不是 Host runner。

- 第 257 轮在用户批准后完成**隔离 profile 安装**：临时 `DSH_HOME` 安装当前候选（458,540 字节，`65a523c8…`），清单／依赖／bundle／dump-config／Client 摘要五项全过；回执见[安装证据](evidence/installed-current-2026-12-06/README.md)。这是安装证据，不是工作台加载或 Reader 运行。

- 第 257 轮补上**固定单页夹具**的原始 ENET：重建 `.eprj3`、在客户端打开并导出 7,658 字节（SHA-256 `9692dbd3…`），四网八端子核对通过；历史 `252e78e2…` 未逐字节复现，边界已记录。

- 第 253 轮补上固定两页夹具的**原始 ENET**：重建 `.eprj3`、在客户端打开并导出 7,678 字节（SHA-256 `07417d39…`），`verify-eprj3-bound-pages-enet.mjs` 核对 8 端子与网名通过；历史 `a5092378…` 未被逐字节复现，差异已记录。

- 第 253 轮最终验证（`f0833d8`）：Node **1468/1468**、Python **5/5**、安装 dry-run 冒烟、打包范围冒烟（87 成员／458,540 字节）全部通过；CI 运行 `47607744226` 双平台通过；`master` 与远端一致、工作树干净。

- 第 252 轮直接复核 IEEE 991 PDF 33–34：图 17(a)/(b) 为 no-dot/dot T，裸十字标 `CROSSOVER (NO JUNCTION)`；17(c) 四臂多点，17(d) 混用；§7.4／图 18(b) 用同一 `A` 续接。

- 第 251 轮直接复核 GB/T 6988.1 PDF 35–36 §7.1.3.4/图 36：允许为避开交叉断开连线，断端须相互引用（见 5.8）；图 36 用 `/ .5`、`/ .3` 页格引用，不是局部跨线记号。

- 第 249 轮直接复核 GB/T 6988.1 PDF 21–22 §5.8/图 9：引用可指文件、页或区域，同文件/同页可省略相应段；示例引用出现在导线端点与矩形、继电器、开关等对象旁，支持「引用文字≠网标」。

- 第 248 轮直接复核 GB/T 4728.6 PDF 57 的 S01423：形状类别「直线」、应用类别「概念要素或限定符号」，备注按长/短线标极，图样左短右长；仍是功能/限定符号，不是功能图理想电压源。

- 第 247 轮直接复核 GB/T 4728.7 PDF 10 的开关触点：S00227 与 S00229 均为直线构型、无触点圆环；S00227 形状类别「直线」、代替 S00228/S00283。

- 第 246 轮直接复核 GB/T 4728.2 PDF 59 的 S00200：无外轮廓三段横线、竖引线接最长横线，形状类别「直线」；条目只引用 IEV 接地定义，不绑定网名或仿真节点。

- 第 245 轮直接复核 IEC 快照 PDF 21–24：S00019/S00020 与 S00021/S00022 分别互列「其他形式」，S00021 用无点 T、S00022 用实心点四臂；双 T 的两种形式不是连接与未连接的对照。

- 第 244 轮直接复核 IEC 快照 PDF 1153 的 S01467：圆在输出侧、`Shape class: Circles`，`Applied in` 含 S01579，备注允许连接线穿过非圆；状态 0 仍不是 SPICE 节点 0。

- 第 243 轮直接复核 IEC 快照 PDF 193–194：S00205 圆内横向直径（与引线垂直）、S00206 纵向直径（与引线共线），均为 Circles/Lines 的功能图符号，图例无极性或箭头标记。

- 第 242 轮直接复核 GB/T 4728.12 PDF 59–60 的 S01579：矩形 `&` 门、输入 1/2/13、输出 12 带非圆，采用 S01467/S01567，备注「SN 7410 的一部分」；S01580/S01581 是另两条目。

- 第 241 轮直接复核 GB/T 4728.13 PDF 32–33 的比较器：S01800 以省略点表示输入/输出数，S01801 为脚 5/4 → 2、`X>Y`＋菱形，备注续页写「如 LM339 的一部分」；S01802 是另一比较器，不能混用。

- 第 240 轮直接复核 GB/T 4728.13 PDF 28 的 S01793：矩形功能图＋`n/#` 标记＋右侧 1–10 并行数字输出与权重＋左侧控制/供电脚；同页 S01792 为 DAC，不能混作 ADC 或 ADS8681W 脚定义。

- 第 239 轮直接复核 GB/T 4728.13 PDF 22 的 S01782：矩形框＋小三角＋`∞`，示例脚号 2(−)/3(+)/1，形状类别「等边三角形,矩形」；`∞` 是「公因子很大」的数值标记，不是轮廓依据。

- 第 237 轮完整验证（`90058ba`）：Node **1468/1468**、Python **5/5**、安装 dry-run 冒烟 OK、打包范围冒烟 87 成员／458,540 字节，`vp check` 干净；对应 CI 运行 `47600657260` 双平台通过。

- 第 234 轮新增打包范围冒烟（`smoke:package`）：临时目录实际构建并打包，独立验包器核对成员与检出一致字节，不安装；[CI 47599371378](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47599371378) 两个平台均输出 `package scope smoke OK: 87 members, 458383 bytes`。过程中修复了 CI 顺序（先构建再打包）与 Windows `vp` shim 解析两处问题。

- 第 233 轮新增安装 dry-run 冒烟（`smoke:install`）：临时 home 运行真实 CLI，断言计划完整、无写入、无执行；[CI 47597503616](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47597503616) 在 ubuntu 与 windows 均输出 `install dry-run smoke OK`，补上此前被审批拦下的真机冒烟。

- 第 232 轮：曾长期暂存的运放回读五文件已正式提交 `5b0c6fd` 并推送，[CI 47596420832](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47596420832) 双平台通过；工作树与 `origin/master` 一致、无暂存残留。

- 第 230 轮经用户授权推送并在 GitHub Actions 上取得首次双平台通过：[运行 47594620458](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594620458)（`6b9eb95`）的 ubuntu-latest 与 windows-latest 两个 job 全部通过（test／check／verify:client／环境探针）。此前 `47594078640` 暴露并修复了两类问题：`.dsh-install` 本地归档链接不应要求 CI 存在；安装计划断言应按 `renderCommand` 的平台结果比较。第 231 轮把五个 Python 证据回归加入双平台 CI（`e0b21b7`，运行 `47595625226`：两个平台各 `passed 5 python checks`）；CI 通过仍不等于安装、Reader 或后端验收。

- 第 229 轮直接以 `office_render` 140 DPI 复核 GB/T 4728.12 PDF 54：S01566／S01567 均为矩形框加 `≥1`／`&`、左省略点输入与右输出线；S01566 的「1」替代规则与 S01567 续页字段与既有记录一致。

- 第 226 轮 Flash `high` 抽查 T01–T18：修正 T17 漂移的行号锚点（改为文件链接并写清只覆盖 reader 快照）、T07 边界补安装后导入重绘与继承工具、T01／T18 写明归档 CircuiTikZ 极性缺陷、T01 补内置 SVG 自动回归链接、移除 JSON 行号锚点；链接检查禁止 `tests/**` 行号锚点。全量离线 1465/1465 通过。

- 第 225 轮在 README 补充 `components.csv` 的公式注入防护（`= + - @` 及前导噪声后同形字符前缀 `'`），与既有 34 项 CSV 回归一致；不改 IR。

- 第 222 轮补正向回归：角色入口从 `options.ir` 读取干净 IR 时不触发复核门禁、正常派出子会话，确认 `3893908` 的收紧没有误伤合法路径。

- 第 220 轮用 `git archive HEAD` 的干净树跑全量：**1449 通过／4 跳过／0 失败**（`e95cfdc` 复跑；此前 1448）（跳过的是需 `.git` 的行尾与文档链接用例）；证明当前 HEAD 不依赖未提交文件，但非 Windows 或 CI 证据。

- 第 219 轮把文档链接检查扩到根目录 `README.md`／`PLAN.md`，并按 GitHub slug 规则（每空格一个连字符）校正；扩展后未再发现新的失效链接。

- 第 217–218 轮给文档链接检查加上标题锚点校验（跳过 GitHub `#L12` 行锚点），据此修正三处失效锚点：两处 `GB/T 6988.1` 标题 slug 与一处已被取代的路由章节名。

- 第 216 轮把 T03／T07／T13 证据描述更新到当前门禁：分派层统一校验人工复核凭据、凭据须由本进程写入并按类型／`document_id`／拓扑指纹绑定、严格档不得被 IR 降级；台账与链接回归通过。

- 第 215 轮在本机实际执行 `vp run build` 与 `vp run verify:client`：Client 打包 66,814 字节，工厂 id 与三个注册项校验通过。这是本地构建/自检，不是安装或工作台加载证据；`dist/` 未跟踪。

- 第 214 轮把人工复核字段名收敛到核心共享常量（`user_confirmation`／`resolution_status`），Host 门禁与 Reader 同源，并加测试锁定；Reader 仍额外拒绝 `convention_verified` 与交点专用字段。

- 第 213 轮按 Flash `low` 的 README 核对结果改写「安全与证据边界」：严格档是预设级无条件拒绝、门禁三个豁免与 `document_id` 自报、`-text` 归档不做 LF 归一、运行时仿真摘要绑定规范化样本；避免范围性过强表述。另刷新交接「当前本地检查点」（HEAD、1,463 项回归、远端未同步）。

- 第 212 轮更正凭据绑定描述：凭据按记录类型、`document_id` 与拓扑指纹登记，但 `document_id` 由文档自报、Host 无独立文档身份认证；并复核 GB/T 4728.2 PDF 61 的 S00205／S00206 页面字段（形状类别“圆,直线”、应用类别功能图、图标无极性标记）。全量离线 1463/1463 通过。

- 第 211 轮 Flash `high` 对抗复核：`role` 的 `options.ir` 绕过中央门禁（伪造复核字段与坏拓扑进入子模型 prompt）、图片 IR 自报 `convention_verified` 可产出网表、文档对指纹失败与走线绑定的描述与实现不符。`3893908` 已修：门禁同时检查 `options.ir`，图片 IR 自证约定按复核字段处理，补 `evidence_strength`，文档按实测更正。全量离线 1463/1463 通过。

- 第 210 轮补一处错误映射：带复核字段但拓扑无法指纹的 IR 也返回 `IR_CONFIRMATION_UNVERIFIED`，而非核心错误；全量离线 1462/1462 通过。

- 第 209 轮在 [README](../README.md) 增加「安全与证据边界」一节：严格预设失败关闭、人工复核凭据与分派层门禁、证据按字节绑定与 LF 检出、不自动执行；全量离线 1461/1461 通过。

- 第 207–208 轮：派发的 S00016／S00017 子智能体复核未返回报告，不计证据；队长直接渲染 IEC 快照 PDF 18–19 复核，确认实心点与空心圆、背景点阵非接点、页内无点径或「裸 X 不接」条文，记入[线路记录](standards-audit/connection-lines.md)。集中复核门禁与跨动作回归保持通过（1461 项）。

- 第 206 轮把复核门禁上移到操作分派层：所有携带 IR 的动作（除 `validate`／`confirm_crossing`／`reader`）先统一校验复核凭据，新增回归覆盖 report/components_csv/erc/netlist/render/simulate，避免将来新增动作忘记加门禁。

- 第 205 轮 [S00583 独立复核](SYMBOL-AUDIT.md#通用线圈-s00583区分弧列与磁芯)：Flash `low` 按掩膜重建核对，确认四弧、无磁芯线、无外引线；S00585 的连续磁芯线与端线成立，S00586 的断口可作反证；该页无数量、尺寸或公差字段。

- 第 203 轮 [S00567 独立复核](SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)：Flash `low` 按 PDF 掩膜重建核对，确认两片等长极板与共轴引线、无极性/可调标记，S00571 多“+”、S00573 多贯穿箭头；页内无尺寸或公差字段。另新增 [CI 检查点](CHECKPOINT-CI.md) 记录双平台失败与修复；`f40bde4` 用 Git 属性与 blob 字节把行尾策略固化为回归。全量离线 1460/1460 通过。

- 第 201–202 轮处理 GitHub CI（Plugin checks）双平台失败：根因是 Windows 检出按 CRLF 读取文本证据、文档链接指向仅本地存在的标准原件、安装脚本测试硬编码 POSIX 路径。修复为 `1e1d05c`（`* text=auto eol=lf`、链接检查跳过本地标准、安装测试用平台解析路径）与 `1c8615a`（假 DSH home 按平台锚定）。本地全量离线 1458/1458 通过；该轮后本地提交已同步并取得双平台通过；历史失败与修复见 [CI 检查点](CHECKPOINT-CI.md)。

- 第 200–201 轮把「不确定项不得重复交点专用字段」提升为核心生命周期约束（`IR_INVALID`），并让 Reader 复用同一字段清单；补 7 字段回归，确认人工确认写入的 `resolution_status` 不受影响。

- 第 199 轮 [S00555 独立复看](SYMBOL-AUDIT.md#s00555通用电阻内置-svg待核验)：Flash `low` 无 `office` 工具，按 PDF 内容流重建页面后目视核对，确认矩形体／共轴引线、无极性无控制端，邻项标记区分正确；该页无比例或公差字段，原图主体约 3.7:1 仅为扫描取样，`5:1` 继续只作候选。另把 Reader 交点专用字段回归扩到 10 项。全量离线 1457/1457 通过。

- 第 198 轮收尾：Flash `high` 复核指出 `validate` 回显未校验状态，已由 `a4ea4f0` 修为仅回显通过完整性与历史链校验的旧状态；历史链防篡改范围在验收表限定。全量离线 1457/1457 通过。

- 第 197–198 轮补两项准入收紧并签名提交：`6cbdc5d` 校验修订历史链（序号、previousHash 相接、末条目等于当前摘要；完全自洽的伪造链仍无法从核心排除，导出授权仍看进程内凭据）；`fb42334` 拒绝 Reader 不确定项携带交点专用字段。验收台账、交付来源与 14 份标准摘要回归通过；全量离线 1456/1456 通过。

- 第 196 轮 Flash `max` 对抗复核：确认可洗白同文档内预置复核记录、凭据可搬到另一文档、改判后旧判定仍可导出。`4f72699` 将凭据按类型／`document_id`／拓扑指纹绑定、只登记本次写出的记录并撤销被取代判定；三类回归已加。修订历史链校验已补（`previousHash`／末条目摘要／序号），schema 同形字段由 Reader 侧拒绝不确定项携带交点专用字段缓解（`6cbdc5d` 之后本轮补入），schema 仍保持宽松。全量离线 1455/1455 通过。

- 第 196 轮补重新确认语义回归 `6d41309`：须当前修订与新说明，可有意图翻转判定并保留原始观测，旧修订被拒绝。`max` 对抗式复核本轮未按时返回，按未计证据处理。

- 第 194 轮补[重新确认入口](ACCEPTANCE.md#t07-交点问题归属离线)：带复核记录的已确认交点重新列入复核面板并标 `reconfirmation`，提示在本进程重新确认后才可出图；重复 ID 或无复核记录的交点仍不列出。`e3dec31` 已签名提交，全量离线 1451/1451 通过。

- 第 191 轮按新路由用 Flash `high` 独立复核严格预设：64 个 strict 组合全部 `SYMBOL_UNVERIFIED`，无泄漏；但发现 IR 内 `render_request.preset` 可把操作者配置的严格档位降级、`draw_text` 固定 `default`。两者已修并提交 `d0d780f`：显式单次选择仍优先，文档请求不得降级严格配置，`draw_text` 同规则；严格门禁签名断言补入回归。全量离线 1448/1448 通过。另补 `49d88aa` 文档链接完整性检查。对抗式交点复核（`max`）随后返回：自动路径对未决与同址矛盾全部失败关闭，但伪造 `user_confirmation` 的裸 IR 可进入导出。已修并提交 `c1cceef`：导出须携带 `confirm_crossing` 的修订状态且摘要一致，否则 `IR_CONFIRMATION_UNVERIFIED`。报告另指出 report 只披露 `{id,resolution}`、缺几何与证据强度；已补 `4fa687a`：`crossings` 增列 `geometry`／`dot`／`bridge`／`evidence_strength`／`user_confirmed`，仅披露不改门禁。第 192 轮以 Flash `high` 复核来源证明：`simulate` 曾可导出伪造网表（已由 `00ebb9d` 修），且 `validate` 可自签状态绕过门禁（已由 `c650713` 改为本进程 `confirm_crossing` 签发记录摘要）。第 193 轮把同一证明扩到只读分析入口 `erc`／`report`／`components_csv`：未签发复核字段不再改变分析结论。全量离线 1450/1450 通过。

- 第 189–190 轮把渲染与审计增量按依赖分两笔提交：`4852511`（内置预览图元出处、门形/开关几何、复核包生成与验包，27 文件，隔离 355 项）与 `7701217`（ERC／SPICE／客户端网表一致性及归档复算，8 文件，隔离 79 项）。子智能体路由按用户新要求改为统一 `deepseek-v4.1-flash` 并按复杂度取 `low`／`high`／`max`，`openai-codex` 已停用（见模型路由名录）。运放五文件暂存补丁仍为 `18b49ddd31c…`，未推送。

- 第 188 轮继续按依赖顺序分范围提交小切片，每笔都先在“已提交基线 + 本切片”上单独复算：`775e265`（交点/分页 CLI 基线与三份测量，40 项）、`5574aef`（电感与电压极性几何读数，Python 4 套）、`926c21f`（无源端子几何与文字关联，4 项）、`4dfd8ef`（标准原件摘要台账，3 项）、`50c766b`（冻结波形重放与 `parseUniqueJson` 令牌预算，92 项）。运放五文件暂存补丁仍为 `18b49ddd31c…`，未推送。

- 第 187 轮把两段已测试的核心改动按依赖顺序单独签名提交：`5579e46`（交点目标归属统一：`crossing-targets.js`、IR 生命周期、Client 复核，5 文件）与 `9f2aebd`（同址观察一致性、画法提示去重、Reader 指令与线路记录，7 文件）。两段都在已提交基线上加切片单独复算（20 项、114 项）后才提交；提交后工作树 `tests/core tests/host tests/render/crossing-geometry` 与台账／来源完整性 **711/711** 通过。运放暂存补丁仍为 `18b49ddd31c…`，未推送。

- 第 185–186 轮补[混合门操作标题核对](evidence/mixed-gates-source/README.md#本轮获授权执行结果) `operations`：只在固定夹具内比对 U1=AND、U2=OR。交换两门标题时端子分组与逐脚网名仍通过，但本项报告不匹配；重复、未列入夹具或未识别标题不发回执。不推导布尔逻辑、不证明门体图样合规，也不重跑后端。

- 第 184 轮[固定混合门回读](evidence/mixed-gates-source/README.md#本轮获授权执行结果)增量已签名提交 `8e1e03d`。只从绘图树取证；嵌套画布、非绘图父层和非限定字体样式（含定义中的 CSS）均拒绝。三份历史回执原样复算，工作树专项／台账 35 项通过，已提交基线加切片另测 32 项通过。Sol/medium 独立复现特征形 `AND` 标题改成 `OR` 仍匹配端子；操作核对另待修，不把当前端子回读当作门功能验证。未执行后端或推送，运放暂存内容未变。

- 第 183 轮[固定封装回读](evidence/builtin-package-preview/README.md#独立回读)：Sol/medium 独立确认三份对照 IR 与已提交字节一致，并指出旧实现会把 `desc` 里的网标当作绘图文字。现要求单一正尺寸根画布、有效文字锚点及绘图父层，拒绝包括定义内样式表。四份历史回执未改；工作树相关测试 152 项通过，仅将十文件切片叠加到已提交基线（复用本机已装依赖）再跑专项 27 项通过。已签名提交 `a170d49`；运放暂存补丁仍为 `18b49ddd31c…`，未推送。此证据不扩大 T08–T10 的供电显隐、标准符合性或机械后端范围。

- 第 182 轮 [RLC 固定样式表](evidence/rlc-backends/README.md#spice-参考证据的复算规则)：Terra/medium 独立指出先剥离 CDATA 会漏掉有效 CSS；两份归档副本复现仅改样式也发回执。现先核真实样式表：CircuiTikZ 只认固定字体块且须留在根层，Schemdraw 不认样式表，父组内联样式也不接受。34 项相关回归通过，两份历史回执不变；未重跑后端或验证任意 SVG 可见性。双后端读取器、共享校验和专项测试五文件已独立签名提交 `ca2e413`；交接和其他增量仍在工作树，运放五文件的暂存补丁 `18b49ddd31c…` 原样保留，未重试其超时提交。

- 第 181 轮 [RLC 固定 SVG 的单一坐标系](evidence/rlc-backends/README.md#spice-参考证据的复算规则)：Terra/medium 只读复核发现旧根框校验没有约束图例父层。两份副本实际复现；现在拒绝嵌套 viewport、非绘图父层、局部命名空间重绑和无效根尺寸，普通分组与不实例化的定义对照仍通过。历史回执维持不变；不求值 CSS 或重跑后端。

- 第 180 轮[改用 GPT 子智能体](MODEL-ROUTING.md#第-180-轮起gpt-子智能体按任务分配已被第-190-轮取代)，停止派发 Flash。Terra/medium 的原页复核缺 `office`，由队长直接核对，不计为独立复核；Sol/high 独立复现两份 RLC SVG 的节点 0 图例只裁框仍出回执。两读器现核图例锚点入框，CircuiTikZ 另拒绝子段脱行或横距错位；历史回执不变，不取代实际接地或后端验收。30 项相关回归通过。

- 第 179 轮[S01467／S01579](SYMBOL-AUDIT.md#与非门-s01579非圆不是独立端子)区分输出逻辑反相与 SPICE 节点 0，SN7410 示例不提供 SN74HC00N 脚号。两份 NAND 固定归档另核四个非圆、门体与输出引线的接点；不把冻结的外缘接法排他化。63 项回归通过，旧回执不变，不证明供电显隐、标准尺寸或机械后端支持。

- 第 178 轮[比较器原页](SYMBOL-AUDIT.md#比较器-s01800s01801功能图元不是-lm393p-封装)确认 S01801 图在 PDF 32，LM339 备注续于 33；图面菱形不直接等同 LM393P 字面 `OC`。LM393P 全显归档核对两单元极性、OC 注记、R1/R2 位号行与 4.7 kΩ；旧回执不变，不将这些文字读数当作电气行为测量或标准核验。

- 第 177 轮 [ADC 功能与封装证据](SYMBOL-AUDIT.md#adc-s01793转换功能不是-ads8681w-端子定义)：GB/T 4728.13 PDF 28 底部为 S01793，AD573 备注续于 29；并行数字输出编号不是 ADS8681W 引脚定义。固定 ADC 归档回读核对完整脚名和所在域行；保留网名却把 `REFGND` 改为 `AGND`、互换功能或搬移整对文字均不能发回执。两项 Flash 委派未返回报告，不计作独立签署。

- 第 175 轮[封装固定网名回读](evidence/builtin-package-preview/README.md#独立回读)在原分组核验之外给三个回读器加 `--check-names`，四份归档分别核对 14／14／12／16 个实际文字槽位。改名保持分组仍返回不匹配；不把夹具电气声明或 `data-net` 当实读。147 项回归通过。第 176 轮再固定三个对照 IR 的原始字节摘要并加入回执；拒绝外传对照路径或用等义但重新编码的 IR 替代。检出规则保留三份 IR 的 LF 及封装 SVG 的原字节。149 项相关回归通过，旧回执、参考地范围、后端支持与严格门禁不变。

- 第 174 轮[交点记账 A/B](P2-ACCEPTANCE.md#交点一致性性能基线离线)：首条记录保留引用，补充字段按需记录。4,096 条观察的两种合成负载中位数下降，但一致重复负载 p95 高于基线；未设性能门槛或改写原样本。193 项回归通过，首次可读来源 ID、歧义及拒绝规则保留。

- 第 173 轮 [P2 交点字段一致性复测](P2-ACCEPTANCE.md#交点一致性性能基线离线)覆盖 2,048 对／4,096 条观察；判定相同但末对几何、点、桥或接触互斥时，两种输入顺序均拒绝，不返回部分分组。记录当前进程的时延、峰值 RSS 与工作树源码摘要，未覆盖旧基线；不是负载受控的前后对照，也不是 EDA／后端性能证据。

- 第 172 轮[交点一致性](standards-audit/connection-lines.md)补查同址明确触及／未触及：即使都有点且都判相接，也不接受相反观察；省略接触并非未触及。Reader 提示要求将争议放入一条观察和关联不确定性，只有独立局部依据不足时才把判定留为 `ambiguous`。211 项回归通过，仅 mock 检查提示发出，未派发模型或更改标准图样。

- 第 170 轮[同点观察一致性](standards-audit/connection-lines.md)：同一无序导线对和坐标收到互斥的明确几何（如 T 与 X）时，即使连接判定相同也拒绝；中间省略几何的记录不能擦掉已知观察。第 171 轮将同一规则扩到点／桥的明确有无；有点与无点 T 都判相接、直接弧桥与约定裸 X 都判不接，但同址不能同时采纳相反标记。逐字段保留已读观察，未辨清的中间记录不覆盖。不同地点、不同导线对及一致重复观察仍按既有规则。三种渲染入口与 SPICE 拒绝矛盾，不改原 IR 或各标准的局部图样定义。第 171 轮全量 `vp exec node --test tests scripts` **1425/1425**（约 152 秒），仅为工作树离线验证，不新增真实 Reader、机械后端、求解或安装证据。

- 第 169 轮[原页指引](SYMBOL-AUDIT.md#通用线圈-s00583区分弧列与磁芯)区分 S00583 的半圆主体、候选引线和相邻 S00585 的磁芯与下折端线；S00206 仍指向 GB/T 4728.2 PDF 61 中部，不借同页 S00205 的横向笔画。复核包清单与 manifest 随之更新，四份 SVG 不改；以前保存的 manifest 摘要只对旧包有效。两项 Flash 委派未返回报告，不计独立签署。

- 第 168 轮 [图元复核包](standards-audit/README.md#当前证据与放行差距)导出前拒绝非空目录，接收时核对四份 SVG、manifest 与可填写清单的六项名册。即使所有摘要正确，附加项也不能通过三种验包模式；不会打开或删除附加项。26 项相关回归通过，不扩大许可证据或严格放行。

- 第 167 轮 [RLC 双后端固定回读](evidence/rlc-backends/README.md#spice-参考证据的复算规则)拒绝父组显式隐藏、透明或裁切的网标；未使用定义内的同类声明不影响回读。31 项回归通过，两份历史回执一致。仅检查显式声明，不解释 CSS 样式表，未重跑后端。

- 第 165 轮 [S00016／S00017 原页与 R1 端点](standards-audit/connection-lines.md#空心端子与实心接点)：GB/T PDF 11、IEC 2025 快照 PDF 18–19 均示独立标记，无外引线。历史 CircuiTikZ 与 Schemdraw 的 R1 圆点实填，内置候选为白填充圈；回读与回归只证明固定图上端点，不解释交叉并网。第 166 轮 Reader 指令据此区分孤立实填端点和局部交点，mock 覆盖缺失提示的负例与修订后的正例；未改变核心拓扑规则或运行视觉模型。两项 Flash 委派均未返回报告，本轮原页观察不计作独立签署。

- 第 164 轮全量离线回归：Node `v26.14.0`、本地 Vite+ `1.6.0`，`vp exec node --test tests scripts` **1419/1419**（约 110 秒），四套几何／极性读回加安装包范围的 Python 回归 **22/22**；14 份本地标准摘要与只读格式／lint 检查通过。这是含已暂存和未提交改动的工作树验证，不是独立暂存树、当前安装包或 Host 实跑。T08 归档仍不能证明两种视图不同，T15 波形为历史求解的重放，T01–T18 仍仅为限定验收。运放五文件暂存摘要仍为 `18b49ddd31c…`，未重新发起超时的提交调用。

- 第 162 轮 [混合门归档回读](evidence/mixed-gates-source/README.md)统一使用定义预处理，CDATA 中的伪标签和显式隐藏的绘图不能发回执。37 项回归通过，三份历史归档复算一致；不求值 CSS、不新增后端执行或扩大 T18。第 163 轮另核 CircuiTikZ 下划线矩形的基线与后段文字锚点，移远后段不再通过，三份回执未改。

- 第 161 轮 [固定 RLC 波形归档](evidence/rlc-ngspice-waveform/README.md)可用只读 CLI 依次核对冻结输入、摘要、raw→样本及解析数值判定；两份历史记录复得 5,021／3 个样本，未调用 ngspice 或 Host runner。

- 第 160 轮 [GB/T 矩形门原页](standards-audit/gbt-4728-symbols.md)：S01566/S01567 图在 PDF 54，AND 属性续在 55；A00269 要求补引线，左入右出是默认而非强制；A00270 只直接列通用框。新增 mock 核对 Reader 不从左右位置或输入省略号猜角色与脚数。两项 Flash 委派未返回报告，未运行视觉模型或修改渲染与严格门禁。

- 第 159 轮 [S00567 电容比例对照](SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)：GB/T 4728.4 PDF 8 与 IEC 2025 快照 PDF 511 的插图目测板长／板缝约 5:1；内置 3:1，历史双后端约 3:1／2.78:1。记录差异，未把点阵当作尺寸要求、重跑后端或改变图元和审批范围。

- 第 158 轮 [EDA 去标识档案核对](P2-ACCEPTANCE.md#显式多页绑定原型离线)补查工程页清单、导出名和两页原清单记载的器件计数；原清单若声称分组核验失败，即使当前组匹配也拒绝。两个历史档案通过，35 项相关回归通过。单页未记录导出器件计数，不补造结果；未打开客户端或取得原始 `.enet`。

- 第 157 轮 [特殊封装归档](evidence/builtin-package-preview/README.md#独立回读)共用可见性与位置准入：不按原坐标接纳被 SVG 父组移位、隐藏或裁切的网标，也不尝试求值 CSS。SN74HC00N、LM393P、ADS8681W 的四份历史回执复算一致，55 项相关回归通过；不扩大 T08–T10 或机械后端范围。

- 第 154 轮 [无源锚点关联](evidence/rlc-backends/README.md#无源端子的几何与文字关联)：CircuiTikZ 的历史平移量需加固定档案的文字原点，才可与引线位置比较。回归拒绝实际落在内侧和全行等量错位的标签；第 155 轮确认 CircuiTikZ 的 `VOUT` 后缀单独移位也不能生成回执。历史回执仍匹配，不重跑后端或认定导通。

- 第 153 轮 [IEC 线路图元原页补核](standards-audit/connection-lines.md#线束入口的输入边界)：S01414 斜笔朝接点而非流向；S01415 也可表示仅共用图面空间的多条连接线，不能凭该图形并网。Host mock 核对新增 Reader 指令送达；未调用模型，未改 IR 或连通性判定。

- 第 152 轮 [RLC 标签回读](evidence/rlc-backends/README.md#spice-参考证据的复算规则)只接受不超过 256 KiB 的有效 UTF-8，两后端直接复算历史回执，50 项离线回归通过。未重跑机械后端；保留上一轮运放的独立暂存范围。两项 Flash 委派未返回报告。

- 第 150 轮复看 [SPST 原页与 A00060](SYMBOL-AUDIT.md#单刀开关已知位置不等于常态)：IEC 铰接小圆不能作为固定触点圆或双环依据。内置几何审计忽略未实例化内容，拒绝只藏于定义的刀片和圆环；未更改预览或严格门禁。

- 第 149 轮 [安装包范围复验](standards-audit/licence.md#安装归档范围复核)：历史 `7935455b30af…` 的 86 成员及 441,486 字节压缩包匹配路径门禁，回执绑定原压缩字节。合成档案拒绝大小写别名、文件与目录冲突、尾点及设备名。历史包与当前 checkout 的进一步比对等待审批超时未执行，不能当作新包或安装证据。

- 第 147 轮复看 [GB/T 4728.3 的 S00021／S00022](standards-audit/connection-lines.md)：相反侧错开的双 T 与带点四臂为同一连接的两种形式。合成验证得到逐字节相同的三电阻 SPICE；把四臂接点去掉后，未核实画法的裸 X 不可导出。不新增 Reader、求解或签署证据。

- [SN74HC00N 固定归档](evidence/builtin-package-preview/README.md#独立回读)两份回执从有界、严格 UTF-8 的同一份输入字节复算；藏于 `<defs>`、未实例化的 `<symbol>`、注释或 CDATA 的唯一网标不再被采纳；共享读取器拒绝混合定义错序闭合，并不展开 `<use>`。固定文字槽另核对标题、脚号与同行网标，拒绝错行、同位重复及选中标签在预期画布高度外的样本；这不证明导线几何和供电显隐。第 145 轮两项 Flash 委派未返回报告。

- 第 139 轮全量离线回归：Node `v26.14.0`、本地 Vite+ `1.6.0`，`vp exec node --test tests scripts` **1400/1400**（约 147 秒）；三套无源几何加包范围的 Python 回归 **16/16**，14 份标准原件摘要、一份历史 `op` 回执与 18 项内置候选几何基线均复核一致。首次全量检查发现历史工作台 TeX 回归仍要求旧极性相对定位；改为锁定下载摘要并只允许 V1 的两条显式注记差异后全量通过。这是当前工作树验证，不是签署提交、重装、实际工作台下载或重跑后端；T01–T18 限定验收不变。

- [S00555 原页与候选](SYMBOL-AUDIT.md#s00555通用电阻内置-svg待核验)：GB/T §4.4/§4.6 分开规定含义、比例与内在端子。复看两份原页仅作视觉对照，未求出规范模数或容差；R1 固定审计拒绝保留宽高比但缩小本体的副本，不改绘制或放行状态。[无源样式覆盖](RENDER-EXECUTION.md#无源图元的样式覆盖)另拒绝不可兑现的变体请求，既有家族选择和默认输出不变。理想电压源同样拒绝 `cell`／`battery`；GB/T 的 S01423 长短线与 S00206 圆体分属不同图样和应用类别。固定 V1 内置审计另拒绝漏画或换侧的极性注记；两份历史机械 SVG 回读也分别核对四个标题数值与单位，[L1 补测](evidence/rlc-backends/README.md#通用线圈实际矢量几何)区分曲线回退和相邻半圆。均未改变历史回执或严格状态。通用候选直接渲染时不忽略针对其类型的覆盖，也不因此改变 Host 覆盖范围。
- [EDA 固定档案](P2-ACCEPTANCE.md#显式多页绑定原型离线)另核器件和封装标识，不能只凭网组匹配。两份去标识记录通过；原件只校对已记录元数据，未下载落盘，也未新增真实客户端或 PCB 取证。两页平面投影区分源页码与封套实例路径，改变合法来源页码不影响输出，独立单页限制仍保留。原始 `.enet` 复核可附独立的预期摘要，不同字节不解码、不报告分组；只用合成原件测试，Windows-native 探测未发现可用客户端会话。
- [C1 一般电容审计](SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)按 GB/T 4728.4 原图把极性／调节限定符与通用极板分开。固定内置回读拒绝附加限定笔画、替换数值的极性标及两板同幅改长；未改变实画、冻结读数、两个机械归档或严格放行。
- [IEEE 991 图 17/18 补核](standards-audit/connection-lines.md#独立核对补充iec-与-ieee)：同图可混用无点 T 与多路带点接点；图 18 的明示互引不等于见间隙就合网。画法提示只从确有 X 几何的无冲突站点取证；局部判定也不把几何缺失当作裸 X。直接点桥判定、旧图例、严格门禁与真实 Reader 状态不改；回归另确认同一 T 同时报实心接点和可见跨线弧时，保留冲突和问号，继续拒绝机械源码与 SPICE。
- [固定 RLC 双后端文字回读](evidence/rlc-backends/README.md#spice-参考证据的复算规则)不再只按标题顺序配对；拒绝网标一致却互换 C1／L1 标题或标题脱离本行的合成副本，两份真实归档回执仍一致。两条 Flash 独立复核均未返回结论，不计入签署。
- [拓扑状态回归](ACCEPTANCE.md#有限-erc-与共享拓扑错误离线)：可定位的矛盾仍保留诊断分组，但点／弧桥与声明矛盾、端子网冲突都令 `safe_for_full_netlist` 为假，不改变拓扑或替代后续 SPICE 门禁。
- [IEC 地类与仿真参考](SYMBOL-AUDIT.md#仿真参考不等同于接地)：本地快照确认保护接地和功能接地引用一般接地图元，但不证实外部线迹连接。Reader mock 仅检查指令送达；合成 `PE`／`FE`／`GND` 分属三网，显式选择 `VOUT` 才产生节点 0，未执行机械后端或求解器。SPICE 导出和仿真准备另拒绝仅声明、没有导出端子使用的节点 0；不保证整个电路可求解。显示节点 0 的图例超长时，[三个入口统一拒绝](SYMBOL-AUDIT.md#仿真参考不等同于接地)，不截短网名或自动隐藏；显式隐藏时端子网标仍完整。
- [IEEE 991 原页视觉补核](standards-audit/ieee-logic-symbols.md#6-原页视觉补核与实施边界)将分布 AND／OR 矩形内的菱形限定符、独立三输入矩形与门示例与特征形几何分开。续查图 31 所引样例是矩形门，且否定圈所在端不同；§6.4.1.5 另区分端子号留白、实际断线和多物理脚的支持映射。Reader 指令仅由 mock 验证送达，未跑视觉识读或改变 IR、图元放行。[混合门冻结归档](evidence/mixed-gates-source/README.md#本轮获授权执行结果)另排除未使用 SVG 定义里的虚假可见标记，三份历史回执均复算一致。含逻辑门的 Schemdraw 文本模式另拒绝会拆行的网标，不更改冻结候选或声称重新执行。新增的混合门 `labels` 离线检查另核归一化后的逐端子网名与参考标签，不以分组一致代替文字一致。两个候选门体同时邻接一个端子点时拒绝，不以最近距离决定端子归属。
- [有限 ERC 离线回归](ACCEPTANCE.md#有限-erc-与共享拓扑错误离线)复现并修复共享分析已判无效但 ERC 仍报告通过的情况；留存引用错误、同点冲突、判定与观察冲突三类对照。只改诊断，不改变 IR 或端子分组。
- [包范围复核](standards-audit/licence.md#安装归档范围复核)实际构建并列出候选 tarball 的 86 个普通文件，记录打包工具自动纳入的两个 README，确认本地标准原件、原件摘要台账及图元复核包不在其中。该检查只覆盖当时工作树的归档条目，未安装或发放。`--match-checkout` 在合成归档中验证同名同长替换会被拒绝；该轮之后已真实重打包并复核（审计基线 `656ea6f` 为 97 成员／493,926 字节，见[包台账](PACKAGE-LEDGER.md)；第 234／237／253 轮记录为 87 成员／458,540 字节），不能引用旧摘要代表现在的工作树。
- [交付源文件字节检查](../scripts/delivery-source-integrity.test.mjs)核对固定 v1 清单和其中 46 个非缓存文件；原清单的 12 项 Python 字节码不作为检出依赖。证实原 Git 属性在模拟 `core.autocrlf=true` 时会改写部分归档证据；现固定 RLC、混合门归档的受摘要约束源码／SVG、RLC 仿真输入及波形样本保留原字节。只验证 Git 转换规则与离线回执，不是 Windows 客户端实测。

- [标准证据与放行差距](standards-audit/README.md#当前证据与放行差距)汇总已复算与仍需授权的边界。[14 份本地原件的 SHA-256](standards-audit/reference-files.sha256)用于再复核时识别同一份文件。复核包逐条携带预期摘要、只读台账不打开 PDF；摘要不包含原页或授权，不倒签以往观察。当前有 17 条技术记录、18 项内置几何读数（含 LM393P 全显的双单元和共享供电、ADS8681W 的 16 个编号脚及 T／X 图例实心点）；许可已由项目所有者确认（2026-12-07），技术原页签署仍待独立审核，严格预设没有放行实例。`builtin_geometry_checks` 将每个内置读数关联到唯一技术记录；历史机械产物不借用这批读数。内置读数拒绝 SVG `transform`，RLC 各单分组读数也拒绝重复位号，不能借用第一份图形；SPST 开、闭样件另核左右网标与夹具逐脚映射，避免只因刀片和引线正确就接受换侧的标签；原 18 项基线不改。运行时的类型索引拒绝同一记录 ID 对应多条笔记；坏名录只省略该可选索引，仍不影响渲染或放行状态。复核包为四份内置 SVG 附实际摘要、固定输入原字节摘要及渲染选项，按位号关联技术记录；`--replay-local` 用本地固定配方在内存复画四份 SVG 并与清单一起比对，不采用待验包的选项或路径，不据此确认完整实现或依赖摘要；候选引用须同条目号、同实际参考版次，单有同号或目标版次匹配仍只作对照；排除包中未画的电流源和接地图形；签署记录不等于核准实现。[离线验包](../scripts/verify-glyph-review-pack.mjs)默认用所附 manifest 校验四份 SVG 的长度和摘要。可另用包外保存的 `manifest_sha256` 固定参考条目及 SVG 摘要的原始字节；本地固定配方复画也不核验签名、PDF 或可编辑清单内容。固定 RLC 的四条几何读数还核对引线到实际端子圆心；检查只锁定内置候选，不替代两个机械产物的独立回读。[归档无源关联](evidence/rlc-backends/README.md#无源端子的几何与文字关联)逐后端比对几何／文字回执与 SVG 字节，并分开核查圆心及标签行。[固定 RLC 电压源回读](evidence/rlc-backends/README.md#电压源极性标记的后端差异)用[固定摘要的 SVG 位置回执](evidence/rlc-backends/voltage-polarity.json)复算出历史 CircuiTikZ 两标均在圆右侧而 Schemdraw 左右分置，已撤回原「分别在 VIN／GND 侧」说法。现已定位历史 TeX 的相对 `node[pos=...]`，把生成器改为附在电压源行的两条独立坐标注记。源码回归通过；当前 TeX 源码已在 bwrap 隔离编译并从实际 SVG 回读为左 `+`、右 `−`（[当前构建证据](evidence/rlc-current-2026-12-06/README.md)）；仍未在 Host 受信 runner 复跑，旧归档不重写。`switch-geometry-review` 独立复现 SPST 读数可漏掉错位；现绑定到 SW1 声明态、内侧圆环及引线，并锁定候选跨距，不作常态或标准尺寸判定。`gate-lead-audit-review` 独立复算固定 AND／OR 四种变体的 12 个引线内端，均落在轮廓上；四种变体现在均有引线接点回归。`line-evidence-next` 复核发现弧桥未辨明的 T 缺少覆盖，现已增加解析、拓扑、预览和导出对照；[错开双 T](standards-audit/connection-lines.md#gbt-698812024-绘制依据)另验两处观察独立，任一端点不清时不以另一个明确端点补证。同一线迹对在完全相同坐标的相反判定由共享拓扑拒绝，换 ID 或对调线序无效；原始观察不改写，不推断无坐标或邻近点是同一位置。同时要求同一线迹对的相反确定判定能分别定位；省略任一位置不再放行。离线画法提示复用站点规则：重复计一次，互斥读数或无法分别定位的重复线对不计，不升格为已确认约定。[分开与重复表示](standards-audit/connection-lines.md#同一器件分开表示不等于并网)明确区分器件归属、脚号和网络，重复位号不当作连接证据；仅 Host mock，不是识别实测。图片 Reader 不再接受无局部观测支撑的确定交点或自报已核实的画法；mock 正反例保留了明确圆点、人工确认与原生结构化 IR 的边界，未重跑视觉模型。`reader-crossing-claims-review` 另复现直传 IR 仍能把无局部观测的确定交点当成已决，并可随调用方提供的 `author-confirmed` 状态通过网表检查。现已在共享分析层阻断带明确图片来源或 Reader 来源记录的此类直传 IR；原生结构化声明及既有人工确认流程保持兼容。标作结构化且无 Reader 来源的数据仍按用户声明处理；来源／确认元数据没有身份签名，不宣称解决任意伪报来源或状态。`image-crossing-compat` 只读抽取 31 份已跟踪 v1 IR，均通过共享分析且未命中新拒绝；新拒绝的证据来自合成回归。无根据的确定结论会报错，并在诊断中显示未决，但不会为无效输入自动补写不确定项或签发修订。
- 独立的 EDA 来源页码实现与测试已本地提交 `d408ff1`（两文件，提交后暂存区当时为空）。以往大范围工作树改动未混入这笔提交；共享文档也仍在工作树。**RLC／运放／特殊器件归档回读** 的共享预处理和独立测试已提交 `6d52a03`、`224d82f`：嵌套 `defs` 与未实例化 `symbol` 均跳过，不以隐藏图例作证。特殊器件调用方增量仍在工作树；第 151 轮运放读回、分组验证、供电回放、测试和该专项说明合计五文件单独暂存，98 项离线回归通过。提交调用收到 `review-timeout`，未获得额外权限；回读确认 HEAD 仍为 `224d82f`，暂存补丁 SHA-256 为 `18b49ddd31c8832b412a1e6810a291e0695dc0dda244ff03596d850ba7ce3b27`。未重试，不把此回执归为签名失败。旧归档仍用原始 SVG 字节计算摘要。运放回读另拒绝镜像群组及局部网标坐标脱离；Schemdraw 的 `+` 缺横笔或偏离时也不接受；回读路径与 stdin 都只接受不超过 256 KiB 的有效 UTF-8，避免无效字节被替换后发回执。运放分组核验也拒绝同一回执里互相矛盾的 U1 标签、供电显隐和节点 0 图例。八份历史回执不变，IEC A00352 对 ±1 可省略数字的原页说明已补录；未据此放行。第 133 轮因 1Password 错误保留的 RLC 11 文件增量已于恢复后签名提交 `95ff6fa`，未改签名配置或绕过门禁。共享 SVG 两文件随即独立签名提交 `224d82f`；两提交的范围已复核，增量相关工作树回归 101/101，独立暂存树的快照验证调用因审批超时未执行。接下来分范围检查 **交点与 Reader 输入、混合门归档、内置图元出处及显示策略、候选几何与复核包**，共享文档不混进实现提交；不把工作树验证写成发布或安装证据。[交点预览](standards-audit/connection-lines.md#线束入口的输入边界)还保留 `other`／`collinear` 的判定文字，不把两类几何画成 X；这是显示调整，不是识别证据。[复核问题归属回归](ACCEPTANCE.md#t07-交点问题归属离线)对齐核心与工作台：只以唯一、开放的问题支持未决交点；人工确认不会顺带关闭归属不明的证据。
- 第 41 轮按 `default/normal` 恢复使用 `dsh-opencode-go/deepseek-v4.1-flash/high`：`glyph-standard-gap` 独立复现矩形 AND 的读数会借用 OR 门体；已为两门分别绑定位号和门内标记，并补负例。`supply-visibility-review` 在固定器件夹具上确认 `ground_references` 关闭的是节点 0 图例，不是端子网标；已补 T10 数字逻辑默认与显式显示的回归。此技术复核不等于标准签署或许可；团队派发成功也不证明 Git 工具审查服务恢复。

## 继续顺序（type:progress）

2026-12-02 接手优先级：先按本地标准原件推进逐图元、逐线路规则及逐后端核对。[GB/T 理想电压源](SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)只修订内置 SVG 候选；[线路审计](standards-audit/connection-lines.md)修正 T 形接点在内置图例中的形状。[IEC 非严格电压源候选](SYMBOL-AUDIT.md#理想电压源-s00206iec-非严格-svg)另用 2025-06-03 快照核对并披露实际版次。[通用电流源预览](SYMBOL-AUDIT.md#理想电流源-s00205通用-svg)由独立复核确认主体构型，方向约定仍待核。[通用电容](SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)追加双后端历史 SVG 极板和引线回读，不执行后端。[通用线圈](SYMBOL-AUDIT.md#通用线圈-s00583区分弧列与磁芯)用固定摘要机械 SVG 复算两种轮廓及轴线端点；`archived-coil-vector` 独立复算与机器回执一致。CircuiTikZ 的轴线偏差不等于断路，Schemdraw 的四弧和弧径也不是标准尺寸。[仿真节点 0](SYMBOL-AUDIT.md#仿真参考不等同于接地)的内置 SVG 改为纯文字，不从 `spice_ground` 推断物理接地。[运放标准与归档](SYMBOL-AUDIT.md#运放-s01782输入角色与候选轮廓分开)区分输入角色和轮廓，旧 SVG 的八份回执仍可重算。[RLC 归档回读](evidence/rlc-backends/README.md#spice-参考证据的复算规则)还校验参考图例唯一性与产物摘要；两份历史执行校验输出可复算，含重复键的执行回执在读取对应产物前即被拒绝。[线束入口](standards-audit/connection-lines.md#线束入口的输入边界)已补 Reader 指令与 mock 回归，未重新识图。各项均不改变连通性、严格预设门禁或机械源码。下列 Reader 实拍与 ego 工作暂缓，等待用户恢复该取证路径；P0/P1/P2 的既有退出条件不变。

1. **P0-3 闭环优先**：按[真图 Reader 验收规程](READER-ACCEPTANCE.md)用[可打印 RLC 母本](evidence/reader-review-fixture/README.md)采集同纸本照片，先独立盲标，以已授权路由在安装后工作台串起实际派发、人工复核、Default 重绘与拒绝分支。不对低清裁片做无依据的确认。已用[发行版离线探针](READER-ACCEPTANCE.md#离线核查单次-llm-请求边界)验证直接单次请求的白名单接缝；该白名单未接入默认 Native Spawn；另有[原生 Reader 隔离探针](READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)以实际本地附件库和假适配器验证 IR 后置门禁，亦实测已派发 Reader 子 Agent 收到取消并注销、重复 JSON 键的回执被拒绝。真实盲读仍未完成。存档照片和 RLC 的新[复核面板](READER-ACCEPTANCE.md#本地复核回放与安装后取证)已用实际 Host 操作层本地回放；之后用延迟回执验证旧 Reader/确认不覆盖新草稿，会话切换后不接收旧文件，无图不冒充新 IR；复核区的本地 PNG 对照不上传、不产生决议，真实页面未测；照片的 [Default 预览](evidence/reader-photo/preview.svg)保留四个端子网标和两个待定交点；现有 Web 已由用户在代理浏览器完成认证，[结构化文本工作台](evidence/workbench-live-text/README.md)已跑通；既有真实照片 IR 在[同一真实工作台](evidence/workbench-live-photo-archive/README.md)已重绘并验证未决网表拒绝，文件选择工具未通过，不能代替新一轮 Reader 与人工复核；新版[隔离归档安装](HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)已修复默认配置并通过原生 Reader 探针，但未跑已连接工作台或真图 E2E。
2. **P0-0/P0-4**：在 Windows 验证命令与 Desktop 窗口，保留 Linux/Windows 安装范围；新版[自动释放](HOST-ACCEPTANCE.md#rc5-有界自动激活)已有发行版 AgentLoop、原生工具执行器和假适配器探针；仍需在实际安装及真实模型路由复验；[T17](HOST-ACCEPTANCE.md#t17发行版-loader-重载期间的-reader-作业)新增临时 profile 的真实 ConfigEditor 落盘、重载及回读；实际工作台保存、原生子作业仍待验收。[T16 投影器](TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)已修正空工具头与缺号拒绝；[三组对照检查](TOKEN-BASELINE.md#三组脱敏记录的对照检查)发现旧版 idle/always 缓存读各缺一轮，已更正汇报；[rc.5 假适配器入口复验](TOKEN-BASELINE.md#rc5-离线适配器入口复验)新增三种工具更新能力下的声明、提示与 auto 释放实测，但无真实新版 Token。[系统提示历史对照](TOKEN-BASELINE.md#启用系统提示历史时的轮末边界)发现轮末释放与历史内容清除不同；插件已接入单次重建；rc.5 本地假适配器复验清除旧项、下一轮不重复，[新候选](evidence/t16-three-arm/installed-request-series.json)已通过 WSL 隔离安装及同样回放，实际 Web 和真实路由仍待确认。旧版十轮基线不代表新版用量。
3. **P0-2/P1-2**：[结构化文本](TEXT-AUTHORING.md)在离线 CLI 和 rc.5 原生命令／工具回放可从固定 RLC 直接生成同一 IR、SVG 预览与候选源码；[真实工作台](evidence/workbench-live-text/README.md)已实际下载两种源码与 IR，并核对取消替换和无效文本不会丢失原稿。[真实自然语言冒烟](evidence/rc5-live-text-go/README.md)已在隔离 Host 得到 SVG 与两份候选源码的成功回执；只保留脱敏转录。仍需归档同一次的图源、在授权下执行后端并核对产物。固定 RLC `tran`/`ac` 的[输入与运行范围](SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已按摘要冻结，已有[只读转换与数值核验](SIMULATION-ACCEPTANCE.md#只读转换-ngspice-文本波形)；[Linux 无害隔离预检](SIMULATION-ACCEPTANCE.md#linux-隔离预检不执行求解器)实测只读挂载与命名空间；用户本轮授权后已在同类隔离下实际执行两份冻结输入，`tran` 5,021 行、`ac` 3 行经列名转换后均 `matches: true`（[波形证据](evidence/rlc-ngspice-waveform/README.md)）。[只读回归](../scripts/rlc-waveform-decks.test.mjs)从归档原始输出逐项复算样本与解析判定；`op` 回执与波形 JSON 均拒绝重复键（包括解码同名）；历史 `op` 回执离线复算一致。波形检查另用 95,001 行合成数据核对密集输入仍在既有上限内。第 271 轮已在 bwrap 重跑固定 RLC `op`，`.op` 值与归档一致（[复跑](evidence/rlc-ngspice/repro-2026-12-06.json)）；`tran`/`ac` 未重跑；仍非 Host 受信 runner。
4. **P1-1/P1-3**：逐项审计独立实作的 glyph，[AND/OR 三份固定源码](evidence/mixed-gates-source/README.md#本轮获授权执行结果)已在隔离目录实际编译/运行，并从实际 SVG 回读六组端子与门形（非 Host 受信 runner），特殊器件机械后端仍缺；工作台 AND/OR 分类及类型覆盖已在绑定回放验证，Host 已支持 AND/OR 按位号覆盖，并验证新源码摘要单独授权；位号控件已用真实 Host 本地回放；安装后视觉核对及符号变体覆盖待做；[拓扑审计角色](HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)已在实际 Spawn 与假适配器验证，子 Session 仍可见全局工具，但 rc.5 实测拒绝子 Session 再派发拓扑审计（Reader 共用单层 Spawn 限制）；成功作业可回报宿主实际记录的子消息输出 Token；[隔离权限实验](HOST-ACCEPTANCE.md#rc5-原生子会话权限与逐请求上限探针)验证指定原生子会话能在首轮前限制工具、逐请求传递输出上限；[冷恢复反例](HOST-ACCEPTANCE.md#delivery-caller-冷恢复反例)已证实 `delivery: caller` 可续跑，首次临时工具限制和 `maxTokens` 不保留；生产不能采用仅在启动时限制的接法。包内已导出 [child-policy](../src/policies/child-policy.js)，[安装后回执](evidence/native-spawn-policy/installed-child-preset.json)确认该导出在归档安装后可解析且行为不变，`SPAWN_PRESET_UNAVAILABLE` 在配置 preset 缺失时拒绝启动；[受限 preset 正对照](HOST-ACCEPTANCE.md#命名受限-preset冷恢复正对照)已验证冷恢复与定义缺失时拒绝；[同名替换探针](HOST-ACCEPTANCE.md#同名-preset-替换时拒绝冷恢复)验证了独立门禁可按活动模块列表拒绝空定义；还需绑定受信定义和验收生产失败回退。合成计数不替代真实角色预设、权限、用量或预算，也不把开发团队当作产品角色证据。
5. **P2**：按[独立验收计划](P2-ACCEPTANCE.md)推进多页、复杂模型、EDA 回读、性能和扩展图元；独立封套原型已对固定三实例做端子分组，并以 GB/T 6988.1 §5.8／图 9 对照两页互引与显式端口绑定的区别；不动 v1 IR、Host 或 SPICE；完整 IR/SPICE 文本基准已做 WSL2 前后对照；[多页绑定基线](P2-ACCEPTANCE.md#多页声明绑定性能基线离线)实测至 16 实例、2,048 局部网，独立核对 4,064 个端子。独立于计时的 CLI 回归随后验证 4,096 端子和 4,096 条观察同时达到上限时仍完整分组，任一类多一条均无部分输出。八层合成回归另外核对局部网改名、反向与混合绑定、断链和第九层拒绝；独立静态复核的建议已由队长补例并实测。解析后封套另测全局和父子绑定各 512 条可同时成立，单类增加到 513 时拒绝；无新客户端取证。[独立 Node 进程 CLI 基线](P2-ACCEPTANCE.md#从文件启动-cli-的独立基线)保留三档各 11 个墙钟样本及输入／输出摘要，可复算分组、不可重现相同时延；不是端到端 EDA 性能。[交点一致性基线](P2-ACCEPTANCE.md#交点一致性性能基线离线)另测 4,096 个已定位观察，验证末对同点冲突和缺定位拒绝；时延只属合成观察层，不是整体性能结论。侧车 `0.4.2`/`0.4.4` 已对固定 R/C 做[独立版本落盘与回读](evidence/eprj3-passive/README.md#044-独立复跑)；`0.4.4` 另对[无源 RLC](evidence/eprj3-passive/README.md#044-单页无源-rlc-扩展)确认八端子、四网与一个 REF 标志。[固定工程重建入口](evidence/eprj3-passive/README.md#重建客户端专用测试工程)已补齐旧临时夹具丢失后的复现。[两页平面导出](P2-ACCEPTANCE.md#显式绑定封套导出为两页平面工程)另绑定重复实例的两个网并隔离同名局部网，实际落盘回读 8/8 端子。固定平面夹具已经由真实客户端读回；未验证客户端对原始跨页绑定及层次的解析，也未完成端到端性能测量。固定 ENET 门禁与历史组比较均已补合成负例：匿名或 `#` 前缀的多引脚记录不可当作注记跳过。历史组比较另拒绝重复位号、重复 JSON 键与自相矛盾的期望分组，不代替原始文件核验。固定单页与两页夹具的原始 `.enet` 已落盘（`9692dbd3…`／`07417d39…`）并通过分组核对；其他夹具或客户端版本仍待导出，再按[客户端全工程验收](evidence/eprj3-passive/README.md#windows-客户端全工程网表验收)比较全部端子。
6. 更新证据后再判定 DoD。[台账回归](../scripts/acceptance-ledger.test.mjs)只核对 T01–T18 场景编号、状态合计和证据引用，不能替代复跑或签署。未完成前保留总体目标；仅提交已验证增量，不推送。
