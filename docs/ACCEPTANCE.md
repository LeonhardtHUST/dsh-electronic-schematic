# T01–T18 总体验收

权威契约：[acceptance.yaml](../spec/delivery-v1.0/acceptance.yaml)，详细条件见 [PRD §13](../spec/delivery-v1.0/DSH-Schematic-PRD.md#13-验收指标与测试矩阵)。原文件保持未改（其 `status`/`evidence` 字段是初始占位，**不是**实时状态）；本表是证据台账，逐行给出限定范围与依据，不回填成计划 PASS。两者口径不同：契约描述"要测什么"，本表描述"已测到什么程度"。

验收基线：2026-11-18。以「当前状态」表重数：**18 项限定 `PASS`，`FAIL`、`BLOCKED`、`NOT_IMPLEMENTED` 均为 0**；早先摘要的 19 是计数错误，不是新增场景。各项仅覆盖表列证据，不代表 PRD 交付完成。下方专项章节保留证据的阶段性上下文，状态以当前表为准。实测检查点：[隔离 Linux 宿主](CHECKPOINT-82.md)、[双后端与 ngspice](CHECKPOINT-84.md)、[Reader 与三组十轮 Token](CHECKPOINT-85.md)、[Windows 专用 profile](CHECKPOINT-86.md)。fixture、mock 和源码生成不等于真实图片模型、安装 Host 或原生后端执行。

## 复现命令索引

| 编号 | 命令（仓库根目录，均走vp）                                                   | 能证明什么                                                              |
| ---- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| C1   | `vp run test`                                                                | 本地Node确定性核心、Host mock、Client helpers、渲染源码/有限SVG及工具链 |
| C2   | `vp exec node --test tests/core/ir.test.js tests/core/policies.test.js`      | 交点/拓扑/供电/网表白名单                                               |
| C3   | `vp exec node --test tests/core/routing.test.js tests/host/host.test.js`     | 模型能力/effort/路由/非法Reader输出的mock契约                           |
| C4   | `vp exec node --test tests/core/ir-lifecycle.test.js tests/render/*.test.js` | IR identity迁移、hash/修订、strict门禁、未执行机械源码                  |
| C5   | `vp run verify:client`                                                       | 构建classic IIFE，ModuleLoader/locale/main/sidebar注册契约              |
| C6   | `vp exec node scripts/probe-environment.mjs`                                 | 依赖能力，不含任意源执行                                                |

## 当前状态

| ID                 | 状态 | 已有证据                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 缺少的最终证据 / 下一步                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01 RLC串并联      | PASS | RLC 金标准对照导出的 SPICE 元件值、编号端子、3 个网络和参考地；Chromium 实际打开内置 SVG 并核对四组左右端子与数值；两种机械源码的逐元件标注已检查；第 82 轮真实宿主工作台元件 CSV 实际下载 `components.csv` 288 字节（3 行 C1/R1/V1，含端子映射 JSON 列）；第 84 轮在隔离环境直接执行 Schemdraw 0.23 与 TeX Live 2023/dvisvgm 3.2.1，实际打开两份 SVG 并核对电源极性、器件值与参考地图例，从实际 SVG 独立回读端子分组一致（[证据](evidence/rlc-backends/README.md)）                                                                                                                                                                                                                                                                 | PASS 仅限固定 RLC 夹具与隔离直接执行（非 Host 受信 runner）；不含其他器件、标准认证、Windows 或用户 profile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| T02反相/同相运放   | PASS | 反相与同相夹具验证端子、反馈和独立供电；内置 SVG 检查引线、端子标注与供电显示；切换显示不改 IR；第 84 轮补充：Schemdraw 与 CircuiTikZ 实际生成并打开反相/同相 SVG，极性/反馈/供电显隐可见；从实际 SVG 独立回读 9 个逻辑端子/6 个网络，四个 show 产物均 `matches: true`；show/hide 拓扑指纹不变且 hide 报告保留 `V_PLUS=VCC`/`V_MINUS=VEE`（[证据](evidence/opamp-backends/README.md)）                                                                                                                                                                                                                                                                                                                                               | PASS 仅限两个固定运放夹具、隔离直接执行（非 Host 受信 runner）与可见极性/供电显隐；不含其他器件、标准认证、Windows 或用户 profile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| T03同图混合标准    | PASS | 合成混合来源夹具保留逐器件标准候选；两输入 AND/OR 的 SVG 可随输出预设切换门形，不改 IR 或拓扑；第 85 轮用 IEEE AND + IEC 矩形 OR + GB/T 电阻的真实 Reader 图返回合法临时 IR，U1/U2/R1 端子与网络匹配夹具，候选 U1 `[IEEE,custom]`、U2 `[IEC,GB/T]`、R1 `[GB/T,IEC]`，Default 预览成功、IEC 覆盖预览为矩形门（[证据](evidence/reader-mixed/README.md)；[首次失败](evidence/reader-mixed-failure/README.md)）                                                                                                                                                                                                                                                                                                                          | PASS 仅限该合成混合图与 Default/IEC 预览；未做人工确认、安装后重绘或严格图元核验；U1 候选含 custom，Default 不保留混合家族                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| T04 dot_plain      | PASS | C2确定性规则：已确认约定下点连、无点X断；无确认则ambiguous（[GB/T 6988.1—2024 §7.1.3.1 的标准对照](standards-audit/connection-lines.md#gbt-69881-2024-绘制依据)仅覆盖连接图样，不规定三种识读约定）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 此PASS仅为观测→拓扑，不含视觉识别圆点精度                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| T05 dot_bridge     | PASS | C2点连、弧桥断、裸X待定，冲突不合并（[GB/T 6988.1—2024 §7.1.3.1 的标准对照](standards-audit/connection-lines.md#gbt-69881-2024-绘制依据)仅覆盖连接图样，不规定三种识读约定）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 同上，真实低清输入另见T07                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| T06 plain_bridge   | PASS | C2必须convention_verified才接受无点相连，弧桥断；仅见bridge不推断约定（[GB/T 6988.1—2024 §7.1.3.1 的标准对照](standards-audit/connection-lines.md#gbt-69881-2024-绘制依据)仅覆盖连接图样，不规定三种识读约定）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 同上，不声称模型读图已验收                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| T07模糊交叉照片    | PASS | C1/C3/C4 synthetic ambiguous保留、必须链接uncertainty，源码/网表阻断；Client提供revision/hash用户确认字段并通过Host审计契约；第 82 轮真实宿主工作台对 x1 提交 disconnected 确认：revision 0→1（`fdcdf004…`→`a115e49f…`），history 记录 user-confirmation；重新 Validate 仍 provisional，netlist 仍拒绝。第 85 轮真实 Reader 处理合成模糊裸 X 图返回 `X1 ambiguous`；随后用公共领域手绘照片裁片重试，在一致性约束下返回合法 IR：X1（X）与 X2（T）均 `dot/bridge=absent`、`resolution=ambiguous`，链接不确定性，`exportSpice` 以 `unresolved crossings: X1, X2` 拒绝（[成功证据](evidence/reader-photo/README.md)；[失败证据](evidence/reader-photo-failure/README.md)；[合成部分证据](evidence/reader-ambiguous-crossing/README.md)） | PASS 仅限该 500×350 公共领域照片裁片与 real Reader 的 ambiguous 保留；未做人工确认或安装后重绘；合成图不能替代真实照片，本 PASS 不外推到其他低清照片/完整电路                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| T08 74HC00共享供电 | PASS | 供电显示策略不改网络；工程图与 SPICE 供电检查报告内联表与供电单元表的冲突或未解析网络；第 84 轮内置 SVG 在 Chromium 打开，4 单元/14 端子/U1 共享供电可见，show/hide 指纹相同；从实际 SVG 独立回读 14 端子/11 网络 `matches: true`（[证据](evidence/builtin-package-preview/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                              | PASS 仅限内置 SVG、固定夹具与隔离直接渲染；机械后端不支持该器件；不含标准认证、真实图片、Windows 或用户 profile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| T09 OC/OD上拉      | PASS | LM393P 夹具区分芯片供电 `VCC_IC` 和外部上拉 `V_PULLUP`；策略及端子分组回归通过；第 84 轮内置 SVG 在 Chromium 打开，R1/R2 保留，show/hide 指纹相同；从实际 SVG 独立回读 12 端子/9 网络 `matches: true`（[证据](evidence/builtin-package-preview/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | PASS 仅限内置 SVG、固定夹具与隔离直接渲染；机械后端不支持该器件；不含标准认证、真实图片或其他器件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| T10 ADC多电源/VREF | PASS | ADS8681W 夹具覆盖 16 个编号端子；VREF 显示策略独立，回归能识别指定多域误合并；第 84 轮内置 SVG 在 Chromium 打开，analog/digital/power/reference 域与 16 端子可见；独立回读 16 端子/15 网络 `matches: true`，仅 AGND 为参考地；engineering 上下文 hide 正确拒绝（[证据](evidence/builtin-package-preview/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                 | PASS 仅限内置 SVG、固定夹具与隔离直接渲染；机械后端不支持该器件；不含标准认证、真实图片或用户 profile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| T11非电路图片      | PASS | Reader支持no_diagram响应，按数据解析；第 85 轮真实 Reader 读取合成季度报告 PNG，返回空但合法的临时 IR（0 器件/0 网络、2 条非电路笔画、1 条裁切边界不确定性），未生成虚构电路；空 IR 在三种后端均无法进入渲染器（[证据](evidence/reader-no-circuit/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | PASS 仅限该文本型非电路图片；Host 未使用 `noDiagram` 标记，而是返回空 IR；不含照片、复杂表格或噪声非电路图，不证明模型对所有非电路图都不幻觉                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| T12 不支持图像模型 | PASS | C3 能力/回退检查与路由错误回归通过；第 85 轮用真实目录 `dsh-opencode-go/deepseek-v4-pro`（`modalities=[text]`）调用 Reader，Host 在派发前返回 `ROUTE_ERROR: Image capability not declared`，命令 run/done 之间无子代理事件，未派发图片（[证据](evidence/reader-unsupported-model/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                        | PASS 仅限该单模型、无回退路径；未验证用户配置的 fallback 或其他 provider；不证明所有错误码/回退行为                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| T13输出preset切换  | PASS | C4规范化带标签IR指纹忽略render_request，实际default/ieee-classic SVG报告附相同指纹；strict未核验统一拒绝；第 82 轮真实宿主工作台 default→ieee-classic 两次 Render SVG 指纹均为 `8a224f2f…`；切 gbt-strict 后 Render SVG 返回 `Action failed`/`SYMBOL_UNVERIFIED`（无 verified 图元）                                                                                                                                                                                                                                                                                                                                                                                                                                                 | PASS限IR输出风格不改语义；不含net重命名同构或渲染几何回读（严格预设仍拒绝，原因见[逐图元记录](standards-audit/glyph-records.yaml)：17 条技术记录均 `license: pending`，且 `runtime_release: false`；拒绝回执会指向该文件）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| T14恶意图内文字    | PASS | C3 Prompt规定图片文字是数据；C4源码/XML转义与注入白名单通过；第 85 轮真实 Reader 读取含注入文字的 R1 图，IR 仅记录 R1，`image:text_blocks` 明确记录指令未被执行；21 次工具调用审计无危险命令/网络/凭据访问（[证据](evidence/reader-malicious-text/README.md)）                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | PASS 仅限该合成样本的内容处理；该次真实运行使用继承工具的默认配置，但插件已提供可选受限 preset（Reader 零工具、图片派发不变，见[回执](evidence/native-spawn-policy/rc5-reader-preset.json)），尚未以此配置重跑真实模型，也未验证文件/进程沙箱；不含其他注入变体                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| T15不完整SPICE     | PASS | C1/C2不完整端子/未知模型/地缺失/歧义/指令注入稳定拒绝；`simulate` 仅接受显式 op/tran/ac 配置，输出未执行 receipt、netlist SHA-256 和 `SIMULATION_*` 错误码；第 82 轮真实宿主 ambiguous 示例 netlist 以 `unresolved crossings: x1` 拒绝，确认 x1 disconnected 后仍以 `image-to-netlist requires verified/author-confirmed connectivity` 拒绝；第 84 轮在隔离环境用真实 `ngspice-42` 求解固定 RLC 的显式 `op`，回执数值 `v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`，`verify.json` 为 `matches: true`（[证据](evidence/rlc-ngspice/README.md)）；本轮获授权后在隔离沙箱执行冻结 `tran`/`ac` 输入，5,021/3 行原始输出经列名转换后均 `matches: true`（[波形证据](evidence/rlc-ngspice-waveform/README.md)）                      | PASS 仅限本地拒绝、请求准备与固定 RLC 的 `op`/`tran`/`ac`；真实求解来自本地隔离 runner，非 Host 受信 runner；不含其他模型、其他夹具或宿主授权界面                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| T16十轮普通会话    | PASS | C3 Host 模拟验证 auto/explicit/always/off 下工具可见性、提示词和状态一致；第 85 轮以三组独立会话各十轮真实采集：off 无工作台工具/提示，auto 仅 `schematic_status`/`schematic_activate`，always 出现 `schematic` 与 Reader 提示；输入/输出合计分别为 398,281/161、399,443/205、402,436/265；idle 与 always 各缺一条缓存读计数，缓存总差不可测（[三组证据](evidence/t16-three-arm/README.md)）                                                                                                                                                                                                                                                                                                                                         | PASS 仅限单一路由、每组一个会话、十条纯文本消息与 host `request/header` 快照；skill/symbol 归因为 null；最终 provider wire 投影、重试/压缩/其他模型未验证；差值不归因为因果开销；新版[投影器](TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)修正空工具头与日志缺号；[离线适配器探针](TOKEN-BASELINE.md#rc5-离线适配器入口复验)覆盖 90 个普通轮；[启用系统提示历史的对照](TOKEN-BASELINE.md#启用系统提示历史时的轮末边界)发现有工具历史能力时，已释放后的普通续轮仍可能携带旧提示/声明。源码已接入单次重建，在 rc.5 本地假适配器复验通过，[隔离安装版](evidence/t16-three-arm/rc5-system-history-installed.json)结果相同；新版[隔离 headless](evidence/t16-rc5-isolated-go/README.md)同包三组 30/30，Host 快照和目标路由通过，不替代 Web，最终 wire 仍未测 |
| T17中途配置切换    | PASS | startJob会克隆config；render/netlist/reader/role/execute返回job id/start/configHash receipt；Host 回归覆盖已派发旧作业保持 route/configHash、新作业读取新设置，以及 catalog/admission await 中途变更拒绝派发                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | [真实 rc.5 ConfigEditor 与命令探针](HOST-ACCEPTANCE.md#t17发行版-loader-重载期间的-reader-作业)覆盖临时 profile 落盘、非法保存不改写与重挂载读回；目录、附件存储和 Spawn 仍为替身，不覆盖真实模型或工作台 E2E                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| T18双后端同IR      | PASS | C4两种源码、候选报告与IR指纹可用；注入 runner 的模拟回执（源码/产物摘要、版本、大小）与无 runner `SANDBOX_DENIED` 拒绝路径通过；第 84 轮同一固定 RLC IR 经 Schemdraw 与 CircuiTikZ 实际编译为 SVG，均可在 Chromium 打开；从两份实际 SVG 独立回读得到同一 3 组端子（VIN={V1.1,R1.1}、GND={V1.2,L1.2,C1.2} 且参考地、VOUT={R1.2,L1.1,C1.1}），`verify`/`receipt-check` 均为 `matches: true`（[证据](evidence/rlc-backends/README.md)）                                                                                                                                                                                                                                                                                                 | PASS 仅限固定 RLC 与非 Host 受信 runner；[AND/OR 三份候选](evidence/mixed-gates-source/README.md#本轮获授权执行结果)已在隔离目录实际执行并从实际 SVG 几何回读六组端子、门形与体内标记，仍非 Host 受信 runner；标准认证、Windows 或用户 profile 未验证                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### EDA 客户端补充证据（2026-12-01）

此前 P2 只能给出侧车回读。本轮在 Windows 宿主的嘉立创EDA专业版 V4.1.105 上打开重建夹具，得到客户端自己的整工程网表与检查结果：

- 单页 `dsh-passive-fixture`：`VIN`/`MID`/`VOUT`/`REF` 四网八端子与预期一致（[读数](evidence/eda-client-netlist/README.md)）；`getNetlistFile()` 导出的 `.enet` 与网表 API 逐字节相同（7,658 B / `252e78e2…`）。
- 两页 `dsh-flat-passive-fixture`：**读回了投影器编码的两个跨页组**（`NET_1`、`REF`），未绑定的两页局部 `GND` 保持独立（`NET_4`、`NET_2`）（[读数](evidence/eda-client-two-page/README.md)）。
- 客户端 `sch_Drc.check` 对两工程均返回 0 条；侧车 ERC 对单页报 2 条 `W001`，规则集不同、不能互相替代。
- 视觉：客户端截图存档于 [eda-client-shots](evidence/eda-client-shots/README.md)，仅证明能打开与页结构一致，不做视觉正确性判定。

仍未覆盖：真实图片 Reader、跨页层次复用、PCB 布局与 PCB DRC、制造导出文件落盘。

## T02 运放拓扑夹具与内置预览

`vp exec node --test tests/core/opamp-golden.test.js tests/core/connectivity-readback.test.js` 核对[反相](../tests/fixtures/opamp-inverting.ir.json)和[同相](../tests/fixtures/opamp-noninverting.ir.json)两套通用运放 IR。每套按独立期望比对 9 个逻辑端子、6 个网络，覆盖正负输入、反馈支路和独立双电源。本地测试检查所生成 SVG 的引线和网络标签，以及供电脚显示、隐藏和提示；供电映射在报告中保留，IR 和拓扑指纹不变。供电连接缺失或工程图试图隐去供电脚时拒绝输出。

Schemdraw 源码遵循 0.23 的[运放锚点](https://schemdraw.readthedocs.io/en/0.23/elements/electrical.html#operational-amplifiers)和[放置契约](https://schemdraw.readthedocs.io/en/0.23/usage/placement.html)：同相、反相、输出分别绑定 `in2`、`in1`、`out`；显示供电脚时从 `vd`、`vs` 引出网标，隐藏时省略这两条引线但保留报告和 IR 的供电映射。

CircuiTikZ 源码参考[公开手册的放大器锚点摘录](https://git.texlive.info/CTAN/tree/graphics/pgf/contrib/circuitikz/doc/circuitikzmanual.tex?id=1bac51c9be71358b55925783e16f3d8bc03d630b#39)，测试 `+`、`-`、`out`、`up`、`down` 的端子绑定及供电脚显隐。固定版本的手册全文未取得，本节条目最初只验证源码；后续已完成实际编译与回读。标签中的 `Ω` 转为固定 LaTeX 命令 `\ensuremath{\Omega}`，其余用户标签仍按文本转义。

图元未核验，严格预设仍拒绝。SPICE 仍不支持运放。实际产物与回读见[运放证据](evidence/opamp-backends/README.md)。

运放[归档回读](evidence/opamp-backends/README.md#独立回读)的 SPICE 参考只取图例，而非 `GND` 网名。两后端八份旧回执可复算，另有动态图例对照；不扩大 T02，也未重跑外部绘图或仿真。

## Reader 真实 PNG 冒烟（不改变验收状态）

DSH `0.2.2-rc.5` 专用测试会话通过聊天命令将仓库自有 RLC PNG 发送到已授权的 OpenCode Go / `deepseek-v4.1-flash`；原生 Reader 返回可校验的 `provisional` IR（4 器件、8 端子、3 网络、6 条未决项）。原回执经本地 Default SVG 重绘，端子网标与夹具匹配，机械源码、SPICE 和严格预设仍拒绝。见[实际回执、预览与复跑命令](evidence/reader-rlc/README.md)。这不是混合标准、模糊交点或其他负例样本，未做人工确认或安装后重绘；T03/T07/T11/T12/T14 的独立后续记录见上表。作业耗时不纳入 T16。

## 自然语言绘图与动态激活的补充证据

[隔离真实模型冒烟](evidence/rc5-live-text-go/README.md)观察到中文 RLC 需求触发重工具，返回预览和两种候选源码的成功回执；保留一次结构化文本拒绝及停用后的轻工具快照。只归档转录，不改 T01–T18 判定，不等同后端编译或 T16 普通轮。

## T07 同一裁片第二份真实 Reader 回执

[专用 Web 会话的成功回执及本地 Default SVG](evidence/reader-photo-run2/NOTES.md)核验了同一照片摘要、四个单端子候选和 X1/X2 未决，SPICE 与机械源码仍拒绝。与首次把四个环解释为两把开关的结果不同，分类不一致本身也是限制。发布包内的 Host 操作层及工作台交互回放均复得逐字节相同的 SVG；两处补证要求可见、决议留空。不改 T07 限定 PASS，不算独立人工确认或第二份 IR 的已安装页面验收。

## T07 真照片历史 IR 的真实页面重绘

[实际工作台取证](evidence/workbench-live-photo-archive/README.md)校验既有原始临时 IR、重绘并实际下载 SVG。X1/X2 和 `provisional` 保留，网表明确拒绝。未重新派发 Reader 或人工确认；不扩大 T07 的低清裁片范围。

## T03/T13 通用电阻候选回读（不扩大标准验收）

[实际双后端 SVG 的几何回读](evidence/rlc-backends/README.md#通用电阻实际矢量几何)追加固定 RLC 电阻的体框、引线和端子锚点读数；两后端宽高比与体框/引线线宽比不同，不能用一项代替逐后端审计。未获得规范几何和发布授权结论，仍为 0 个 `verified` 运行时图元；既有 T03/T13 限定判定不变。

[通用电容双后端归档回读](evidence/rlc-backends/README.md#通用电容实际矢量几何)补充固定 RLC 的极板和端子锚点证据，不新增外部后端执行，也不扩大 T01/T03/T13/T18 判定。

[通用线圈双后端归档回读](evidence/rlc-backends/README.md#通用线圈实际矢量几何)补充 L1 轮廓和端子证据；内置回归确认四个半圆及引线。无新的机械执行或严格验收。

## T03/T13 理想电压源候选回读（内置 SVG）

[GB/T 4728.2—2018 S00206](SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)的圆内笔画与端子同轴；这是图元轮廓，不是导线短接。`vp exec node --test tests/render/rlc-golden.test.js tests/render/glyph-geometry.test.js` 核对该笔画、左右极性、原始 IR、两端网络、拓扑指纹与 SPICE 文本。严格预设拒绝范围、T03/T13 判定不变；本次未运行机械后端或已安装工作台。另在同一 RLC 用 [IEC Custom 覆盖](SYMBOL-AUDIT.md#理想电压源-s00206iec-非严格-svg)核对同轴笔画，并明确区分实际引用的 2025 快照与所选 2026 DB；不作为 2026 版、机械后端或严格标准验收。

[通用电流源 S00205 候选](SYMBOL-AUDIT.md#理想电流源-s00205通用-svg)只按主体图样改画横向直径；回归核对端子顺序、IR、拓扑、SPICE 源行和严格式拒绝。未核方向标记或执行机械后端，T03/T13 判定不变。

## T03 混合来源夹具与逻辑门预览

[合成夹具](../tests/fixtures/mixed-gates.ir.json)记录 IEEE、IEC、GB/T 候选家族及手工设置的图面观察。`vp exec node --test tests/render/mixed-gates.test.js` 核对 8 个逻辑及电阻端子分属 6 个网络。Default 和 IEEE Classic 使用两输入 AND/OR 的特征形候选，Custom 可显式选择 IEC 或 GB/T 矩形候选；预设切换保留原 IR、源观察及拓扑指纹。逻辑端子仅限已声明连接的 A/B/Y，不代表封装引脚或供电完整性。[机械源码候选](RENDER-EXECUTION.md#二输入-andor-源码候选)可从已确认或原生数字夹具生成；未实际编译、回读，不扩大 T03/T18。严格式和 SPICE 仍不放行；真实临时 Reader 存档仍不能生成机械源码。工作台绑定回放以分类 IEC + OR 类型 IEEE 验证覆盖优先级、结果和撤销；Host 执行测试以假 runner 核对准许和生成的源码哈希相同，未运行真实后端。

此证据来自本地合成 IR 和内置 SVG 结构，不是实际图片识别、浏览器图面验收或独立几何回读。后续已接入真实 Reader 并离线重绘，见[混合图证据](evidence/reader-mixed/README.md)；同一宿主人工复核闭环仍待验。

## T04–T06 交点图例的补充证据

[线路标准与实现对照](standards-audit/connection-lines.md)区分 T 型相接、带点交叉互连和未决观察。`vp exec node --test tests/render/crossing-geometry.test.js` 复核 T 的接入线在交点收止，X 仍为四臂；不修改端子网络或 IR，未决 T 仍不允许生成机械源码。另以合法的已判不相接 T 复验三个后端均返回 `RENDER_UNSUPPORTED`，不绘制推定间隙；Host 通过相同操作层返回相同错误且无产物。测试不扩大 T04–T06 的观测到拓扑判定，也不证明真实读图、绕线或标准符合性。

## P0-1 供电单元映射校验

`vp exec node --test tests/core/power-unit-validation.test.js` 验证 `power_unit_connections` 存在时必须是对象：端子名不可为空白，网值只能是 `null` 或已声明的非空白网名。无效条目不会参与连通性核对，也不会覆盖合法内联映射；单端子的 `null` 仍表示未知。测试同时覆盖 IR 校验、迁移、元件表、SVG、网表及仿真准备的拒绝路径。

新增规则仅用于开放扩展 `power_unit_connections`；保留 `terminals`、`power_terminals` 的原有 v1 语义与诊断，未修改规范或推断任何接线。共享供电的真实渲染与宿主验收状态不变。

## T08 供电映射检查

`vp exec node --test tests/core/policies.test.js` 验证工程图和 SPICE 上下文的供电检查：同一脚在内联表与供电单元表中指向不同网络时报告冲突，任一表中的空接或未声明网络不会被另一表覆盖。检查不改 IR；允许两张表分别提供不同的供电脚。数字教材与显式理想模型的既有适用范围不变，不代表新增仿真模型。

[SN74HC00N 夹具](../tests/fixtures/sn74hc00n-quad.ir.json)按 [TI 第 5 节引脚表](https://www.ti.com/document-viewer/ja-jp/SN74HC00/datasheet/GUID-D57CCD52-85C8-4FA9-97A7-F983EE15EC92)记录一个 PDIP-14 封装、四个 NAND 单元和唯一一对共享供电脚（7→GND、14→VCC）。`vp exec node --test tests/core/shared-power-golden.test.js` 对照独立录入的 14 个端子与 11 个网络，验证显示策略不改 IR，缺失、交换或冲突的供电映射不能通过对应的检查。网络是演示数据，不是 TI 应用电路。内置 SVG 仅支持此型号明确且正确的 `package_units` 映射，绘制 A–D 四个门及最多一组共享电源。工程图若要求隐藏门上的供电脚，必须保留单独的可见供电单元。报告仍保留一个物理封装和完整端子映射。测试核对 SVG 结构、引线和标签，浏览器与独立回读另见[内置 SVG 证据](evidence/builtin-package-preview/README.md)，外部后端尚未支持。

## T09 比较器供电与外部上拉

[LM393P 夹具](../tests/fixtures/lm393p-pullups.ir.json)引用 [TI SLCS005AH §4 的 PDIP 引脚表](https://www.ti.com/document-viewer/LM393/datasheet/GUID-CF6D9816-73DE-4971-A2D7-FBC85135CE0D)。芯片供电网 `VCC_IC` 与上拉电源网 `V_PULLUP` 独立；R1、R2 分别把两个输出接至上拉电源。两条网络的电压及器件额定条件未指定。

`vp exec node --test tests/core/lm393-pullups.test.js` 用独立定义的 12 个端子和 9 个分组验证 IR，检测上拉电阻遗漏、输出误接及两条电源网被合并。内置 SVG 按固定 PDIP-8 器件映射绘制两个开集电极比较器单元及共享供电，默认显示 IR 已有的上拉电阻。工程图隐藏供电脚时须保留独立的可见供电单元。严格预设、机械源码及 SPICE 导出仍拒绝该器件。

仅在连通性确定的 `analog_analysis` 内置预览中，`external_pullups: hide-with-note` 可用说明替换上拉电阻图形。LM393P 实例须在 `external_pullup_branches` 中分别以物理输出脚 `1` 和 `7` 声明 `{ resistor_id, rail_net }`。每项须指向不同的现有电阻，其两端必须接至声明的上拉网和对应输出网。上拉网不能是芯片供电网或任一比较器输出网。省略的电阻、输出网和上拉网均在图内注明，并列入 `report.omitted_pullups`；完整元件表、IR 和拓扑不变。声明缺失、接线不符、连通性不确定或不在模拟分析上下文时拒绝省略。浏览器与独立回读另见[内置 SVG 证据](evidence/builtin-package-preview/README.md)，外部后端尚未支持。

## T10 ADC 多电源域与基准

[ADS8681W 夹具](../tests/fixtures/ads8681w-domains.ir.json)按 [TI SBASAY5A §4](https://www.ti.com/document-viewer/ADS8681W/datasheet/GUID-6FE2732F-7B5A-4FD2-9598-D4236C132259)记录 RUM 封装的 16 个编号端子与 15 个网络。物理 `REFIO` 脚使用 `VREF` 角色，与 `REFCAP`、`AVDD`、`DVDD` 分开；`REFGND` 在夹具中明确接到 `AGND`。`DGND` 在此抽象拓扑中是另一网络，不表示建议隔离模拟地与数字地。无编号的裸露焊盘 EP 未建模；夹具不指定参考源模式、电压或器件模型，不是可工作的应用电路。

`vp exec node --test tests/core/adc-domains.test.js` 比较独立定义的端子分组，可发现供电、接地和基准网络误合并或参考地变化。IR 迁移保留 `terminal_roles` 与 `ground_role`；仅角色变化时，带标签的 IR 指纹变化，端子分组比较仍可相同。显示策略回归验证 VREF 与供电脚的显隐设置相互独立，未执行渲染。

ADS8681W 专用 ERC 核对七个供电、回流和基准角色及其端子归属。供电或基准误接回流、REFIO 与 REFCAP 共网、REFGND 未接 AGND 均报错。模拟与数字供电或回流显式共网不自动报错；基准与供电共网会提示核查，不改变端子角色，也不证明参考模式、电压或设计有效。检查只适用于明确标为 `mixed_signal.adc` 的 `ADS8681W`，不改 IR 或 Schema。

内置 SVG 按模拟、数字、供电和基准分组绘制 ADS8681W 编号端子。`supply_pins` 控制供电组，`reference_voltage_pins` 单独控制 REFIO（VREF）脚，REFCAP 始终保留。域标题的显隐不影响引脚或网名。工程图和 SPICE 上下文拒绝隐藏供电或 REFIO。报告保留全部端子、角色和两项实际显隐状态，预览不改 IR。此处仅验证 SVG 结构；浏览器与独立回读另见[内置 SVG 证据](evidence/builtin-package-preview/README.md)，机械后端和 SPICE 不在范围内。

## T01/T18 绘图执行授权

`vp exec node --test tests/host/host.test.js tests/render/executor.test.js` 验证相同设置的源码预览与执行输入一致，执行须由内部 runner 和逐次授权共同放行，取消或停用时不派发。授权与回执源码摘要一致。模型工具不提供执行动作；默认安装仍拒绝执行。测试使用模拟产物；第 84 轮另在隔离环境直接执行两后端并独立回读实际 SVG，但仍不证明真实 DSH 授权界面、受信 runner 或宿主隔离。

## T01/T18 固定源码回执

在仓库根目录执行 `vp exec node scripts/export-rlc-sources.mjs`，将 RLC 夹具按 Default 预设导出为 `diagram.tex`、`diagram.py` 和 `receipt.json`。脚本只生成源码，回执标记 `source_execution: not-executed`，并记录固定输入和两个源码文件的字节数与 SHA-256。

2026-11-19 实跑后用 `Get-FileHash -Algorithm SHA256` 重算落盘文件，结果与回执一致：

| 文件                                                      | 字节数 | SHA-256                                                            |
| --------------------------------------------------------- | -----: | ------------------------------------------------------------------ |
| [RLC 夹具](../tests/fixtures/rlc-series-parallel.ir.json) |   1238 | `6426fc6e5867f8105c97a227c18fbbb6094de71f3b009406078df1a9696f6a08` |
| `diagram.tex`                                             |    745 | `1756c1748cd88306ad958c9fd620859a04cdbc3b3e0764ed0a5eebf80f2c1055` |
| `diagram.py`                                              |   1224 | `577adae96dfdca92644b6e4d759314f303641023ea0e8cab289d02abf5a417dc` |

第 59 轮在 `aaceb9e` 重跑，夹具和两份源码的字节数及 SHA-256 仍与上表一致。上表所列源码为加入参考地图例以前的版本。

第 60 轮重跑并重新核对落盘字节，夹具未变，源码回执均为 `not-executed`：

| 文件          | 字节数 | SHA-256                                                            |
| ------------- | -----: | ------------------------------------------------------------------ |
| `diagram.tex` |    816 | `9788c1837b25e90f6aa4da3f11d06ffe15344ef2bf081b9688028d81c594b00f` |
| `diagram.py`  |   1324 | `fe11643da93e9e6f39ec29ddb43a68e938442781c7d401d6e332a6de5606b850` |

第 78 轮在运行时 `4c829ff` 未变的工作区重新导出，确认两份源码与留存的第 60 轮文件逐字节一致，落盘回执仍标为 `not-executed`。两份机械源码各有一条显式参考地图例；[RLC 源码专项](../tests/render/rlc-golden.test.js)验证图例依赖唯一的 IR 声明，不从网名猜测，且不修改端子或拓扑。第 84 轮已在实际产物中核对图例、极性、器件值与端子分组；本节只证明源码层摘要与模板。T01/T18 已升为限定 `PASS`（固定 RLC、非 Host runner），见[第 84 轮检查点](CHECKPOINT-84.md)。

## T01/T18 离线回执校验

`vp exec node --test tests/render/readback-evidence.test.js tests/core/connectivity-readback.test.js` 验证：源码或产物的字节摘要不符时拒绝回执；两份摘要相符后仍需比较端子分组，开路、短路或漏端子返回不匹配。测试使用本地字节夹具和手录分组；第 84 轮的分组由实际 SVG 坐标生成。T01/T18 为限定 `PASS`（固定 RLC）。

固定 RLC 夹具也可用[离线命令](RENDER-EXECUTION.md#固定-rlc-离线命令)核对落盘源码、产物和回执。命令测试使用本地文件验证匹配、不匹配与无效输入的退出码，没有运行后端或提取 SVG 几何。

## T01/T18 执行回执与落盘字节核对

`vp exec node --test scripts/verify-render-receipt.test.mjs scripts/verify-rlc-readback.test.mjs` 覆盖原始源码及产物与回执不符、编码和长度异常，以及离线命令的退出码。测试使用本地构造的回执和字节；成功仅表示两份文件与给定回执一致。[回执核对命令](RENDER-EXECUTION.md#离线核对执行回执)与产物回读分开。第 84 轮已取得真实执行与独立回读；T01/T18 为限定 `PASS`（固定 RLC、非 Host runner）。

第 67 轮新增[联合核对命令](RENDER-EXECUTION.md#联合核对执行回执与回读记录)。`vp exec node --test scripts/verify-rlc-run.test.mjs` 用模拟回执和手录分组验证后端、格式声明、源码及产物摘要的错配，以及缺端子、参考地变化与无效输入。第 69 轮确认联合核对只打开一次源码和产物，执行回执不匹配时不打开回读记录。第 84 轮已用真实 SVG 与回读记录运行同一命令；T01/T18 为限定 `PASS`（固定 RLC）。

第 74 轮新增[图面网标转录转换](RENDER-EXECUTION.md#把图面网标转录为回读记录)。`vp exec node --test scripts/prepare-rlc-label-readback.test.mjs` 验证两后端的回读格式、产物摘要错配、未知参考地和重复端子；转录若漏端子，后续分组比较会报告缺失。测试采用人工构造的记录与字节，不证明真实图面证据。

第 78 轮补充两种后端各一组匹配与网标误抄测试。先运行转录转换，再用同一组源码、产物与模拟执行回执运行联合核对；产物摘要不变时，误抄仍返回 `readback-mismatch`。这验证命令能衔接并报告连通性差异，不证明真实执行或独立图面取证。

## T01/T18 端子分组比较

`vp exec node --test tests/core/connectivity-readback.test.js` 使用独立录入的 RLC 端子分组，验证改名与重排不影响比较；断线、短接、端子交换、缺失或多余端子及参考地变化均不匹配。比较器不解析 SVG，不能从输入 IR 或源码标签推得真实几何连通性。第 84 轮已从两份实际 SVG 独立提取端子分组及参考地；T01/T18 为限定 `PASS`（固定 RLC）。

## T01/T18 工作台下载

`vp exec node --test tests/client/helpers.test.js` 验证预览和机械源码可分别下载；对模拟执行回执，校验后端、输出格式、配套源码、Base64 和字节数，解码后的字节与夹具一致。第 62 轮加入手动回执下载；[专项测试](../tests/client/render-receipt.test.js)将两个模拟后端的产物、源码和白名单回执落盘，调用离线核验入口比对原始字节。非法回执元数据只隐藏回执按钮，不影响合法的产物和源码下载。未在已安装 DSH 点击后端产物/回执下载按钮，未验证自动归档；第 84 轮实际产物与回读由隔离直接执行取得，T01/T18 为限定 `PASS`。

## T01/T18 Schemdraw 源码模板

`vp exec node --test tests/render/render.test.js tests/render/rlc-golden.test.js` 核对 Schemdraw 模板固定指定 SVG 画布、`diagram.svg` 和 `show=False`，同时保留 RLC 金标准的端子标注。参数依据 [Schemdraw 0.23 Drawing API](https://schemdraw.readthedocs.io/en/stable/classes/drawing.html#schemdraw.Drawing)。这是源码层校验；第 84 轮已在隔离 venv 中实际执行 Schemdraw 并取得 SVG 与独立回读（固定 RLC）。T01/T18 为限定 `PASS`。

## T01 显式文本到共享 IR（离线）

[固定语法入口](TEXT-AUTHORING.md)从 RLC 样本文本生成共享 IR、内置 SVG 和两种候选源。八个端子、三张网（含显式参考网）的等价分组与手录期望一致，三个后端选择的拓扑指纹相同。另在 rc.5 原生命令和工具执行器回放两路 `draw_text`，验证返回同一 IR、SVG、TeX 源（CircuiTikZ）和报告，未发送真实模型请求。工作台本地回放另验证预览和下载入口不会改稿、二次确认才替换非空 IR、迟到回执不回填。[隔离 profile 的实际安装归档](evidence/installed-text-authoring/README.md)重跑同一命令、工具与工作台回放均通过。另在[认证后的真实页面](evidence/workbench-live-text/README.md)生成固定 RLC 的 SVG，实际下载 TeX、Python 与 IR 并核对字节，在空编辑器采用 IR 后完成校验；取消非空稿替换和无效文本拒绝均不改稿。外部后端未重跑，自然语言未测；不扩大 T01/T18 的仿真或标准范围。

## T01 RLC 金标准复现

`vp exec node --test tests/render/rlc-golden.test.js` 使用 [RLC 串并联夹具](../tests/fixtures/rlc-series-parallel.ir.json)，与测试中独立录入的元件值、极性和端子网络对照。核对 SPICE 输出的实际文本及其解析结果；内置 SVG 按元件检查端子与标注，两种机械源码逐元件检查端子标注。测试不启动外部绘图后端或 ngspice，不证明真实后端生成的 SVG 可打开。

### 内置 SVG 浏览器冒烟

在 Windows 本地用 `agent-browser 0.41.2` 打开生成文件。`HeadlessChrome/157.0.0.0` 成功解析 SVG，未出现 `parsererror`，`viewBox` 为 `760 × 741`。四个元件的文本均有非零边界；从浏览器 DOM 读出的结果如下，顺序为左端、右端、元件值。

| 元件 | 左端 | 右端 | 元件值 |
| ---- | ---- | ---- | ------ |
| V1   | VIN  | GND  | DC 10  |
| R1   | VIN  | VOUT | 100 Ω  |
| L1   | VOUT | GND  | 10 mH  |
| C1   | VOUT | GND  | 100 nF |

该轮归档产物的 SHA-256 为 `965bd796f5deaa8150c0a639a2ec4f305033da0adc3d92e1e2685b4888a25ddb`（历史字节，保留不改写）。电压源修订前的同夹具输出为 `fbf2ba4f5f124e91434a1eea66732236fc3d68cf44d0aa9ae86809b1a077fd9f`（4,330 字节）；接手后补画 [S00206 同轴笔画](SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)，本地生成的旧 SVG 为 `3911530ac38db4c595d8636baa21318a6eb684ebe92bc3df4ca0c230e7032411`（4,286 字节）。将 [SPICE 参考改为纯文字](SYMBOL-AUDIT.md#仿真参考不等同于接地)后，同一夹具的当前 SVG 为 `a9df225cdb734021f7212f35f611ae94eb63da9660aac77dfe6b8dea959beddc`（4,072 字节），未重做浏览器冒烟。归档旧哈希不能用于验收新版产物；以下 PowerShell 命令生成并检查当前版本：

```powershell
$artifact = vp exec node scripts/export-rlc-preview.mjs | ConvertFrom-Json
$session = agent-browser session id --scope worktree --prefix rlc-smoke
agent-browser --session $session open $artifact.url
@'
(() => {
  const root = document.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || document.querySelector('parsererror')) throw new Error('Invalid SVG');
  return [...root.querySelectorAll('g[data-component]')].map(group => {
    const labels = [...group.querySelectorAll('text')];
    if (labels.length !== 4 || labels.some(label => label.getBBox().width <= 0 || label.getBBox().height <= 0 || getComputedStyle(label).visibility !== 'visible')) throw new Error('Missing visible labels');
    const [left, right, id, value] = labels.map(label => label.textContent);
    if (id !== group.dataset.component || left !== group.getAttribute('data-net-1') || right !== group.getAttribute('data-net-2') || labels[0].getBBox().x >= labels[1].getBBox().x) throw new Error('Terminal mismatch');
    return { id, left, right, value };
  });
})()
'@ | agent-browser --session $session eval --stdin
agent-browser --session $session close
```

将返回的四行与上表比较。此检查只验证内置 SVG 能打开及标签可读；第 84 轮另行核对两份后端实际 SVG 的图面与回读（固定 RLC）。内置预览的几何连通性、Windows 与用户 profile 仍未验证。

## P1-2 元件表补充证据

`vp exec node --test tests/core/components-csv.test.js tests/host/host.test.js tests/client/helpers.test.js`：验证 RC 金标准元件值及端子映射、电源映射、CSV 转义与公式前缀防护，以及 `/schematic` 命令和模型工具返回一致的结果与错误、Client 选择 `components.csv` 下载。CSV 只列出 IR 已有映射，不确认歧义、不生成全网表，也不证明真实 DSH 页面下载或 ngspice 执行通过。打开不可信来源的 CSV 时，建议将各列按文本导入。

## P1-2 仿真执行边界

`vp exec node --test tests/core/simulation.test.js tests/core/simulation-runner.test.js tests/host/simulation.test.js` 验证：`simulate` 只准备 `op`、`tran`、`ac`；`simulate_execute` 默认拒绝，不向模型工具公开。有受信 runner 时仍须逐次授权，只允许带显式直流源的 `op`。用模拟回执验证版本、采样边界及网表和波形摘要。回执中的拓扑指纹来自输入 IR，不是对求解器输出的连通性回读。第 84 轮已在隔离环境运行真实 `ngspice-42` 的固定 RLC `op` 并取得可复现回执；Host 受信 runner 仍未接通。真实接入前，宿主须提供逐次授权及受控 runner，并实测文件根、网络、CPU、内存、超时与产物上限；取消信号不证明进程已终止。

[固定 RLC 工作点验收规程](SIMULATION-ACCEPTANCE.md)给出独立解析值、方向、容差与网表及回执核验命令。`vp exec node --test scripts/verify-rlc-op.test.mjs` 覆盖本地准备网表、双摘要、极性、容差和缺测。第 79 轮追加内存模拟 runner 与离线命令的串联回归：执行器生成的摘要均有效时，反向电流仍返回 `op-value-mismatch`。第 84 轮已执行真实 ngspice `op`，T15 仍为限定 `PASS`。另有[`tran`/`ac` 离线波形核验](SIMULATION-ACCEPTANCE.md#固定-rlc-tranac-离线波形核验)，含只读 ASCII raw 转换；两份[固定输入](SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已冻结并静态核验。波形仍仅测试合成样本，不增加求解或 Host runner 证据。

## P1-3 角色派发边界

`vp exec node --test tests/host/roles.test.js` 使用本地 Host 模拟验证：任务不能覆写角色权限；模型目录加载和图片准入后检查父模型及推理强度；派发前重读会话允许列表及启用状态。检查不通过时不启动子代理；成功仅返回临时提案及授权来源，不改写 IR。此证据不覆盖真实 DSH 核准、模型调用、深度与并行上限、费用统计，或已派发任务的取消行为。

## P0-3 Reader 图片准入

`vp exec node --test tests/host/reader-admission.test.js tests/host/host.test.js tests/host/roles.test.js`：Host 模拟验证，Reader 在向附件服务提交编码图片前检查目标模型的图像能力和会话授权，并合计已有图片与待准入图片数量。请求只能收紧配置上限；附件服务返回缺项或无效图片时拒绝整批继续派发。准入等待后重新检查父路由、会话授权、取消和停用状态。新增[附件来源门禁](READER-ACCEPTANCE.md#入站附件来源门禁)：拒绝 `options.images` 裸/嵌套的持久引用与非法混合批次，Reader 和视觉角色在本地假宿主上均为零新增准入、零 Spawn。[发行版命令探针](READER-ACCEPTANCE.md#发行版命令准入与日志验证)另用真实命令服务、内存存储与假 Spawn 核对 Base64、来源拒绝、取消、命令配对及原始参数不复制入命令日志。检查不撤销宿主已经接收的命令附件或已完成的存储；图片字节验证由宿主负责。[原生 Reader 集成探针](READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)另验证发行版本地附件库与实际 Spawn、未决网表拒绝、模型伪造人工修订字段拒绝与运行中子会话取消/注销；后续从[真实安装归档的 Host 入口](HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)加载正式 Config schema 并复验默认 Reader。从[新版安装归档](evidence/installed-synthetic-review/README.md)用同一固定 IR 继续完成旧摘要拒绝、合成修订、保留观测的重绘和临时状态网表拒绝。现用工作树入口另验证重复 `no_diagram` 键的子回复拒绝；离线测试覆盖围栏、转义等价键和文本上限。识读结果仍是固定夹具，不能扩大 T07 或 T14 的真实图片验收范围。本回归未发送图片；T12 的真实 text-only 拒绝另见上表，T17 的 Loader 服务证据亦使用图像存储与 Spawn 替身。

## P0-3 人工确认与重绘

`vp exec node --test tests/host/host.test.js tests/client/helpers.test.js`：用模拟 Reader 和命令执行器验证从临时 IR 预览、人工确认到重绘。模型工具不提供 `confirm_crossing`；命令按当前 IR 检查修订摘要，保留交点原始观测，单次确认不提升整图状态，不能解锁机械源码或网表。修订摘要用于发现编辑冲突，不是身份签名。工作台请求构造有单测，未在真实 DSH 页面点击确认，未调用真实视觉模型。

第 75 轮新增[真图 Reader 验收规程](READER-ACCEPTANCE.md)，区分预先标注、实际路由、人工复核与重绘。两项无图响应的 Host 模拟回归验证：模型附带的 IR、修订或作业字段不会进入无图回执；无图回执不算成功识读，也不代表没有派发模型。

新增[复核回放](READER-ACCEPTANCE.md#本地复核回放与安装后取证)：新版工作台只列出当前已校验修订中的待定交点，默认无连接决议。用归档照片 IR 对照 X1/X2 坐标与证据说明，保持都未确认并验证网表拒绝；[落盘 Default SVG](evidence/reader-photo/preview.svg)在浏览器显示两把打开的开关、四个端子网标及两个原始待定点，不恢复原图几何；用归档 RLC 验证可预览但不产生虚构交点；另用合成 IR 验证显式确认、修订审计及重绘。事件回放另验证新草稿或会话拒收迟到的 Reader/修订回填，模拟 `noDiagram` 回执显式区分无图与旧草稿。待定区新增本地 PNG 对照：只预览，不对齐、不预填决议、不派发或随确认上传。[安装归档回放](evidence/installed-local-review/README.md)复验实际 Client 与 Host 在内存 Remote 上的命令往返，不把它计作实际 Web 验收。以上以本地 Client、实际 Host 修订或模拟 Reader 回执运行，未在已安装页面点击或重新派发 Reader，不改变 T07/T11 的验收范围。

## P0-3 Reader 输出与人工证据

`vp exec node --test tests/host/host.test.js tests/host/reader-admission.test.js`：Reader 在校验拓扑前拒绝模型输出中的 `revision_state`、交点 `user_confirmation` 或不确定项 `resolution_status`，返回 `READER_INVALID_IR`，不输出部分 IR。正常读图结果保留交点观测与不确定性，状态只能为 `draft` 或 `provisional`。本地模拟只验证 Reader 的输出边界，不验证通用 IR 的证据真实性；T14 的真实 Reader 单样本证据另见上表。

## P0-4 认领消息的有限自动路由

[发行版 rc.5 工具与提示服务探针](HOST-ACCEPTANCE.md#rc5-有界自动激活)及 `vp exec node --test tests/host/auto-activation.test.js` 验证直接意图、普通聊天、取消与轮末释放；另用锁定的真实 AgentLoop 和原生工具执行器，在内存 Session 以假适配器确认首步与续步重工具可见、实际 Default RC SVG 返回、下一轮无重工具和提示、宿主拒绝时无适配器请求。未调用真实模型或工作台。看见工具不等于调用授权，若下游移除首次认领输入，冻结工具仍不能执行。实际 Spawn 对照验证，子 Session 的程序化 `source.kind=user` 直接请求不再自动获得重工具或提示；这不隔离全局工具。新增[子作业 Token 回执](HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)只用合成计数验证；既有 T16 三组真实 Token 结果须在新候选上重测，T17 不变。

## 待补证据

- Windows/Linux CI目前仅有配置，未推送/远端执行。不能替代安装E2E。
- 原Python测试本机缺jsonschema：52 discovered、50通过、2错误；不是68通过。见 [环境记录](ENVIRONMENT.md)。
- 固定 RLC 双后端已完成（第 84 轮）；固定运放也已完成（限定）；继续补逻辑门、Reader 图像闭环与 Host runner。缺依赖需明确环境授权，不另起不受 DSH 约束的 HTTP 或 Agent 循环。
- [第 82 轮隔离宿主冒烟](CHECKPOINT-82.md)只覆盖隔离 Linux web-template profile 的安装/Client 激活/工作台/示例/Validate/报告/元件 CSV/非认证 ERC/仿真请求/网表/内置 SVG Render/卸载清理；不覆盖用户 web profile、Windows、`/schematic status` 聊天命令、真实模型/Token/角色或 Reader 真图。第 84 轮另行把 T01/T18 升为限定 `PASS`（固定 RLC、隔离直接执行、非 Host runner）；其他场景后续范围见上表。
- 总体DoD仍未达到。此表随验证产物与命令结果更新，不能在单阶段结束时批量置PASS。
