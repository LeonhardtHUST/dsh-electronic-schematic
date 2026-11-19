# 交付交接

## 当前状态（type:state）

第 50 轮运行时代码基线为 `64ee8ed`：本地 563 项测试通过，Client 构建与注册检查通过。第 40 轮之后增加了 RLC 双源码导出与离线回读命令、反相/同相运放预览及双后端源码、供电冲突检查和 SN74HC00N 共享供电夹具。T01–T18 仍是 6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`。随后 `e1ab7fd` 加入 SN74HC00N 的四单元内置 SVG，577 项本地测试通过。第 51 轮从 `ff20a38` 构建的候选包已包含此功能，尚未在锁定 DSH 中装载验证。第 54 轮完成 LM393P 内置预览的显式上拉省略，626 项本地测试通过。[基于 `7d88b16` 的候选包](ENVIRONMENT.md#包含-lm393p-与上拉注记的候选归档)已包含 LM393P 预览和上拉注记，尚未安装。第 55 轮增加 ADS8681W 多域 IR 夹具与回归，635 项本地测试通过；第 56 轮接入 ADS8681W 专用 ERC，651 项本地测试通过。第 57 轮加入 ADS8681W 内置分域 SVG，665 项本地测试通过。[第 58 轮候选包](ENVIRONMENT.md#第-58-轮包含-ads8681w-的候选归档)基于 `3f23b91`，包含上述 ADC 运行时变更，尚未安装。第 60 轮为两种机械源码补充显式参考地图例；675 项本地测试通过，未执行后端。第 58 轮归档不含这项变更。总体 DoD 未达到。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按 [功能矩阵](FEATURE-MATRIX.md) 与 [T01–T18 证据表](ACCEPTANCE.md) 推进，不将测试数量或截图作为总体完成凭据。真实渲染、图片识读、Token、仿真和角色均须保留实际证据；长期范围还包括完整器件库和 P2。

## 已试方案与限制（type:dead-end）

内置 SVG 已在 Chromium 打开并核对 RLC 标注，但不能代替 CircuiTikZ/Schemdraw 产物；同一输入的拓扑指纹也不能代替独立回读。Docker 客户端存在，最近一次探测未能连接 Linux engine；没有启动它或安装依赖。默认安装未接入受信 runner 和逐次授权，安全拒绝执行。详细边界见 [环境记录](ENVIRONMENT.md) 和 [执行边界](RENDER-EXECUTION.md)。

## 继续顺序（type:progress）

1. 核对[第 72 轮候选包](ENVIRONMENT.md#第-72-轮包含供电单元校验的候选归档)的摘要。该包基于 `4c829ff`，包含供电单元映射校验，尚未安装。取得授权后，按仓库中的[宿主验收规程](HOST-ACCEPTANCE.md)核对实际加载身份、`/schematic`、工作台与卸载清理；不要使用包内旧规程的第 66 轮摘要。
2. 用 `vp exec node scripts/export-rlc-sources.mjs` 从 [RLC 夹具](../tests/fixtures/rlc-series-parallel.ir.json) 准备两种源码和摘要回执。配置获授权的隔离 runner 后，先跑单后端，再跑第二后端；保存实际产物、工具版本与原执行回执，先[离线核对回执与落盘文件](RENDER-EXECUTION.md#离线核对执行回执)。按[证据采集规程](RENDER-EXECUTION.md#真实-rlc-证据采集)从各自的实际产物独立记录端子组与参考地，再用[联合核对命令](RENDER-EXECUTION.md#联合核对执行回执与回读记录)比对两份回执和实际文件。检查实际产物可打开且提取证据独立后，才更新 T01/T18。
3. 按[真图 Reader 验收规程](READER-ACCEPTANCE.md)准备独立标注，待图片和接收路由获授权后实测 Reader、人工确认和重绘。按 [T16 采集规程](TOKEN-BASELINE.md)采集十轮真实 Token 对照，再用离线命令汇总脱敏记录；受控 ngspice 先按 [RLC 工作点规程](SIMULATION-ACCEPTANCE.md)核验显式直流源 `op`，保存实际输入、原始输出及回执。请求准备和模拟回执不能替代求解结果。
4. 按 [P2 独立验收计划](P2-ACCEPTANCE.md)保留多页、模型、EDA、性能与扩展图元的验证；现有作用域回归仅覆盖观察层分组。
5. 更新证据后再判定 DoD。未完成前保留总体目标；自动续跑额度耗尽不等于验收完成。仅提交已验证增量，不推送。
