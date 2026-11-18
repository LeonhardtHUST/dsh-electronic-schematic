# PRD 总体功能矩阵

需求权威：[PRD v1.0](../spec/delivery-v1.0/DSH-Schematic-PRD.md)。本表覆盖总体产品范围，不能以单次任务板完成、单测数字或包安装替代总体完成。测试场景另见 [T01–T18](ACCEPTANCE.md)，环境见 [环境记录](ENVIRONMENT.md)。

## 阶段与退出条件

| 阶段                       | 当前状态 | 已有证据                                                                                                                                                                                 | 尚未满足的退出条件 / 下一步                                                                                           |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| P0-0 基线与接口勘测        | 部分     | DSH 0.2.2-rc.3 已锁定；历史首版安装 applied；vp/check/bundle 契约；源包完整性和依赖探测                                                                                                  | 当前修改后的实际 DSH 冒烟与模型目录、tools scope、真实 Spawn；Python 全量68例因 jsonschema 缺失 BLOCKED；远端CI未运行 |
| P0-1 IR/符号/电源/交叉核心 | 部分     | v1 Schema、未知版本拒绝、identity迁移入口、稳定序列化、标签敏感拓扑指纹、不可变输出请求修订；preset/power/crossing/topology/routing 单测；strict未核验门禁；用户确认保留原证据并记录审计 | 交点确认尚未成为独立持久化任务记录，Host/UI接入仍需更多E2E；更完整ERC、端子role扩展；可信逐图元核验元数据             |
| P0-2 最小真实后端画图      | 部分     | R/C/L/V/I有限SVG及TeX/Python源码；来源/warnings/拓扑指纹；执行器只接受内部注入的 runner，缺失时返回 `SANDBOX_DENIED`；模拟回执分别记录源码与产物摘要                                     | 真实沙箱 runner 未接入；当前 Schemdraw/TeX 依赖缺失；运放、逻辑门、正交布线、产物持久化和连通性回读未完成             |
| P0-3 真实视觉闭环          | 部分     | Reader Prompt、已注册模型/effort能力检查、图片admission、原生Spawn适配；model自称verified降为provisional；非法IR/缺失uncertainty拒绝                                                     | 无真实模型图片推理证据；多电路区域/crop/局部高亮/人工纠错与Default重绘E2E未实现                                       |
| P0-4 生命周期与动态注入    | 部分     | 轻量gate、重工具条件when、命令入口、settings/configEditor、按需prompt                                                                                                                    | auto实际等同显式gate基础；任务结束释放/会话保持配置不全；真实idle/auto/always十轮token测试、卸载/升级E2E未完成        |
| P1-1 双后端与严格符号库    | 部分     | 双源码生成、candidate报告，gbt-strict/iec-standard统一拒绝未核验输出                                                                                                                     | 逐符号资产/授权审计、两后端核心器件覆盖、实际编译、视觉金图回归未完成；当前0个verified实现                            |
| P1-2 电路分析              | 部分     | 确定性连通检查、R/C/L/V/I受限网表门禁、非认证ERC报告入口（悬空端子/未声明网络/电源/歧义/确认状态）、显式 op/tran/ac 仿真请求准备；工作台与工具共享元件 CSV 导出，保留信号及电源端子映射  | 受控 ngspice runner、模型与激励执行、波形金标准及来源仍待验证                                                         |
| P1-3 可选Subagent层级      | 部分     | roles、原生Spawn capability、Session路由策略、关闭默认和提案不自动merge                                                                                                                  | role Agent Preset、真实授权与深度/并行测试、预算/重试统计与确定性提案合并未完成                                       |
| P2 高级扩展                | 未实现   | 长期路线图保留范围                                                                                                                                                                       | 多页/层次网络金标准、复杂模型支持矩阵、EDA目标格式/兼容性与性能验收计划逐项建立；不混进P0完成声明                     |

## 不可削减产品决策

| PRD主题                         | 状态                   | 当前边界                                                                                                                                           |
| ------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| §0/§3 Default输出与输入识图解耦 | 部分                   | 确定性resolver保持IEEE91/91a逻辑+GB/T其它，Reader不读取输出preset；真实混合图片仍待验证                                                            |
| §2.3逐图元标准核验              | 部分                   | 严格执行未核验阻断；没有将category索引或模型confidence当verified；没有已审核几何库                                                                 |
| §4三种交叉约定                  | 已实现核心             | dot_plain/dot_bridge/plain_bridge及unknown/mixed；裸X不猜测。真实图片观测精度与UI另验收                                                            |
| §5八项供电显示策略              | 已实现策略、未完整呈现 | 供电/VREF/OC/OD默认分离；当前renderer拒绝IC/power_terminals，不能宣称74HC00或ADC出图通过                                                           |
| §6 IR唯一中枢/版本/证据         | 部分                   | 延用原v1 schema，新增兼容扩展API；输出请求修订不改电气/观测/read_status；用户交点确认UI尚缺                                                        |
| §7Reader模型/effort/隐私        | 部分                   | Host只用DSH catalog，不接受endpoint/credential；本轮未发送图片或调用真实视觉模型                                                                   |
| §8双后端机械执行                | 部分                   | executor 只接受内部注入 runner，拒绝无授权执行并校验源码/产物边界、版本与双摘要；普通 render 仍不执行，report 明确 `source_execution=not-executed` |
| §9配置三层/卸载/token           | 部分                   | 全局configEditor和任务覆写存在；render/netlist/reader/role/execute作业返回configHash receipt；会话级、导入导出/恢复默认、真实token量测不全         |
| §10可选原生角色                 | 部分                   | 关闭默认、role提案；真实Host和预算测试未通过验收                                                                                                   |
| §12/§13/§15总体交付             | 未完成                 | P0所有退出条件、真实图片和文本两条E2E、Windows/Linux安装与T01–T18证据尚不齐全                                                                      |

## 证据层级

- 本地Node单测：能证明被测函数和mock契约，不证明远端模型行为或实际Host权限。
- 构建/IIFE注册检查：证明发布脚本结构，不证明浏览器可见UI。
- 2026-11-18上午安装记录：首版applied/active历史事实；不能证明当前进程已加载后续JS修改。
- `topologyFingerprint`：当前对带标签IR做规范化比较，保留net ID，不做net重命名图同构，也不重新解析SVG/TeX/Python的几何网络。
- 修订hash：一致性/并发检查，不是签名、鉴权或防恶意存储篡改的安全边界。
- 标准材料、模型权限、外部执行依赖或真实E2E缺失：标记未完成或BLOCKED，继续推进无依赖的事项，不伪造PASS。
