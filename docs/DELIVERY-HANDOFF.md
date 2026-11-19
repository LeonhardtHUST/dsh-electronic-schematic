# 交付交接

## 当前状态（type:state）

第 40 轮结束时，仓库已有可构建的 Host/Client bundle、IR v1 兼容入口、有限 SVG 和双后端源码、Reader 与人工复核的模拟闭环，以及受控渲染、仿真和可选角色的本地回归。总体 DoD 未达到。当前安装证据属于旧版本；当前代码的构建和模拟结果不等于在已安装 DSH 中运行过。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按 [功能矩阵](FEATURE-MATRIX.md) 与 [T01–T18 证据表](ACCEPTANCE.md) 推进，不将测试数量或截图作为总体完成凭据。真实渲染、图片识读、Token、仿真和角色均须保留实际证据；长期范围还包括完整器件库和 P2。

## 已试方案与限制（type:dead-end）

内置 SVG 已在 Chromium 打开并核对 RLC 标注，但不能代替 CircuiTikZ/Schemdraw 产物；同一输入的拓扑指纹也不能代替独立回读。Docker 客户端存在，最近一次探测未能连接 Linux engine；没有启动它或安装依赖。默认安装未接入受信 runner 和逐次授权，安全拒绝执行。详细边界见 [环境记录](ENVIRONMENT.md) 和 [执行边界](RENDER-EXECUTION.md)。

## 继续顺序（type:progress）

1. 确认基线和[安装归档](ENVIRONMENT.md#第-41-轮安装归档与宿主观察)，随后在获授权的目标环境验证当前 bundle 的安装、命令、面板及卸载。替换已有包后须确认新模块已加载；不能用原有 Fiber 状态证明新归档已经生效。不直接修改 DSH profile。
2. 用 `vp exec node scripts/export-rlc-sources.mjs` 从 [RLC 夹具](../tests/fixtures/rlc-series-parallel.ir.json) 准备两种源码和摘要回执。配置获授权的隔离 runner 后，先跑单后端，再跑第二后端；保存实际产物、工具版本与双摘要。从产物独立提取端子组与参考地，用 [固定 RLC 离线命令](RENDER-EXECUTION.md#固定-rlc-离线命令) 核对源码和产物摘要并比较分组。检查实际产物可打开且提取证据独立后，才更新 T01/T18。
3. 选择已注册且获授权的视觉路由，确认图片接收方后实测 Reader、人工确认和重绘。另采集 T16 十轮真实 Token 对照；受控 ngspice 先验显式直流源 `op`，不将请求准备或模拟回执当作求解结果。
4. 更新证据后再判定 DoD。未完成前保留总体目标；自动续跑额度耗尽不等于验收完成。仅提交已验证增量，不推送。
