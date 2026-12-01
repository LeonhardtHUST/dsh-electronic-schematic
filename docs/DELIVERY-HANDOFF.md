# 交付交接

## 当前状态（type:state）

恢复基线为 `c36c536`，检出时工作树干净，未推送。以 [T01–T18 证据表](ACCEPTANCE.md) 逐行重数：**18 项限定 `PASS`**，其他状态为 0；先前摘要误写为 19。总体 DoD 未达到。

- **安装与宿主**：一键安装脚本已验证。DSH `0.2.2-rc.5` 在 [Linux 隔离 profile](CHECKPOINT-82.md)、[Linux 候选归档](CHECKPOINT-83.md)及 [Windows 专用 profile](CHECKPOINT-86.md)有安装/加载/卸载证据。Windows 仅验证 Desktop 自带运行时启动的 Web 工作台，不含 Desktop 窗口内命令、模型、后端。历史 Linux Reader 取证曾使用 `web` profile 的工作区链接与后来停止的测试实例，不等同候选 tarball 验收。[当前锁定版候选 `e6d6dd9`](evidence/installed-synthetic-review/README.md)已用隔离 profile 安装、同一合成 IR 复核与重绘、卸载恢复；实际工作台未加载。新候选归档每次重新核对哈希，不复用历史摘要。[本轮精简包](HOST-ACCEPTANCE.md#本轮精简归档检查点)已在临时目录解包并执行本地操作层，未安装。
- **绘图与仿真**：[RLC 双后端](evidence/rlc-backends/README.md)和[运放双后端](evidence/opamp-backends/README.md)已直接执行、打开 SVG 和独立回读；特殊器件只有[内置预览](evidence/builtin-package-preview/README.md)证据。真实 [ngspice-42 工作点](evidence/rlc-ngspice/README.md)仅限固定 RLC `op`。这些均不证明 DSH 已提供安全执行 runner 或授权界面。
- **Reader 与 Token**：已取得[固定 RLC PNG](evidence/reader-rlc/README.md)、[合成混合标准图](evidence/reader-mixed/README.md)、[低清照片裁片](evidence/reader-photo/README.md)和[负例](CHECKPOINT-85.md)的原生 Reader 证据。在同一安装后工作流里，真实图片结果的人工复核与重绘仍未串起来。T16 [off/auto/always 各十轮](evidence/t16-three-arm/README.md)已完成，证据为单模型宿主快照与实际请求用量，不是最终 provider wire 或因果归因。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按[功能矩阵](FEATURE-MATRIX.md)和[T01–T18 证据表](ACCEPTANCE.md)推进，不将测试数量或截图作为总体完成凭据。长期范围包括 P1、P2。

## 已试方案与限制（type:dead-end）

- **执行边界**：默认没有部署方注入的隔离 runner 和逐次授权；`render_execute` 返回 `SANDBOX_DENIED`，`simulate_execute` 返回 `SIMULATION_AUTH_REQUIRED`。恢复时 WSL `/var/run/docker.sock` 不存在，Windows `docker.exe version` 无法连接 Desktop 的 Linux engine named pipe；未启动 Docker，也未把可用的本地 `ngspice-42` 当作宿主执行服务。见[执行边界](RENDER-EXECUTION.md)。
- **标准边界**：用户提供的 GB/T 4728 分册可访问，已核对第 4、12、13 分册封面版本，并对第 4 分册 S00555 通用电阻条目与内置 SVG 候选初核；未完成规范几何、后端级复核或发布授权。严格输出继续拒绝，见[材料盘点](SYMBOL-AUDIT.md)。

## 继续顺序（type:progress）

1. **P0-3 闭环优先**：按[真图 Reader 验收规程](READER-ACCEPTANCE.md)用[可打印 RLC 母本](evidence/reader-review-fixture/README.md)采集同纸本照片，先独立盲标，以已授权路由在安装后工作台串起实际派发、人工复核、Default 重绘与拒绝分支。不对低清裁片做无依据的确认。已用[发行版离线探针](READER-ACCEPTANCE.md#离线核查单次-llm-请求边界)验证直接单次请求的白名单接缝；该白名单未接入默认 Native Spawn；另有[原生 Reader 隔离探针](READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)以实际本地附件库和假适配器验证 IR 后置门禁，亦实测已派发 Reader 子 Agent 收到取消并注销、重复 JSON 键的回执被拒绝。真实盲读仍未完成。存档照片和 RLC 的新[复核面板](READER-ACCEPTANCE.md#本地复核回放与安装后取证)已用实际 Host 操作层本地回放；之后用延迟回执验证旧 Reader/确认不覆盖新草稿，会话切换后不接收旧文件，无图不冒充新 IR；复核区的本地 PNG 对照不上传、不产生决议，真实页面未测；照片的 [Default 预览](evidence/reader-photo/preview.svg)保留四个端子网标和两个待定交点；现有 Web 要求浏览器认证；新版[隔离归档安装](HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)已修复默认配置并通过原生 Reader 探针，但未跑已连接工作台或真图 E2E。
2. **P0-0/P0-4**：在 Windows 验证命令与 Desktop 窗口，保留 Linux/Windows 安装范围；新版[自动释放](HOST-ACCEPTANCE.md#rc5-有界自动激活)已有发行版 AgentLoop、原生工具执行器和假适配器探针；仍需在实际安装及真实模型路由复验；[T17](HOST-ACCEPTANCE.md#t17发行版-loader-重载期间的-reader-作业)新增临时 profile 的真实 ConfigEditor 落盘、重载及回读；实际工作台保存、原生子作业仍待验收。[T16 投影器](TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)已修正空工具头与缺号拒绝；旧版十轮基线不代表新版用量。
3. **P0-2/P1-2**：推进文本到可编辑源码/可渲染产物的同宿主证据、受信执行与逐次授权。固定 RLC `tran`/`ac` 的[输入与运行范围](SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已按摘要冻结，已有[只读转换与数值核验](SIMULATION-ACCEPTANCE.md#只读转换-ngspice-文本波形)；[Linux 无害隔离预检](SIMULATION-ACCEPTANCE.md#linux-隔离预检不执行求解器)实测只读挂载与命名空间；只有明确获准才实际运行和归档原始波形。固定 `op` 不替代波形与实际隔离验收。
4. **P1-1/P1-3**：逐项审计独立实作的 glyph，[AND/OR 源码候选](RENDER-EXECUTION.md#二输入-andor-源码候选)待受控编译与独立回读，特殊器件机械后端仍缺；工作台 AND/OR 分类及类型覆盖已在绑定回放验证，Host 已支持 AND/OR 按位号覆盖，并验证新源码摘要单独授权；位号控件已用真实 Host 本地回放；安装后视觉核对及符号变体覆盖待做；[拓扑审计角色](HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)已在实际 Spawn 与假适配器验证，子 Session 仍可见全局工具，但 rc.5 实测拒绝子 Session 再派发拓扑审计（Reader 共用单层 Spawn 限制）；成功作业可回报宿主实际记录的子消息输出 Token；合成计数不替代真实角色预设、权限、用量或预算，也不把开发团队当作产品角色证据。
5. **P2**：按[独立验收计划](P2-ACCEPTANCE.md)推进多页、复杂模型、EDA 回读、性能和扩展图元；独立封套原型已对固定三实例做端子分组，不动 v1 IR、Host 或 SPICE；完整 IR/SPICE 文本基准已做 WSL2 前后对照；[多页绑定基线](P2-ACCEPTANCE.md#多页声明绑定性能基线离线)实测至 16 实例、2,048 局部网，独立核对 4,064 个端子。侧车 `0.4.2`/`0.4.4` 已对固定 R/C 做[独立版本落盘与回读](evidence/eprj3-passive/README.md#044-独立复跑)；`0.4.4` 另对[无源 RLC](evidence/eprj3-passive/README.md#044-单页无源-rlc-扩展)确认八端子、四网与一个 REF 标志。真实 EDA 客户端、真多页读取和端到端性能仍未测。
6. 更新证据后再判定 DoD。未完成前保留总体目标；仅提交已验证增量，不推送。
