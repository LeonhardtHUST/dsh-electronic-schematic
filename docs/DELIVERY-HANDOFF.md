# 交付交接

## 当前状态（type:state）

第 82 轮起点为 `103820a`（第 81 轮 docs-only 检查点），两处修复已在 `806ab48` 本地提交，未推送；文档变更以 Git 历史为准。第 82 轮在隔离 `DSH_HOME=/tmp/dsh-host-e2e.eh3hYA`（profile `host-e2e`，由 shipped web 模板创建）完成安装（`action=installed`、5/5）、Client 激活、工作台、示例、Validate、报告/CSV/ERC/仿真请求/网表/内置 SVG Render 与卸载清理，并修复 Client `remote.commands` inject 与 `resolvePreset` 缺省 `element` 两处缺陷。Client 重建后 45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`（第 81 轮的 45,600 字节/`3b16a9d8…` 只对应旧构建）。第 83 轮从干净 HEAD `57935d4` 构建候选归档（229,294 字节、SHA-256 `18b0debc…`、108 个普通条目），在隔离 `DSH_HOME=/tmp/dsh-archive-e2e.binHPm` 的 profile `archive-e2e` 以 `--from` 安装（checks 4 pass + `client_artifact=skip`），已安装 Client 复算为 `10e5731b…` 且与本地一致；DSH `0.2.2-rc.5` 页面 DOM 含 "Schematic workbench"、boot entries 含本插件；随后已卸载并停止实例。第 84 轮在隔离环境直接执行固定 RLC 的 Schemdraw 0.23 与 CircuiTikZ（TeX Live 2023/dvisvgm 3.2.1），两份实际 SVG 可打开且独立回读为同一 3 组端子；另取得真实 `ngspice-42` 的显式 `op` 回执与离线核对。据此 T01/T18 升为限定 `PASS`（固定 RLC、非 Host runner），T15 保持限定 `PASS`。回归：`vp run test` 884/884、`vp check` 151 个文件格式合格且 103 个文件无 lint 告警、`vp run verify:client` 通过、delivery manifest 46 项 PASS。未接触用户 `/root/.dsh/profiles/web`，未重启用户实例；用户 profile、Windows、`/schematic {"action":"status"}` 命令、真实模型、其他器件和 Host 受信 runner 仍未验证。

第 84 轮另在真实 DSH home 的专用 profile `schematic-acceptance` 完成安装（5/5、归档 417,916 B / `f39e7626…`）、页面工作台/boot entry 与官方卸载清理；第 86 轮在 Windows DSH Desktop rc.5 的专用 profile 完成 tarball 安装、Web 工作台加载与卸载（Client 45,618 B / `10e5731b…`）；未登录模型、未做命令/Reader，Windows 后端未测。

真实 Reader 已取得[固定 RLC PNG 的候选 IR 与本地重绘证据](evidence/reader-rlc/README.md)：在 Linux 的 DSH rc.5 测试会话从聊天命令上传 PNG，经 OpenCode Go / `deepseek-v4.1-flash` 成功返回 `provisional` IR。此前为这次取证用插件管理器在 `web` profile 启用了工作区链接，并使用后续已停止的测试实例；不能把这一链接配置当作候选归档验收或隔离 profile。此轮没有重启当前 GUI；修复后的 SVG 为离线复跑，未在运行中的 Host 重新加载。仍需指定样本与人工复核，T16 未采集。

候选包没有固定摘要：第 72 轮摘要 `5ed29f48…` 在本机已不可取得，需由 `install-plugin` 现场重新打包；第 83 轮归档 SHA-256 `18b0debc…` 只对应干净 HEAD 构建的这一份产物，重新构建或打包会变化，用户 profile 安装前仍需现场复算。T01–T18 现为 **19 项限定 `PASS`、0 项 `BLOCKED`、0 项 `NOT_IMPLEMENTED`**，总体 DoD 未达到。详见[第 82 轮检查点](CHECKPOINT-82.md)、[第 83 轮检查点](CHECKPOINT-83.md)与[第 84 轮检查点](CHECKPOINT-84.md)。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按 [功能矩阵](FEATURE-MATRIX.md) 与 [T01–T18 证据表](ACCEPTANCE.md) 推进，不将测试数量或截图作为总体完成凭据。真实渲染、图片识读、Token、仿真和角色均须保留实际证据；长期范围还包括完整器件库和 P2。

## 已试方案与限制（type:dead-end）

内置 SVG 已在 Chromium 打开并核对 RLC 标注，但不能代替 CircuiTikZ/Schemdraw 产物；同一输入的拓扑指纹也不能代替独立回读。Docker 客户端存在，最近一次探测未能连接 Linux engine；没有启动它或安装依赖。第 81 轮 `probe-environment` 显示 `pdflatex`、`dvisvgm`、`ngspice` ENOENT，Schemdraw 与 jsonschema 未安装；第 84 轮已在隔离环境安装 Schemdraw 0.23、TeX Live 2023/dvisvgm 3.2.1 与 ngspice-42，并完成固定 RLC 证据。Host 受信 runner 和逐次授权仍未接通，默认安装安全拒绝执行；其他器件与真实图片/模型仍未验证。详细边界见 [环境记录](ENVIRONMENT.md) 和 [执行边界](RENDER-EXECUTION.md)。

## 继续顺序（type:progress）

1. **用户专用 profile + Windows**：第 84 轮完成 Linux 真实 home 专用 profile 安装/加载/卸载；第 86 轮完成 Windows DSH Desktop rc.5 专用 profile 的 tarball 安装、Web 工作台加载与卸载（[证据](evidence/windows-host/README.md)）。仍未测用户 profile 的命令/模型路径、Windows 命令/Desktop 窗口和 Windows 后端执行。
2. **固定 RLC 双后端（已完成，限定）**：第 84 轮已在隔离环境直接执行 Schemdraw 0.23 与 CircuiTikZ，保存源码、实际 SVG、工具版本、回执，并从实际产物独立回读端子组与参考地（见[第 84 轮检查点](CHECKPOINT-84.md)与[证据目录](evidence/rlc-backends/README.md)）。仍缺 Host 受信 runner、运放/逻辑门等其他器件与 Windows/用户 profile 证据；这些不得由固定 RLC 结果外推。
3. 按[真图 Reader 验收规程](READER-ACCEPTANCE.md)准备 T03/T07 指定样本及独立标注；复用已验证的 OpenCode Go 视觉路由，在测试会话记录实际派发、人工确认及安装后重绘，保留源观察、不确定性与人工修订记录。
4. **T16 已能投影真实会话日志**：第 85 轮用单轮 auto 试跑验证 `assistant/message` 用量与 `request/header` 工具快照，得到 20,045 输入/132 输出 Token（[证据](evidence/t16-smoke/README.md)、[检查点](CHECKPOINT-85.md)）。仍按 [T16 采集规程](TOKEN-BASELINE.md)用隔离 `DSH_HOME` + 启动 `--patch` 分别固定 off/auto/always，各采十轮后离线汇总；不要在同一运行中的 Host 切换或重启当前 GUI。
5. **固定 RLC 工作点（已完成，限定）**：第 84 轮已用真实 `ngspice-42` 执行显式直流源 `op`，保存输入、原始输出、回执并离线核对（见[第 84 轮检查点](CHECKPOINT-84.md)与[仿真证据](evidence/rlc-ngspice/README.md)）。仍缺 Host 受控 runner、`tran`/`ac`、其他模型与波形金标准；请求准备和模拟回执不能替代求解结果。
6. 按 [P2 独立验收计划](P2-ACCEPTANCE.md)保留多页、模型、EDA、性能与扩展图元的验证；现有作用域回归仅覆盖观察层分组。
7. 更新证据后再判定 DoD。未完成前保留总体目标；自动续跑额度耗尽不等于验收完成。仅提交已验证增量，不推送。
