# 交付交接

## 当前状态（type:state）

恢复基线为 `c36c536`，检出时工作树干净，未推送。以 [T01–T18 证据表](ACCEPTANCE.md) 逐行重数：**18 项限定 `PASS`**，其他状态为 0；先前摘要误写为 19。总体 DoD 未达到。

近期增量（2026-12-01）：本地标准文献补齐并完成条目级与图元级核对（[记录](standards-audit/README.md)）；参考地、运放等边三角、电感半圆按文本与图修正，并纳入 10 项几何可复算审计；[逐图元机器记录](standards-audit/glyph-records.yaml) 保留 17 条技术复核笔记，许可待确认、`runtime_release: false`；严格预设不再按类型放行，仍返回 `SYMBOL_UNVERIFIED`。独立复核 5 轮：[P2 证据](audits/p2-independent-review.md)、[标准引文](audits/standards-citations-review.md)、[签署核对](audits/glyph-signoff.md)及[复签](audits/glyph-signoff-round2.md)/[窄范围](audits/glyph-signoff-round4.md)/[第五轮](audits/glyph-signoff-round5.md)，处置见 [audits 索引](audits/README.md)。测试基线 **1,184 项**、`vp check` 无告警。EDA 客户端线（2026-12-01）：在 Windows 宿主的嘉立创EDA专业版 V4.1.105 上打开重建的单页与两页工程，读到客户端自己给出的整工程网表（[单页](evidence/eda-client-netlist/README.md)、[两页](evidence/eda-client-two-page/README.md)）；固定平面投影的两组跨页绑定与分开的两组局部网在客户端整工程读数中均保留；目标网名在生成阶段已分配。内存 `.enet` 文件对象与 API 读数逐字节相同；客户端 `sch_Drc.check` 报 0 条，侧车 ERC 报 2 条 `W001`（规则集不同）。客户端截图见 [eda-client-shots](evidence/eda-client-shots/README.md)。核验结束后已关闭本次启动的全部客户端进程（此前客户端未运行，状态已还原），CDP 端点不再存在；下次需要时用 `lceda-connect cdp start` 或 `lceda-pro --remote-debugging-port=9222` 重新启动。

安装后终检：[归档 `0cb9497b…`](evidence/installed-final-smoke.json) 在隔离 profile 装好后实际渲染出 4,325 字节 SVG、报告带 `audit_records`、严格预设仍 `SYMBOL_UNVERIFIED`，卸载逐字节恢复。

- **安装与宿主**：一键安装脚本已验证。DSH `0.2.2-rc.5` 在 [Linux 隔离 profile](CHECKPOINT-82.md)、[Linux 候选归档](CHECKPOINT-83.md)及 [Windows 专用 profile](CHECKPOINT-86.md)有安装/加载/卸载证据。Windows 仅验证 Desktop 自带运行时启动的 Web 工作台，不含 Desktop 窗口内命令、模型、后端。历史 Linux Reader 取证曾使用 `web` profile 的工作区链接与后来停止的测试实例，不等同候选 tarball 验收。[候选 `e6d6dd9`](evidence/installed-synthetic-review/README.md)已用隔离 profile 安装、同一合成 IR 复核与重绘、卸载恢复；[本地对照图快照](evidence/installed-local-review/README.md)完成 14 项已安装内存回放；[最新文本制图候选](evidence/installed-text-authoring/README.md)在同版隔离 profile 用实际安装包复跑 16 项工作台回放、原生命令/工具对照及 Reader 回归，卸载恢复，尚非签名发布。均未加载实际工作台。新候选归档每次重新核对哈希，不复用历史摘要。[本轮精简包](HOST-ACCEPTANCE.md#本轮精简归档检查点)已在临时目录解包并执行本地操作层，未安装。
- **绘图与仿真**：[RLC 双后端](evidence/rlc-backends/README.md)和[运放双后端](evidence/opamp-backends/README.md)已直接执行、打开 SVG 和独立回读；特殊器件只有[内置预览](evidence/builtin-package-preview/README.md)证据。真实 [ngspice-42 工作点](evidence/rlc-ngspice/README.md)仅限固定 RLC `op`。这些均不证明 DSH 已提供安全执行 runner 或授权界面。
- **Reader 与 Token**：已取得[固定 RLC PNG](evidence/reader-rlc/README.md)、[合成混合标准图](evidence/reader-mixed/README.md)、[低清照片裁片](evidence/reader-photo/README.md)和[负例](CHECKPOINT-85.md)的原生 Reader 证据。在同一安装后工作流里，真实图片结果的人工复核与重绘仍未串起来。T16 [off/auto/always 各十轮](evidence/t16-three-arm/README.md)已完成，证据为单模型宿主快照与实际请求用量，不是最终 provider wire 或因果归因。

## 验收目标（type:goal）

以 [PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 和 [验收契约](../spec/delivery-v1.0/acceptance.yaml) 为准。按[功能矩阵](FEATURE-MATRIX.md)和[T01–T18 证据表](ACCEPTANCE.md)推进，不将测试数量或截图作为总体完成凭据。长期范围包括 P1、P2。

## 已试方案与限制（type:dead-end）

- **执行边界**：默认没有部署方注入的隔离 runner 和逐次授权；`render_execute` 返回 `SANDBOX_DENIED`，`simulate_execute` 返回 `SIMULATION_AUTH_REQUIRED`。恢复时 WSL `/var/run/docker.sock` 不存在，Windows `docker.exe version` 无法连接 Desktop 的 Linux engine named pipe；未启动 Docker，也未把可用的本地 `ngspice-42` 当作宿主执行服务。见[执行边界](RENDER-EXECUTION.md)。
- **标准边界**：用户提供的 GB/T 4728 分册可访问，已核对第 4、12、13 分册封面版本，并对第 4 分册 S00555 通用电阻条目与内置 SVG 候选初核；另对[历史双后端 SVG](evidence/rlc-backends/README.md#通用电阻实际矢量几何)回读体框比例和锚点，发现同类图元并非等比缩放。未完成规范几何比对、后端级审定或发布授权。严格输出继续拒绝，见[材料盘点](SYMBOL-AUDIT.md)。

## 仍需外部条件（type:blocked-input）

以下项不能靠本地继续推进，需要环境或授权；命令与判定标准已就绪，条件满足即可执行。

| 项                                    | 需要的条件                                                                                                                                          | 就绪的入口                                                                                       |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 同纸本照片的 Reader→人工复核→重绘闭环 | 同一母本的实拍与独立人工盲标，再获准把照片派发到已注册 vision 路由。已有弧桥母本及同版式裸 X 对照                                                   | [真图 Reader 规程](READER-ACCEPTANCE.md)、[可打印母本](evidence/reader-review-fixture/README.md) |
| 新版 Web Token 三组对照               | Web 尚未采集；用户要求停止 ego，不再操作。隔离 headless 补齐 Session Controller 后已完成 30/30，不能替代 Web。首采失败记录保留                      | [Token 规程](TOKEN-BASELINE.md)、[隔离 Headless 回执](evidence/t16-rc5-isolated-go/README.md)    |
| 客户端全工程网表                      | Windows 嘉立创 EDA 专业版运行并导出原始 `.enet`                                                                                                     | [客户端验收](evidence/eprj3-passive/README.md#windows-客户端全工程网表验收)                      |
| Host 受信 runner 与逐次授权           | 部署方注入隔离 runner 与授权策略                                                                                                                    | [执行边界](RENDER-EXECUTION.md)、[仿真边界](SIMULATION-ACCEPTANCE.md)                            |
| 逐图元标准核验                        | 标准原件已补齐并做条目核对（[记录](standards-audit/README.md)、[版权边界](standards-audit/licence.md)）；仍缺逐图元原图比对、独立复核签署与法务确认 | [材料盘点](SYMBOL-AUDIT.md#标准条目核对2026-12-01仍非运行时放行)                                 |

## 真实模型运行的环境结论（2026-12-01 复核）

- `dsh --profile headless "…"` 返回 `MISSING_CREDENTIAL`：headless profile 没有 `deepseek-official` 的 API key。
- 用户当前会话使用的 `dsh-opencode-go` 只安装在 `web` profile。用数组形式的 `--patch`（`- insert: [...]`）可把该行插入 headless，`--dump-config` 能看到；再把 `agent-default-model` 改为 `dsh-opencode-go / deepseek-v4.1-flash` 后运行返回 `NO_ADAPTER`——适配器未注册（其账号行含 `apiKeyEnv`/`accounts`，未随行复制）。
- 现有 Web 已在授权路由成功完成[固定照片 Reader 再运行](evidence/reader-photo-run2/NOTES.md)。与旧回执的两把开关不同，本次只有四个端子占位；两处未决都保留。后续用同一份 IR 在发布包的 Host 和工作台交互回放中复算，SVG 与归档逐字节相同；未在新版实际页面重绘。独立人工盲标仍需清晰母本及标注者；不把同一自动化会话的分析当作人签。
- 新版 T16 已在[隔离 headless](evidence/t16-rc5-isolated-go/README.md)用同一候选包完成三臂，并归档脱敏请求级证据；共 30 条匹配的路由、输入及宿主工具快照。Web 的工作台激活仍是 profile 级，单开新会话不隔离其他两臂；没有操作 ego 或改动 Web profile，Web 专项仍缺证。

## 继续顺序（type:progress）

2026-12-02 接手优先级：先按本地标准原件推进逐图元、逐线路规则及逐后端核对。[GB/T 理想电压源](SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)只修订内置 SVG 候选；[线路审计](standards-audit/connection-lines.md)修正 T 形接点在内置图例中的形状。[IEC 非严格电压源候选](SYMBOL-AUDIT.md#理想电压源-s00206iec-非严格-svg)另用 2025-06-03 快照核对并披露实际版次。[通用电流源预览](SYMBOL-AUDIT.md#理想电流源-s00205通用-svg)由独立复核确认主体构型，方向约定仍待核。[通用电容](SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)追加双后端历史 SVG 极板和引线回读，不执行后端。各项均不改变连通性、严格预设门禁或机械源码。下列 Reader 实拍与 ego 工作暂缓，等待用户恢复该取证路径；P0/P1/P2 的既有退出条件不变。

1. **P0-3 闭环优先**：按[真图 Reader 验收规程](READER-ACCEPTANCE.md)用[可打印 RLC 母本](evidence/reader-review-fixture/README.md)采集同纸本照片，先独立盲标，以已授权路由在安装后工作台串起实际派发、人工复核、Default 重绘与拒绝分支。不对低清裁片做无依据的确认。已用[发行版离线探针](READER-ACCEPTANCE.md#离线核查单次-llm-请求边界)验证直接单次请求的白名单接缝；该白名单未接入默认 Native Spawn；另有[原生 Reader 隔离探针](READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)以实际本地附件库和假适配器验证 IR 后置门禁，亦实测已派发 Reader 子 Agent 收到取消并注销、重复 JSON 键的回执被拒绝。真实盲读仍未完成。存档照片和 RLC 的新[复核面板](READER-ACCEPTANCE.md#本地复核回放与安装后取证)已用实际 Host 操作层本地回放；之后用延迟回执验证旧 Reader/确认不覆盖新草稿，会话切换后不接收旧文件，无图不冒充新 IR；复核区的本地 PNG 对照不上传、不产生决议，真实页面未测；照片的 [Default 预览](evidence/reader-photo/preview.svg)保留四个端子网标和两个待定交点；现有 Web 已由用户在代理浏览器完成认证，[结构化文本工作台](evidence/workbench-live-text/README.md)已跑通；既有真实照片 IR 在[同一真实工作台](evidence/workbench-live-photo-archive/README.md)已重绘并验证未决网表拒绝，文件选择工具未通过，不能代替新一轮 Reader 与人工复核；新版[隔离归档安装](HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)已修复默认配置并通过原生 Reader 探针，但未跑已连接工作台或真图 E2E。
2. **P0-0/P0-4**：在 Windows 验证命令与 Desktop 窗口，保留 Linux/Windows 安装范围；新版[自动释放](HOST-ACCEPTANCE.md#rc5-有界自动激活)已有发行版 AgentLoop、原生工具执行器和假适配器探针；仍需在实际安装及真实模型路由复验；[T17](HOST-ACCEPTANCE.md#t17发行版-loader-重载期间的-reader-作业)新增临时 profile 的真实 ConfigEditor 落盘、重载及回读；实际工作台保存、原生子作业仍待验收。[T16 投影器](TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)已修正空工具头与缺号拒绝；[三组对照检查](TOKEN-BASELINE.md#三组脱敏记录的对照检查)发现旧版 idle/always 缓存读各缺一轮，已更正汇报；[rc.5 假适配器入口复验](TOKEN-BASELINE.md#rc5-离线适配器入口复验)新增三种工具更新能力下的声明、提示与 auto 释放实测，但无真实新版 Token。[系统提示历史对照](TOKEN-BASELINE.md#启用系统提示历史时的轮末边界)发现轮末释放与历史内容清除不同；插件已接入单次重建；rc.5 本地假适配器复验清除旧项、下一轮不重复，[新候选](evidence/t16-three-arm/installed-request-series.json)已通过 WSL 隔离安装及同样回放，实际 Web 和真实路由仍待确认。旧版十轮基线不代表新版用量。
3. **P0-2/P1-2**：[结构化文本](TEXT-AUTHORING.md)在离线 CLI 和 rc.5 原生命令／工具回放可从固定 RLC 直接生成同一 IR、SVG 预览与候选源码；[真实工作台](evidence/workbench-live-text/README.md)已实际下载两种源码与 IR，并核对取消替换和无效文本不会丢失原稿。[真实自然语言冒烟](evidence/rc5-live-text-go/README.md)已在隔离 Host 得到 SVG 与两份候选源码的成功回执；只保留脱敏转录。仍需归档同一次的图源、在授权下执行后端并核对产物。固定 RLC `tran`/`ac` 的[输入与运行范围](SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已按摘要冻结，已有[只读转换与数值核验](SIMULATION-ACCEPTANCE.md#只读转换-ngspice-文本波形)；[Linux 无害隔离预检](SIMULATION-ACCEPTANCE.md#linux-隔离预检不执行求解器)实测只读挂载与命名空间；用户本轮授权后已在同类隔离下实际执行两份冻结输入，`tran` 5,021 行、`ac` 3 行经列名转换后均 `matches: true`（[波形证据](evidence/rlc-ngspice-waveform/README.md)），仍非 Host 受信 runner。
4. **P1-1/P1-3**：逐项审计独立实作的 glyph，[AND/OR 三份固定源码](evidence/mixed-gates-source/README.md#本轮获授权执行结果)已在隔离目录实际编译/运行，并从实际 SVG 回读六组端子与门形（非 Host 受信 runner），特殊器件机械后端仍缺；工作台 AND/OR 分类及类型覆盖已在绑定回放验证，Host 已支持 AND/OR 按位号覆盖，并验证新源码摘要单独授权；位号控件已用真实 Host 本地回放；安装后视觉核对及符号变体覆盖待做；[拓扑审计角色](HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)已在实际 Spawn 与假适配器验证，子 Session 仍可见全局工具，但 rc.5 实测拒绝子 Session 再派发拓扑审计（Reader 共用单层 Spawn 限制）；成功作业可回报宿主实际记录的子消息输出 Token；[隔离权限实验](HOST-ACCEPTANCE.md#rc5-原生子会话权限与逐请求上限探针)验证指定原生子会话能在首轮前限制工具、逐请求传递输出上限；[冷恢复反例](HOST-ACCEPTANCE.md#delivery-caller-冷恢复反例)已证实 `delivery: caller` 可续跑，首次临时工具限制和 `maxTokens` 不保留；生产不能采用仅在启动时限制的接法。包内已导出 [child-policy](../src/policies/child-policy.js)，[安装后回执](evidence/native-spawn-policy/installed-child-preset.json)确认该导出在归档安装后可解析且行为不变，`SPAWN_PRESET_UNAVAILABLE` 在配置 preset 缺失时拒绝启动；[受限 preset 正对照](HOST-ACCEPTANCE.md#命名受限-preset冷恢复正对照)已验证冷恢复与定义缺失时拒绝；[同名替换探针](HOST-ACCEPTANCE.md#同名-preset-替换时拒绝冷恢复)验证了独立门禁可按活动模块列表拒绝空定义；还需绑定受信定义和验收生产失败回退。合成计数不替代真实角色预设、权限、用量或预算，也不把开发团队当作产品角色证据。
5. **P2**：按[独立验收计划](P2-ACCEPTANCE.md)推进多页、复杂模型、EDA 回读、性能和扩展图元；独立封套原型已对固定三实例做端子分组，不动 v1 IR、Host 或 SPICE；完整 IR/SPICE 文本基准已做 WSL2 前后对照；[多页绑定基线](P2-ACCEPTANCE.md#多页声明绑定性能基线离线)实测至 16 实例、2,048 局部网，独立核对 4,064 个端子。侧车 `0.4.2`/`0.4.4` 已对固定 R/C 做[独立版本落盘与回读](evidence/eprj3-passive/README.md#044-独立复跑)；`0.4.4` 另对[无源 RLC](evidence/eprj3-passive/README.md#044-单页无源-rlc-扩展)确认八端子、四网与一个 REF 标志。[固定工程重建入口](evidence/eprj3-passive/README.md#重建客户端专用测试工程)已补齐旧临时夹具丢失后的复现。[两页平面导出](P2-ACCEPTANCE.md#显式绑定封套导出为两页平面工程)另绑定重复实例的两个网并隔离同名局部网，实际落盘回读 8/8 端子。固定平面夹具已经由真实客户端读回；未验证客户端对原始跨页绑定及层次的解析，也未完成端到端性能测量。若取得落盘的原始 JLCEDA `.enet`，可用[客户端全工程验收](evidence/eprj3-passive/README.md#windows-客户端全工程网表验收)比较全部端子。
6. 更新证据后再判定 DoD。未完成前保留总体目标；仅提交已验证增量，不推送。
