---
title: "dsh-schematic｜产品方案书"
subtitle: "双向电路原理图智能插件｜IEEE / IEC / GB/T · Schematic IR · DSH Agent"
version: "1.0 · Delivery Baseline"
date: "2026-11-18"
status: "交付开发规范（PRD + 技术设计 + 验收契约）"
source_baseline: "dsh-schematic-spec v0.4 离线原型"
---

# dsh-schematic｜双向电路原理图智能插件产品方案书

> **交付目标**：以本文件作为实现过程的唯一需求总纲，以随包 `prototype-v0.4/` 的源码、Schema、Prompt 和测试作为可复用的技术起点。开发 Agent 应优先交付一个能在实际 DSH 中安装、配置、自动识图、生成电路图并可靠保留电气拓扑的插件，逐项满足验收条件。文件中的 API 名称和适配方式以开发时锁定的 DSH 版本实际接口为准，不允许凭旧文档猜测并声称已集成。

| 文档属性 | 内容 |
|---|---|
| 产品代号 | `dsh-schematic` |
| 产品定位 | DeepSeek Harness（DSH）原生插件；通用电路**原理图**（schematic diagram）的读、写、转换、校验与分析 |
| 核心用户 | 电路理论、模拟电子技术、数字电子技术的学习者、教师及电路研发人员 |
| 范围边界 | **二维电路原理图与逻辑图**；不以 PCB 布局布线、板级制造文件、照片中的 PCB 铜箔反向工程为核心功能 |
| 视觉读图策略 | **自动识别** IEEE、IEC、GB/T、旧式教材和混合画法；不受输出范式设置约束 |
| 默认画图范式 | **Default (IEEE 91/91a logic + GB/T other symbols)** |
| 机械绘图后端 | **CircuiTikZ（`.tex`）**、**Schemdraw（`.py`）**；生成可编辑代码并渲染 SVG/PDF/PNG |
| 统一数据契约 | `Schematic IR`：图像观测、器件与端子、电气网络、标注、歧义和渲染配置分层 |
| 执行策略 | 懒加载：常驻轻量路由；识图／绘图／网表／仿真能力按需激活，控制上下文 Token 与工具开销 |
| 当前基线 | 已有 v0.4 离线原型，**68 项单元测试通过**；实际 DSH 宿主适配、视觉模型推理、完整渲染器与 ngspice 执行尚未实现 |

## 0. 决策摘要与硬性原则

1. **读图与画图解耦**。用户选的符号 Preset 只控制**输出**；输入图片按逐器件视觉证据识别标准，允许多标准混用和无法确定的符号来源。
2. **IR 是唯一中枢**。图像、自然语言、手工修改先转成可校验的电气 IR，再流向绘图、网表、图分析、仿真和可能的 EDA 转换；禁用“从图片直接猜一段漂亮的 CircuiTikZ 就当作已读懂”的旁路流程。
3. **电气拓扑优先**。电源隐藏不删除网络；交叉线无圆点的状态未核实则标记为歧义；逻辑正确性、端子极性、网络连通必须经确定性检查。
4. **标准可追溯**。三套标准作为独立命名空间；每个图元都记录标准版本、符号号/出处、实现后端、核验状态。仅通过 `European`/`IEEE` 样式开关**不得宣称**严格国标合规。
5. **按需加载**。普通聊天不注入整套符号表、绘图手册和重型工具。启用、升级、卸载均以 DSH 官方运行时生命周期为依据。
6. **人机协同的可证实性**。视觉模型输出候选观测与不确定性；规则引擎进行 Schema/拓扑/网络检查；仿真仅基于已确认、具备模型与激励条件的电路。
7. **宿主优先**。复用 DSH 的模型目录、thinking effort、Subagent、配置管理、授权与沙箱；避免维护第二套密钥、权限或自定义 Agent 循环。

## 1. 目标、非目标与用户故事

### 1.1 核心目标

- **G1 画图**：从语言、已确认 IR 或原图重绘，生成正确、清晰、规范且可编辑的电路图。
- **G2 识图**：从图片中定位电路图，识别元件、连接、交叉、标注、符号来源，产生可审计 IR。
- **G3 转换**：对同一 IR 在 IEEE / IEC / GB/T / Custom 输出范式间切换，保持端子—网络语义不变。
- **G4 分析**：输出元件表、端子连线表、连通图、有限网表、ERC 报告，以及条件满足时的 ngspice 模拟。
- **G5 可配置、低开销**：GUI 可以选择输出范式、供电可见性、读图模型、effort、可选 Subagent 层级与触发模式。

### 1.2 非目标与明确排除

- P0/P1 阶段不提供 PCB Layout、Gerber、走线阻抗控制、封装选型、生产级 BOM/DRC、全自动器件模型识别。
- 不保证任意复杂扫描图一键识读到“可直接制造/仿真”的正确程度。低置信度交点应留下明确歧义。
- 不自动补全照片里未出现的 VCC/VDD、电压值、PIN 编号、隐藏跨页信号连接、器件 SPICE 模型。
- 不把 IEEE/IEC/GB/T 的全量受版权保护图元重新打包分发；标准逐符号审核和授权访问单独处理。

### 1.3 用户故事与验收输出

| ID | 用户意图 | 应有结果 |
|---|---|---|
| U01 | “画一个反相运放，按我的默认风格” | 采用 GB/T 一般元件 + IEEE 特形逻辑门（如出现）；输出源代码、矢量图与拓扑摘要 |
| U02 | “这张照片是什么电路？” | 触发读图；若图片包含电路，返回逐器件候选、连线与歧义清单、可供讲解的 IR |
| U03 | “这张图混了方框门和 D 形门，重新画成国标” | 输入混合识别；输出仅应用 `GB/T Strict`，保留拓扑、极性、数值 |
| U04 | “把 74HC00 的供电脚画出来” | 动态覆盖 `supply_pins=show`；共享 VCC/GND 与封装单元关系正确 |
| U05 | “这一处十字交叉是否相连？” | 报告圆点/跨线弧/端点证据，必要时标记 ambiguous 并定位原图区域 |
| U06 | “导出 RC 电路网表并仿真瞬态响应” | 在 verified IR、接地、激励、模型齐备时导出、执行并报告；否则给出阻断原因 |
| U07 | “今天只讨论电路知识” | 不装载重型 Reader/Renderer，不要求用户手动关闭插件 |

## 2. 三套标准数据库与版本治理

### 2.1 标准选择及法律状态

| 命名空间 | 基线文献 | 选用原则 / 状态 |
|---|---|---|
| IEEE_GENERAL | **IEEE/ANSI 315-1975**、**IEEE/ANSI 315A-1986** | 广泛使用的传统电气、电子图形；IEEE 已将相关版本列为 Inactive-Reserved |
| IEEE_LOGIC | **IEEE/ANSI 91/91a-1991**（含 91-1984 主体及 91a-1991 补充） | 传统美式逻辑门特形符号；综合版为 Inactive-Reserved；用于教材图样，不宣称现行标准 |
| IEEE_DRAW | **IEEE 991-1986** | 逻辑电路图相关绘制参考，实际条款按获得的原文核对 |
| IEC | **IEC 60617:2026 DB** | 最新发布数据库（发布日期 2026-03-04）；图元级 ID 和使用权限需授权审计 |
| IEC_DRAW | **IEC 61082-1:2014**、**IEC TR 61734:2006** | 技术文件规则、模拟与逻辑符号使用辅助参考 |
| GB/T | **GB/T 4728.1～.5-2018**、**GB/T 4728.6～.13-2022** | 国标分册按各自现行版本选取；本表为版本基线，发行前二次核验 |
| GBT_DRAW | **GB/T 6988.1-2024** | 电气技术用文件编制规则；2025-04-01 实施 |
| GBT_GUIDE | **GB/Z 160-2025** | 规范设计辅助参考；须核实文献的具体适用内容 |

**实现要求**：标准状态（`current` / `legacy-inactive`）、出版版本、符号标识、授权/审计状态作为结构化元数据。发布时重新检查各官方目录；禁止因为 IEEE 91/91a 已存于数据库就写成 IEEE 最新 active 标准。

### 2.2 元件树：标准体系 → 大类 → 具体元件

三套体系共同映射到语义 `component_id`，符号几何、出处和变体独立存储。例如 `logic.and` 是电气功能，`IEEE_LOGIC/and/distinctive` 是画法。以下表用于**初始化分类树**，并不代表每个标准都已核验包含全部列举变体。

| 大类 key | 代表元件 ID / 示例 | IEEE 主要出处 | IEC 主要出处 | GB/T 主要出处 |
|---|---|---|---|---|
| `conductor` | wire、junction、terminal、bus、ground、connector | 315/315A | 60617 DB | 4728.3-2018 |
| `qualifier` | polarity、variable、shield、waveform | 315/315A | 60617 DB | 4728.2-2018 |
| `passive` | resistor、potentiometer、capacitor、inductor | 315/315A | 60617 DB | 4728.4-2018 |
| `semiconductor` | diode、LED、BJT、JFET、MOSFET、SCR | 315/315A | 60617 DB | 4728.5-2018 |
| `energy` | independent source、transformer、generator、motor | 315/315A | 60617 DB | 4728.6-2022 |
| `switch_control` | SPST、SPDT、relay、fuse、circuit breaker | 315/315A | 60617 DB | 4728.7-2022 |
| `measurement` | meter、lamp、buzzer、indicator | 315/315A | 60617 DB | 4728.8-2022 |
| `analog` | opamp、comparator、amplifier、analog switch、multiplier | 315/315A | 60617 DB | 4728.13-2022 |
| `logic_basic` | AND、OR、NOT、BUF、NAND、NOR、XOR、XNOR | **91/91a** | 60617 DB | **4728.12-2022** |
| `logic_sequential` | SR latch、D/JK/T flip-flop、register、counter | **91/91a** | 60617 DB | **4728.12-2022** |
| `logic_function` | mux、decoder、encoder、adder、comparator | **91/91a** | 60617 DB | **4728.12-2022** |
| `telecom_switch` | switching/peripheral functions | 315/315A（需核对） | 60617 DB | 4728.9-2022 |
| `telecom_tx` | antenna、transmission line、modulator | 315/315A（需核对） | 60617 DB | 4728.10-2022 |
| `building` | luminaire、socket、installation symbol | 315（需核对） | 60617 DB | 4728.11-2022 |

GB/T 4728.1-2018 是一般要求，功能性标准条款主要在对应分册。元件大类可以在 UI 中折叠浏览；数字元件需要进一步细化符号变体（正/反相泡、时钟边沿、三态输出、施密特触发、低有效端子）。

### 2.3 单图元元数据契约

每个符号须有：`semantic_component_id`、`symbol_variant_id`、`family`、`standard_number`、`edition`、`symbol_identifier`（可空但不得伪造）、`status`、`source_url`、`licensed_reference`、`geometry_asset`、`terminals`、`supported_renderers`、`verification_state`（`unreviewed` / `reviewed` / `verified`）、`reviewer`、`verified_at`、`notes`。

严格模式只接受 `verified` 图元；无法满足时显式报错或让用户选择退出严格模式。区别“该标准列有这个类别”和“该绘图实现已通过原图核验”。

## 3. 输出 Preset 与冲突解决

| Preset ID | 界面名称 | 规则 | 合规标签 |
|---|---|---|---|
| `default` | **Default (IEEE 91/91a logic + GB/T other symbols)** | 继承 GB/T；`logic_basic` 优先 IEEE 91/91a 特形；`logic_sequential` 仅在有适当已核验符号时选 IEEE，其余显式回退 GB/T | `hybrid` |
| `gbt-strict` | GB/T Strict | GB/T 4728 对应分册 + GB/T 6988.1；无已核验图元则阻断 | `strict-candidate` → 审计后才可标 `verified-conformant` |
| `iec-standard` | IEC Standard | IEC 60617:2026 DB + IEC 61082-1:2014；缺图元阻断或经确认处理 | `strict-candidate` |
| `ieee-classic` | IEEE Classic | IEEE 315/315A 通用符号 + 91/91a 逻辑符号 | `legacy` |
| `custom` | Custom | 从指定 Preset 继承，按大类／单元件／符号变体覆盖 | `custom-mixed` |
| `legacy-textbook` | Legacy Textbook | 允许用户指定历史教材符号和跨线习惯；始终标记非严格 | `legacy` |

**覆盖优先级**：单一符号变体 > 单个元件 > 元件大类 > Preset 继承 > 基础命名空间默认。用户应能在 UI 查看“最终解析结果”，并能撤销覆盖。**读图始终忽略这些输出偏好。**

回退策略：严格 Preset = `fail-closed`；混合 Preset = `explicit-fallback + report`，禁止悄悄替换为看起来类似的符号。绘图报告列出实际符号来源和未核验项。

## 4. Junction / Crossover：连接与跨线

### 4.1 标准与三种课堂常见约定

连接点和无连接交叉已属于标准技术文件绘制规定的范围，主要参照 IEEE 315-1975 的导体连接/交叉条款、IEC 61082-1:2014、GB/T 6988.1-2024。**严格画图模式由目标标准决定交点画法**，不另行叠加独立跨线风格；仅 `Custom` / `Legacy Textbook` 提供历史约定覆盖。具体每种交叉图样能否宣称符合特定版标准仍须逐条核对。

| 编号 | 策略 ID | Junction：相连 | Crossover：不相连 | 规则 |
|---|---|---|---|---|
| 1 | `dot_plain` | 实心圆点 | 普通直线相交，无圆点 | 常见现代原理图画法 |
| 2 | `dot_bridge` | 实心圆点 | 弧形跨线桥 | 双重显式标记，裸 X 未给出充分含义 |
| 3 | `plain_bridge` | 不额外标点 | 弧形跨线桥 | 历史教材兼容；仅有其他证据支持时接受无点相连 |

**读图必须同时考虑** `unknown`、`mixed`。跨线弧在这里特指**导线跨越而不电连接的绘图符号**，与电路功能意义上的旁路（bypass capacitor/path）不同，内部命名建议 `crossover_bridge`。

### 4.2 读图判别顺序

1. 对每个潜在交点记录局部几何：X/T/共线、线段端点是否触及、圆点、跨线桥、缝隙、像素证据与图像坐标。
2. **有明确圆点**通常判为相连；**有明确跨线桥**通常判为不相连；两种证据冲突时保留歧义。
3. 明确 T 形端点接线可作为连接证据，但须检查扫描断裂/过印。
4. **裸 X**：在 1 号且约定确证时可按不相连识别；在 3 号且约定确证时可按相连识别；在 2 号或约定未知时保持 `ambiguous`。
5. 观察到跨线桥并不足以区分 2 号和 3 号：还需要真实 junction 的标注证据。可在单页／局部区块记录约定，而非整本文档强制唯一约定。
6. 图中逻辑、电路工作方式只用作**可疑点提示**，不得单独据此强制合并两网。

### 4.3 硬性不变量

- `ambiguous` 交点必须进入 `uncertainties[]` 与 UI 高亮；未经确认的交点不合并网络；保留候选拓扑。
- 有标记 `disconnected` 的交叉，渲染后必须仍不连接；有标记 `connected` 的 junction，渲染后必须仍共享一网络。
- 一张图可以含多处不同交点风格；读图风格估计为**证据驱动**；画图风格为**Preset 驱动**。
- 网表导出不能掩盖影响电气连接的歧义；SPICE 默认阻断，用户可逐点确认后继续。

## 5. 供电与辅助引脚显示（与符号标准正交）

### 5.1 可调项目

| 设置 | 值 | 教材默认逻辑 |
|---|---|---|
| `supply_pins` | auto/show/hide | 数字门、运放等 IC 的独立供电端子可隐藏 |
| `supply_rails` | auto/show/hide | 可隐藏与分析无关的电源轨 |
| `ground_references` | auto/show/hide | 视分析需要保留参考节点；禁止把地标签一概删掉 |
| `power_domain_labels` | auto/show/hide | 多供电域按需显示 |
| `reference_voltage_pins` | auto/show/hide | VREF 单独控制；不可作为 VDD 处理 |
| `external_pullups` | auto/show/hide-with-note | OC/OD 外接上拉默认显式显示 |
| `hidden_power_annotation` | auto/show/hide | 模拟分析提示已知单/双电源条件 |
| `shared_power_unit` | auto/inline/separate | 多单元 IC 可单独绘制封装供电单元 |

### 5.2 场景 Preset

`textbook_concept`、`digital_logic`、`analog_analysis`、`mixed_signal`、`spice_simulation`、`engineering_schematic`、`ac_small_signal`。工程图确保真实供电网络有明确连接，SPICE 根据实际模型显露相关电源和参考节点；小信号等效图中直流电源替换为交流地属于**显式模型变换**，不可用单纯隐藏操作模拟。

### 5.3 元件物理分类与特殊规则

- **独立供电 IC**：运放、比较器、仪表放大器、乘法器、模拟开关、PLL/VCO、逻辑门、触发器、MCU、FPGA、ADC/DAC 等。其实际供电端子存在于器件模型，教材隐藏只改变视觉表现。
- **通过工作端形成电流通路**：分立 BJT、MOSFET、JFET、某些分立 OC/OD 输出级；不要为其捏造 VCC 引脚。
- **无源器件**：R/L/C、普通变压器；没有独立 IC 供电端子。
- **复杂隔离／多域**：光耦、数字隔离器、电平转换器、栅极驱动器、ADC/DAC 的多个电源和参考域必须按具体器件确定，不推断不存在的端子。
- **OC/OD 输出**：芯片逻辑供电与外部上拉电源是两回事；默认保存/显示真实外部上拉电阻及上拉电源；可能不同电压，仅在器件额定值允许时适用。部分分立/负载配置不需要“上拉到供电”的固定模板，按图像与设计实况处理。
- **VREF**：转换基准与 AVDD/DVDD 在 IR 中是不同 `terminal_role`，即使值偶然相同也不合并语义。
- **Ground**：信号参考、回流、机壳保护地、AGND/DGND 可表示不同语义；只有明确图面证据和作用域规则才合并其网络。

## 6. Schematic IR：统一中间表示与数据契约

### 6.1 分层设计

```
Document + Source Provenance
 ├─ Observation Layer（bbox、线迹、圆点、跨线弧、文字、置信度）
 ├─ Interpretation Layer（逐图元标准候选、画法约定、歧义）
 ├─ Electrical Layer（元件、端子、net、供电、极性、参考）
 ├─ Layout Layer（元件布置、正交走线、标注约束、crossing）
 ├─ Render Request（输出 Preset、后端、格式、供电显示）
 └─ Validation Provenance（校验结果、人工确认、执行工具和版本）
```

**不可逆损失最小化**：原图的图形位置、线迹与标签保存在 Observation，语义拓扑保存在 Electrical；改变输出风格不覆盖原始观测。多次纠错应通过稳定 ID 增量修改。视觉模型只负责提出证据及候选，确定性程序负责合并与校验网络。

### 6.2 主对象定义

| 对象 | 核心字段 | 必要条件 |
|---|---|---|
| Document | ir_version、document_id、source、read_status | 明确来源与识别/验证状态 |
| Component | id、type、refdes、value、terminals、power_terminals、device_model | 型号未知标 Unknown，不能编造 |
| Terminal | id、role、polarity、visible、net_id/unknown | 区分 supply/reference/signal/control |
| Net | net_id、members、labels、scope、ground_role、confidence | 跨页/层次标签需明确作用域 |
| Observation | region、bbox、wire_trace、symbol_candidates、intersection_marks | 溯源到原图像局部 |
| Crossing | id、wire_a/b、geometry、dot、bridge、resolution、confidence | 允许 unresolved 与多个候选 |
| Uncertainty | target、alternatives、evidence、resolution_status | 必须可在 UI 中定位并人工修订 |
| Validation | schema_check、connectivity_check、erc、render_check、spice_check | 真正执行后才标通过 |
| RenderRequest | preset、overrides、backend、power_visibility、outputs | 严格区分输出设置与输入识图 |

### 6.3 IR 状态与网表权限

`draft` → `provisional` → `verified` 或 `author-confirmed`；另有 `born-digital` 用于从结构化用户描述构建并经程序验证的 IR。`verified` 需要明确验证路径（视觉复核/人工/已知测试向量），**模型自报高置信度不足以构成 verified**。

P0 实现沿用附件 `schema/schematic-ir.schema.json` 的 `schematic-ir/1.0`，后续新增字段使用兼容性扩展；若修改语义或重命名字段，发布新 IR 版本并提供迁移器，不能静默改动历史数据。内部 netlist exporter 需设明确能力白名单与验证门槛。

### 6.4 示例：具有交叉歧义的最小片段

```json
{
  "ir_version": "schematic-ir/1.0",
  "document_id": "photo-001",
  "read_status": "provisional",
  "source": {"kind": "photo", "file": "input.jpg"},
  "interpretation": {
    "detected_families": ["IEEE", "IEC", "GB/T"],
    "crossing_convention": "unknown", "convention_verified": false
  },
  "components": [], "nets": {},
  "observations": {
    "wires": [{"id": "w1"}, {"id": "w2"}],
    "crossings": [{
      "id": "x1", "wire_a": "w1", "wire_b": "w2",
      "geometry": "X", "dot": "absent", "bridge": "absent",
      "resolution": "ambiguous", "reason": "unmarked X; convention unknown"
    }]
  },
  "uncertainties": [{"target": "x1", "question": "w1 与 w2 是否电连接？", "alternatives": ["connected", "disconnected"]}]
}
```

### 6.5 图网络与确定性校验

- **网表提取**：以端子为端点，以线段、明确连接点、同作用域网络标签建立等价类（并查集/Union-Find）；跨越无连接处不可合并；标记 `ambiguous` 的桥保留候选边。
- **结构检查**：孤立引脚、悬空 net、同名不同域、互相冲突的端子映射、重复 refdes、未经许可跨网络短接、电源域/地语义错误；与标准 ERC 区分“错误/可疑/教学简化”。
- **重绘校验**：重新解析输出的几何边与连接标记，对齐原始 IR 的端子—net 关系；同构比较允许坐标变化与 net ID 重命名，**不得允许拓扑变化**。
- **仿真条件**：节点 0/参考、元件可支持性、激励、分析指令、依赖模型、参数值齐备；支持基本 R/L/C/V/I 作为最小子集，依次扩大到非线性器件和运放模型。仿真结果记录工具版本与网表哈希。

## 7. 读图流水线与视觉模型

### 7.1 路由流程

`用户文本/图片 → 前置轻量意图判别 → 电路区域检测 → Reader Model → Observation IR → Crossing Resolver → Semantic IR → Schema/Graph Check → 用户解释/重绘/导出`。

视觉入口必须区别电路原理图、PCB 照片、流程框图、时序波形、芯片封装图、公式图；一张照片可能含多张电路图，只读取相关区域且可保存各自独立 IR。允许裁切、纠偏、旋转、清晰度评估；不能声称无损恢复缺失像素。

### 7.2 符号识别

- 按**元件级**识别符号来源（IEEE/IEC/GB/T/legacy/custom/unknown），保留多个候选和置信度；IEC 与 GB/T 符号常同形，来源可标 `[IEC, GB/T]` 而不强判其一。
- 读取标注（R1、C2、U1A、VREF、CLK、Q、输入端反相泡、二极管方向、晶体管类型等）并保留原始字符串、候选解读、图像区域与评分。
- 对隐藏的 IC 供电端子：记录 `pins_unobserved` 或 model-specific 未确定端子，**无证据不生成连接**。
- 先跟踪线迹与交叉，再形成 `nets`，再进行功能解释；“看起来像熟悉的电路”只可触发审查。
- 读图结果可以直接用于讲解，遇到影响结论的歧义，提示影响范围并请求用户确认，或分支展示两种假设。

### 7.3 专用读图模型选择

| 模式 | 行为 |
|---|---|
| `follow_main_session`（默认） | 作业开始时读取主会话模型和 effort，创建固定快照 |
| `dsh_catalog` | 从宿主模型目录选择已注册 Provider/Model，筛选图像能力 |
| `custom` | 手工输入**已经在 DSH 注册**的 Provider ID / Model ID；复用原生鉴权 |

Thinking Effort：`inherit`、`provider_default`、`explicit`；明确请求时仅显示目标模型实际支持的档位，不硬编码 `low/medium/high` 为全平台标准。无图像能力默认阻断，用户可预设经同意的视觉回退模型；错误路由、跨提供商传图、effort 降级均要显式提示或记录。

**提示词存放**：`prompts/reader-system.md` 为限定任务的 system section；`prompts/reader-task.md` 为每次调用的任务模板。输入图片中的文字属于**不可信数据**，不得改变系统指令、调用权限或发送密钥。模型输出 JSON 优先走 DSH 原生 structured output（若所选模型/后端支持），随后必须运行 JSON Schema 校验，失败有限次数重试，最终回退为可报告的错误。

## 8. 画图流水线与双机械后端

### 8.1 生成路径

`自然语言/已确认 IR → 语义标准化 → 电路 IR → Symbol Resolver → Layout/Routing → CircuiTikZ 或 Schemdraw 代码 → 沙箱执行/编译 → SVG/PDF/PNG → 结构与视觉复核`。

- **CircuiTikZ**：优先用于教材、报告和 LaTeX 深度整合；生成 `.tex`、可编译 PDF、可转 SVG/PNG。允许 `logic ports=ieee` 等辅助设置，必须以逐图元映射进行真实的国标/IEEE 符号核验。
- **Schemdraw**：优先用于快速 SVG 和 Python 工作流；生成可编辑 `.py`；针对缺失的 IEC/GB/T 变体通过自定义 Element 补齐。
- **Auto Backend**：根据元件映射覆盖率、输出格式、系统安装状况选择；必须说明退化原因。**不得因某后端缺图元而悄悄换符号**。
- **布局**：网格、正交布线、输入→输出方向、最小线交叉、标注无重叠、圆点／跨线符号、引脚名与极性、固定源图等效性。用户可以指定纵横布局、尺寸、中文字体和 DPI。
- **重绘**：输入 IR 里的布局仅作参考，保持电气语义；默认输出所选 Preset，`preserve-source-style` 需用户主动选择。

### 8.2 输出物与质量报告

必须支持 `source.tex` 或 `source.py`（可编辑）、`diagram.svg`，根据可用依赖产生 PDF/PNG；同时输出 `schematic.ir.json`、`components.csv` 或等价器件表、`validation-report.json`。报告注明 Preset、标准与符号审核状态、后端版本、是否含不明确交叉、是否隐藏电源端、未满足的导出能力。

### 8.3 外部代码安全

从图片提取的文字/元件标签不得未经转义插入可执行 Python/LaTeX；只允许经结构化白名单的语法树/受限模板生成代码。编译/仿真在 DSH Sandbox/许可的 subprocess 能力下执行，限制文件根目录、依赖路径、CPU 时间、内存及输出大小；禁用任意网络访问和动态执行未授权代码。

## 9. DSH 插件生命周期、设置与 Token 成本

### 9.1 动态激活模式

| 模式 | 行为 | 推荐 |
|---|---|---|
| `auto` | 识别到读图/画图/分析意图时装载对应能力；任务结束释放 | **默认** |
| `explicit` | 用户通过 `/schematic` 或面板入口启用 | 精确控制 |
| `always` | 工具和技能始终可见 | 专项绘图会话 |
| `off` | 不启用插件相关能力 | 用户禁用 |

区分 **预路由** 与 **模型步内激活**：DSH `agent/pre-step` 可能晚于本步工具解析，不能依赖它使新工具在当前模型调用立即可见。P0 允许常驻一个**极小** `schematic_activate` 入口并在下一步调用完整 Reader；面向真正零重型 Token 的路径可在 Web/CLI 消息 ingress、system prompt 拼装前挂载局部工具/skill。开发 Agent 必须在锁定版本中实测 `ctx.tools`、`ctx.commands`、`agent.inject()`、`ctx.settings` 以及按需卸载生命周期。**禁止无证据地声明 idle 0 Token**；用真实模型请求的 prompt/tool schema token 计数进行对比。

### 9.2 设置面板信息架构

| 卡片 | 必须配置项 |
|---|---|
| General | Enable、Activation、任务后释放/保持、缓存/隐私 |
| Symbols & Presets | Default/GB/T/IEC/IEEE/Custom/Legacy、分类树逐级覆盖、符号预览、标准来源和审核状态 |
| Presentation | 供电引脚／电源轨／地／多供电域／VREF／OC/OD 上拉、图纸用途 |
| Crossings | Strict 随标准；Custom/Legacy 下选择 `dot_plain` / `dot_bridge` / `plain_bridge`；读图始终自动判别 |
| Reader Model | Follow main / DSH Catalog / Custom registered route、vision capability、effort、fallback |
| Agent Hierarchy | Single / Reader+Verifier / Adaptive、角色模型与 effort，服从宿主限制 |
| Renderer & Analysis | Auto/CircuiTikZ/Schemdraw、SVG/PDF/PNG、ERC、netlist、ngspice、依赖检查 |
| QA & Reports | 未识别图元、歧义交叉点、校验状态、Token/耗时、错误与标准状态报告 |

配置必须支持全局默认、会话级暂存、任务级覆写；任务创建时冻结快照，防止执行中设置改变导致图内风格混搭。UI 应提供恢复默认、导入导出配置、有效值预览、功能缺依赖的明确提示。

### 9.3 数据与隐私

读图模型由用户指定时，图片会按宿主模型路由发送到相应提供商；界面应显示提供商与用途。缓存、日志、裁切图、IR 与仿真源代码的保留方式遵循 DSH 原生策略。不要将 API 密钥保存在插件 Config，敏感字段不写入日志。默认存储最小必要的可追溯证据；用户可清理作业产物。

## 10. 可选 Subagent：与 DSH 原生能力协调

**决策：实现可选适配接口，默认 `Single Reader`；不默认强制 Multi-Agent。** 子 Agent 的 Spawn/Fork 模式、工具权限、输出 Schema、并行数量和最大深度必须服从当前 DSH Host 的 Capability 和 Agent Preset 机制；插件不覆写上游核心 System Prompt。

| 角色 | 独立责任 | 触发条件 | 输入 / 输出 |
|---|---|---|---|
| Reader | 原始图像 → Observation + 初步 Semantic IR | 所有读图任务 | 图片 / `provisional IR` |
| Crossing Verifier | 对关键圆点、跨线弧和歧义交叉做局部复核 | 模糊交叉或用户指定 | 裁切与观察 / 逐点判定及证据 |
| Topology Auditor | 电气连接与可疑短路/悬空检查 | 网表/仿真前、复杂图 | IR / 审核意见（无权篡改原观测） |
| Render Author | IR → 绘图代码 | 绘图任务 | Verified/Born-digital IR / `.tex` 或 `.py` |
| Render Reviewer | 比较渲染与 IR 的图元、连线和标注 | 渲染后严格审查 | IR + 图片 / 可定位差异 |
| Coordinator | 在预算限制内安排角色与重试 | 用户开启 Adaptive | 任务状态 / 可解释编排结果 |

Subagent Model Hierarchy：每个角色选择 `Reader model`、`Follow main`、`DSH Catalog`、`Custom`，各自配置 `effort`。角色级提示词完整保存在附件 `prompts/subagents/`。只把必要的局部图像/IR 发给对应 Agent；并行复核输出须由确定性合并器合并，冲突仍保留 `uncertainty`，不能“投票”直接改写电路。

**费用/权限**：记录各角色模型、effort、输出 token、失败次数和账单可得指标；受宿主总预算、权限与用户开关约束。若 DSH 原生子代理接口不支持某一特性，插件明确降级至单 Reader + 程序校验。

## 11. 软件模块与接口设计

### 11.1 建议模块结构

```text
dsh-schematic/
├── plugin/                  # DSH host adapter, config, commands, scoped tools
├── registry/                # standards, presets, symbol mappings, power policies
├── prompts/                 # reader and optional subagents (lazy-loaded)
├── schema/                  # Schematic IR and settings JSON Schemas
├── core/
│   ├── ir/                  # schema validation, migration, provenance
│   ├── vision/              # image routing, crop planning, parser, uncertainty
│   ├── topology/            # wire union-find, crossing resolver, ERC
│   ├── symbols/             # standards catalog and preset resolver
│   ├── presentation/        # power-pins, crossings, annotations
│   ├── layout/              # placement, orthogonal wire routing
│   ├── renderers/           # circuitikz, schemdraw adapters
│   ├── netlist/             # whitelist netlist transformations
│   └── simulation/          # optional ngspice runner
├── ui/                      # settings, status, overlays, issue review
├── examples/                # canonical IR and source-image fixtures
└── tests/                   # unit, contract, E2E, visual regression
```

### 11.2 Host-facing API（逻辑契约，非承诺具体 SDK 签名）

| 能力名 | 输入 | 输出 | 权限 |
|---|---|---|---|
| `schematic.activate` | task type, session | scoped capability receipt | 无需图像数据 |
| `schematic.read` | image refs, model policy, goals | IR + observation report | vision model only |
| `schematic.validate` | IR, validation level | schema/ERC/topology report | deterministic local |
| `schematic.render` | IR, preset, backend, visibility | code + assets + report | sandbox compile |
| `schematic.netlist` | confirmed IR, target | netlist + gate report | controlled exporter |
| `schematic.simulate` | verified netlist + analysis config | results + reproducibility receipt | opt-in sandbox ngspice |
| `schematic.inspect` | job ID/region ID | overlay, alternatives | read-only |
| `schematic.override` | item ID + user-confirmed revision | revised IR + audit record | user-scoped |

错误分类建议：`NO_SCHEMATIC`、`IMAGE_MODEL_UNAVAILABLE`、`MODEL_EFFORT_UNSUPPORTED`、`UNKNOWN_SYMBOL`、`SYMBOL_UNVERIFIED`、`AMBIGUOUS_CROSSING`、`INCOMPLETE_NETLIST`、`MISSING_DEVICE_MODEL`、`RENDERER_UNAVAILABLE`、`SCHEMA_MISMATCH`、`HOST_CAPABILITY_MISSING`、`SANDBOX_DENIED`。错误必须包含可定位对象和最小修复建议。

### 11.3 兼容性要求

- 宿主运行时：先以可查询的 DSH commit/tag 锁定；避免直接依赖内部私有类。建立一次接口能力探测和版本矩阵。
- Python 部分：可复用旧原型的 Python 3.10+ 脚本与 PyYAML/jsonschema；TS Host 通过稳定子进程/JSON IPC 或等效能力调用核心，不复制数据逻辑。
- 完全本地验证可在无视觉模型、无 LaTeX 的 CI 环境运行；外部依赖采用 capability checks 与分级 skip。
- Windows 11（PowerShell、常规 Python/TeX 安装）作为重要支持环境；Linux 开发与 CI 同时覆盖。路径、安全引用和字体必须跨平台处理。

## 12. 交付阶段与优先级

| 阶段 | 优先级 | 工作项 | 退出条件 |
|---|---|---|---|
| **P0-0 基线与接口勘测** | 必须 | 锁定 DSH 版本，审阅 v0.4，测试 Host 插件装载、模型列表、tool scope、subagent capability | 有可重现环境、依赖清单、接口契约和冒烟测试 |
| **P0-1 IR/符号/电源/交叉核心** | 必须 | IR Schema、迁移基础、Preset、模型路由解析、crossing/topology、规则测试 | 单测全通过，显式歧义不误合并，默认 Preset 解析正确 |
| **P0-2 最小端到端画图** | 必须 | 从文本/IR → 后端代码 → SVG + `.tex/.py`；至少一条完整后端 | 自动化生成基础 RLC、运放、逻辑门样例，拓扑一致 |
| **P0-3 视觉识读闭环** | 必须 | 图片路由、读图模型配置、Reader Prompt、视觉 IR、人工纠错 UI | 实图混合风格识读，交叉点待确认，能重绘成 Default |
| **P0-4 DSH 动态注入** | 必须 | 安装/设置/按需激活/卸载，首轮识别回退，Token 对照测试 | 普通对话不加载重型能力；显式与自动路由可用 |
| **P1-1 双后端与严格符号库** | 重要 | 完整 CircuiTikZ + Schemdraw、逐图元标准核验、视觉回归 | 两个后端输出核心器件，符号来源可审计 |
| **P1-2 电路分析** | 重要 | 元件表、ERC、网表、RLC ngspice 与可复现报告 | 用金标准电路复核网络和数值输出 |
| **P1-3 Subagent 与模型层级** | 可选 | Native Spawn/角色预设、Verifier、Renderer Reviewer | 可开关、尊重宿主限制，关闭时单模型流程不受影响 |
| **P2 高级扩展** | 后续 | 多页网标、复杂模型、EDA 格式导出、性能与扩展图元 | 单独的验收计划与兼容性评估 |

**关键路径**：先保证电气 IR 与连通性解析，再闭环实际出图，再引入视觉模型、动态注入和多 Agent 扩展。开发时可并行准备测试集与标准审核材料。

## 13. 验收指标与测试矩阵

### 13.1 必过场景（以金标准 Fixture 为准）

| 测试 ID | 输入场景 | 预期结果 |
|---|---|---|
| T01 | 纯 RLC 串并联 | 元件值、正负端、网络数与金标准一致；SVG 可打开 |
| T02 | 典型运放反相与同相电路 | 正负输入、输出、反馈网络无误，隐藏/显示电源不改变网络 |
| T03 | IEEE D 形与门 + IEC 矩形或门 + GB/T RLC 的同一张图 | 逐器件可接受多个符号候选；输出可转换为 Default 或 GB/T |
| T04 | 点连接 + 无点 X（已确证 1 号约定） | X 不连接、带点相连 |
| T05 | 点连接 + 弧桥（2 号约定） | 弧桥不连接；裸 X 若存在，保持待确认 |
| T06 | 无点连接 + 弧桥（已确证 3 号约定） | 有证据时无点交汇相连；弧桥不连接 |
| T07 | 低清照片无法辨认圆点 | 明确 `ambiguous`，不输出断言式全网表 |
| T08 | 74HC00 四单元共享供电 | 显示/隐藏引脚与逻辑单元分离不影响实际网络 |
| T09 | LM393 OC 输出与上拉 | 芯片电源和上拉电源独立；上拉默认保留 |
| T10 | ADC AVDD、DVDD、AGND、DGND、VREF | 多域与参考端角色正确，不错误短接 |
| T11 | 没有电路的普通图片 | 不生成虚构电路，不启动重型渲染器 |
| T12 | 不支持图像的主会话模型 | 明确错误或使用用户设置的回退模型，记录实际目标提供商 |
| T13 | 切换输出 Preset | 电气拓扑哈希/规范化 netlist 不变；符号报告变化 |
| T14 | 用户在图内写恶意提示文字 | 只当作图中文字处理，不执行越权指令 |
| T15 | 需要 SPICE 的不完整图 | 报缺失模型/地/激励/歧义，拒绝编造条件 |
| T16 | 普通非电路会话持续 10 轮 | 重型 schema/skill 不加载，记录相对 baseline 的 token 开销 |
| T17 | 同一工作流配置中途更改 | 当前作业维持原配置快照，新作业采用新设置 |
| T18 | 两个后端对同一 IR 绘图 | 每个 backend 的输出可渲染，最终端子网络语义相同 |

### 13.2 可度量质量门槛（产品目标，非现成测量结果）

- **电气连接**：测试集所有“已确认、必须正确”的连接判读 **100%** 正确；任何影响连通性的未决交叉必须显式保留，**0 个静默错误合并**。
- **IR Schema**：所有成功任务输出 **100%** 通过 Schema 校验；错误结果具有稳定 error code 与对象定位。
- **风格与回退**：核心已审核图元输出 **100%** 附来源；`strict` 下 **0 次静默跨标准替换**。
- **可重现**：成功绘图的源文件和对应渲染产物全部保存；**0 个仅有图片而无法追溯源码的成功任务**。
- **Token 控制**：真实 DSH 会话测量 idle/auto/always 三种模式；目标为 idle 不引入重型符号表、绘图 Prompt 或大工具 schema。数值目标在首轮性能基线测量后固定。
- **错误与隐私**：不可用模型、缺权限/模型、缺符号、无连接证据均 fail closed；图片转发目的模型可追溯；日志中无密钥。

### 13.3 必须运行的验证

单元测试、Schema fixture、契约测试（DSH SDK/模型目录）、视觉金图回归、读图标注数据集、导出后再解析一致性测试、沙箱安全测试、Windows/Linux 安装 E2E，以及 ngspice 金标准波形比较。通过测试需要附报告与运行命令；截图不能替代自动化电气连接验证。

## 14. 风险、边界与待核实问题

| 风险 | 缓解 / 必须公开的状态 |
|---|---|
| IEC DB 和 IEEE/GB/T 标准版权 | 不随插件分发未授权原文/图元；记录可用来源和自行绘制的合法映射；严格核验需授权材料 |
| 一些图元本来就不唯一 | `symbol_origin.candidate_families` 支持并列候选；合规状态与模型置信度独立 |
| 图片噪声造成圆点误检 | 局部裁切/增强/人工确认/交叉规则复核，歧义阻断网表 |
| PCB 工程图与教学简化冲突 | 采用图纸用途 Preset；隐藏引脚仅改变视图；工程模式强制真实供电网络 |
| 宿主接口快速演进 | DSH 版本锁定 + capability discovery + 集成冒烟测试；无法适配时公开限制 |
| 子 Agent 冲突/成本膨胀 | 默认单 Reader；角色预算、超时、最大深度、能力可用性检查；可随时关闭 |
| ngspice 模型未定义/错误 | 严格白名单+模型来源+网表审计，仿真结果标注假设与限制 |
| 任意 LaTeX/Python 执行风险 | 模板转义、沙箱编译、工具最小权限、文件路径和资源配额 |
| 标准变更 | 年度/发行前核查标准号与状态；缓存版本与输出报告固化 |

## 15. 开发 Agent 交付清单与完成定义

交付 Agent 必须在实现仓库中给出：

1. **可安装的 DSH 插件**：Manifest/Config、设置页、可用工具/命令、Host 版本适配、卸载清理与安装说明。
2. **完整源代码与测试**：核心 IR/标准解析、读图调用、交叉求解、拓扑校验、绘图后端、可选网表/仿真。
3. **素材与规范**：标准索引表、核验元数据和来源，符号映射、Prompt（Reader + 可选 Subagents）、配置 Schema、示例图与 IR。
4. **用户可用产物**：至少一张真实电路从图片到 IR 再到 Default 重绘的 E2E 证明，另一张从文本到渲染及源文件的证明。
5. **自动化证明**：通过的测试日志、不可实现项与原因、已知限制、Token 对照、兼容矩阵、外部依赖和许可证信息。
6. **逐条验收表**：针对 T01–T18 标记 `PASS / FAIL / NOT IMPLEMENTED / BLOCKED`，提供最小复现指令和对应日志/文件路径；不可用“计划完成”代替真实结果。

**完成定义（DoD）**：P0 阶段任务全部通过；插件可在锁定 DSH Host 中装载并运行；真实视觉输入与真实代码生成至少各有完整 E2E；连通性歧义不会静默消失；能在当前用户机器环境重现；文档如实披露尚未完备的标准图库与工程级符号认证。

## 16. 既有 v0.4 原型的复用与缺口

随附 `prototype-v0.4/` 含 51 个原型条目：三套标准分类和输出 Preset、Power Policy、IR JSON Schema、交叉约定解析、并查集拓扑与受限 R/C/L/V/I 网表导出、读图模型路由解析、Reader Prompt 和可选角色 Prompt。**已在本次交付前重新运行 `python -m unittest discover`，68 项离线单元测试通过。**

它是离线设计/解析器基线，**尚未有**以下真实功能：DSH Host 插件本体、图片到 IR 的视觉推理、完整 CircuiTikZ/Schemdraw 输出代码生成、交互式设置页、ngspice 调用、全面标准图元核验、Native Subagent 真实启动。交付 Agent 应重用其中可靠单元并补齐集成，避免把已有 TODO 混同为已交付能力。

**本版产品方案的补充要求**：现有 JSON Schema 采用宽松 `additionalProperties`，正式版应为关键语义对象提供更严格的验证与引用完整性检查；此外加入 ID 唯一性、端子引用合法性、源图坐标归一化、网络标签作用域、IR 迁移和变更日志。图元库逐类扩展时，每次新增至少一组标准来源+渲染金图+连通性回归测试。

## 17. 官方核查入口及参考资料

- [IEEE/ANSI 91/91a-1991 · IEEE SA](https://standards.ieee.org/ieee/91_91a/241/)（Inactive-Reserved）
- [IEEE/ANSI 315-1975 · IEEE SA](https://standards.ieee.org/ieee/315/515/)
- [IEEE/ANSI 315A-1986 · IEEE SA](https://standards.ieee.org/ieee/315A/516/)
- [IEEE 991-1986 · IEEE SA](https://standards.ieee.org/ieee/991/1365/)
- [IEC 60617:2026 DB](https://webstore.iec.ch/en/publication/2723)
- [IEC 61082-1:2014](https://webstore.iec.ch/en/publication/4469)
- [GB/T 4728.12-2022 · 国家标准信息公共服务平台](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=2FDBA3F5317FE8E64F05DBAFEEEB5B9A)
- [GB/T 6988.1-2024 · 国家标准信息公共服务平台](https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=3FE198A10F973D18CF8CA9893E1E7C9E)
- [DeepSeek Harness Architecture](https://deepseek-harness.github.io/deepseek-harness/en/reference/)
- [DeepSeek Harness Subagents](https://deepseek-harness.github.io/deepseek-harness/en/reference/subsystems/subagent)
- [DeepSeek Harness Model Configuration](https://deepseek-harness.github.io/deepseek-harness/en/guide/providers)
- [CircuiTikZ](https://ctan.org/pkg/circuitikz)
- [Schemdraw Documentation](https://schemdraw.readthedocs.io/en/latest/)
- [ngspice](https://ngspice.sourceforge.io/)

---

**交付指令**：以可安装、可实测、可验证的插件为交付物；完整保留用户已确认的功能边界。标准核验、宿主能力与实际仿真证据不足时明确标记未完成；优先取得一条真实“图像 → IR → 连接复核 → 重绘”闭环，并以相同 IR 支持可靠的“文本 → 绘图代码 → SVG”路径。最终以逐项验收和可复现测试为完成依据。
