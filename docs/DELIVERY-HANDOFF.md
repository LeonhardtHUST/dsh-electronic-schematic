# 交付交接

## 当前状态（type:state）

第 82 轮起点为 `103820a`（第 81 轮 docs-only 检查点），两处修复已在 `806ab48` 本地提交，未推送；文档变更以 Git 历史为准。第 82 轮在隔离 `DSH_HOME=/tmp/dsh-host-e2e.eh3hYA`（profile `host-e2e`，由 shipped web 模板创建）完成安装（`action=installed`、5/5）、Client 激活、工作台、示例、Validate、报告/CSV/ERC/仿真请求/网表/内置 SVG Render 与卸载清理，并修复 Client `remote.commands` inject 与 `resolvePreset` 缺省 `element` 两处缺陷。Client 重建后 45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`（第 81 轮的 45,600 字节/`3b16a9d8…` 只对应旧构建）。第 83 轮从干净 HEAD `57935d4` 构建候选归档（229,294 字节、SHA-256 `18b0debc…`、108 个普通条目），在隔离 `DSH_HOME=/tmp/dsh-archive-e2e.binHPm` 的 profile `archive-e2e` 以 `--from` 安装（checks 4 pass + `client_artifact=skip`），已安装 Client 复算为 `10e5731b…` 且与本地一致；DSH `0.2.2-rc.5` 页面 DOM 含 "Schematic workbench"、boot entries 含本插件；随后已卸载并停止实例。回归：`vp run test` 884/884、`vp check` 131 个文件格式合格且 98 个文件无 lint 告警、`vp run verify:client` 通过、delivery manifest 46 项 PASS。未接触用户 `/root/.dsh/profiles/web`，未重启用户实例；用户 profile、Windows、`/schematic {"action":"status"}` 命令、真实模型与真实后端仍未验证。

候选包没有固定摘要：第 72 轮摘要 `5ed29f48…` 在本机已不可取得，需由 `install-plugin` 现场重新打包；第 83 轮归档 SHA-256 `18b0debc…` 只对应干净 HEAD 构建的这一份产物，重新构建或打包会变化，用户 profile 安装前仍需现场复算。T01–T18 仍为 6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`，总体 DoD 未达到。详见[第 82 轮检查点](CHECKPOINT-82.md)与[第 83 轮检查点](CHECKPOINT-83.md)。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按 [功能矩阵](FEATURE-MATRIX.md) 与 [T01–T18 证据表](ACCEPTANCE.md) 推进，不将测试数量或截图作为总体完成凭据。真实渲染、图片识读、Token、仿真和角色均须保留实际证据；长期范围还包括完整器件库和 P2。

## 已试方案与限制（type:dead-end）

内置 SVG 已在 Chromium 打开并核对 RLC 标注，但不能代替 CircuiTikZ/Schemdraw 产物；同一输入的拓扑指纹也不能代替独立回读。Docker 客户端存在，最近一次探测未能连接 Linux engine；没有启动它或安装依赖。Linux/WSL2 下 `pdflatex`、`dvisvgm`、`ngspice` 同样 ENOENT，Schemdraw 与 jsonschema 未安装（第 81 轮 `probe-environment`）。默认安装未接入受信 runner 和逐次授权，安全拒绝执行。详细边界见 [环境记录](ENVIRONMENT.md) 和 [执行边界](RENDER-EXECUTION.md)。

## 继续顺序（type:progress）

1. **用户专用 profile + Windows 复验（隔离冒烟已完成）**：第 82 轮已在隔离 web-template profile 完成安装、Client 激活、工作台、示例、Validate、报告/CSV/ERC/仿真请求/网表/内置 SVG Render 与卸载清理（见[第 82 轮检查点](CHECKPOINT-82.md)）。仍需在获授权的用户专用 profile 和 Windows 上重复安装/重启，按[宿主验收规程](HOST-ACCEPTANCE.md)补 `/schematic {"action":"status"}` 聊天命令、面板与清理证据，并记录脚本现场产出的归档摘要。不要对当前 web profile 或运行中的实例直接安装。
2. 用 `vp exec node scripts/export-rlc-sources.mjs` 从 [RLC 夹具](../tests/fixtures/rlc-series-parallel.ir.json) 准备两种源码和摘要回执。配置获授权的隔离 runner 后，先跑单后端，再跑第二后端；保存实际产物、工具版本与原执行回执，先[离线核对回执与落盘文件](RENDER-EXECUTION.md#离线核对执行回执)。按[证据采集规程](RENDER-EXECUTION.md#真实-rlc-证据采集)从各自的实际产物独立记录端子组与参考地，再用[联合核对命令](RENDER-EXECUTION.md#联合核对执行回执与回读记录)比对两份回执和实际文件。检查实际产物可打开且提取证据独立后，才更新 T01/T18。
3. 按[真图 Reader 验收规程](READER-ACCEPTANCE.md)准备独立标注，待图片和接收路由获授权后实测 Reader、人工确认和重绘；保留源观察、不确定性与人工修订记录。
4. 按 [T16 采集规程](TOKEN-BASELINE.md)采集 idle/auto/always 各十轮真实请求，再用离线命令汇总脱敏记录；宿主是否提供请求级指标仍需先确认。
5. 受控 ngspice 先按 [RLC 工作点规程](SIMULATION-ACCEPTANCE.md)核验显式直流源 `op`，保存实际输入、原始输出及回执。请求准备和模拟回执不能替代求解结果；`tran`/`ac` 仍只准备请求。
6. 按 [P2 独立验收计划](P2-ACCEPTANCE.md)保留多页、模型、EDA、性能与扩展图元的验证；现有作用域回归仅覆盖观察层分组。
7. 更新证据后再判定 DoD。未完成前保留总体目标；自动续跑额度耗尽不等于验收完成。仅提交已验证增量，不推送。
