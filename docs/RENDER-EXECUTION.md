# 绘图后端执行边界

[PRD §8.3](../spec/delivery-v1.0/DSH-Schematic-PRD.md#83-外部代码安全)要求实际编译受沙箱、文件根、依赖路径、网络与资源限制。插件不再直接启动 Python 或 LaTeX。临时目录和 `shell:false` 不构成沙箱。

- 普通 `render` 仍生成预览 SVG 和所选后端的源码；报告明确标注 `source_execution: not-executed`。Schemdraw 源码按 [Schemdraw 0.23 Drawing API](https://schemdraw.readthedocs.io/en/stable/classes/drawing.html#schemdraw.Drawing) 固定使用 SVG 画布、关闭窗口，并指定相对输出 `diagram.svg`。这些是获授权执行时使用的参数，源码生成阶段不会产生该后端文件。
- `render` 与 `render_execute` 使用相同的后端、预设和电源显示设置。执行须选定 `circuitikz` 或 `schemdraw`；`auto` 不会静默改用机械后端。
  Host runner 的接入方式与验收前置见 [接入设计](HOST-RUNNER-DESIGN.md)（提案，未实现）。

- `render_execute` 只通过命令或面板请求，不向模型工具公开。默认安装不提供执行能力，返回 `SANDBOX_DENIED`；可在工作台“Host 设置”开启**默认关闭**的 `allowBackendExecution`，由插件在 bubblewrap 中运行固定命令（LaTeX+dvisvgm／Schemdraw／ngspice），禁网、限时、限制产物。该开关是操作者级授权，**不是**逐次授权或 Host 受信 runner；请求仍不能传入 runner、命令、工作目录或环境覆盖。
- [执行器](../src/render/executor.js)只接收内部调用方单独提供的 runner 与取消信号，校验后端、UTF-8 源码（最多 1,000,000 字节）以及返回的格式、版本和非空产物（最多 8 MiB）。源码与产物各有独立 SHA-256，产物以 Base64 返回。通过这些校验不等于产物结构或电气拓扑已经过回读验证。
- runner 必须由宿主单独授权，并负责强制执行超时、CPU/内存、文件与网络限制和清理。执行器只转交超时和取消信号、自身不提供隔离。只读版本探测也需要单独注入，不可当作真实后端已可执行的证明。

## 工作台下载

普通渲染可分别下载内置 SVG 预览和所选后端的源码。获授权的后端执行成功后，可分别下载后端产物与该次执行的源码。回执字段齐全且格式合法时，工作台还提供「下载执行回执」，将字节核验所需字段写入 `execution-data.json`。回执保留源码与产物 Base64，不包含 `report`、`job`、`request_agent` 等附加字段；请与原始文件一并保存。工作台仅检查字段、编码、字节数和摘要格式，不计算或比对摘要。下载须手动点击，不触发执行，不自动上传，后端产物不在面板内打开。

## 离线核对执行回执

从工作台下载同一次执行的回执、源码和产物；命令调用方也可另存 `render_execute` 成功结果的 `data` 对象，不带外层命令协议。在仓库根目录执行（以 CircuiTikZ 输出 SVG 为例）：

```powershell
vp exec node scripts/verify-render-receipt.mjs execution-data.json schematic.tex schematic-rendered.svg
```

[校验器](../scripts/verify-render-receipt.mjs)仅接受标为 `executed` 的执行回执数据；检查后端、格式、版本字段和长度约束，解码规范 Base64，并比较两份落盘文件的原始字节和 SHA-256。不去除源码 BOM，不规范化换行。回执须为不带 BOM 的 UTF-8 JSON，最多 18 MiB；含重复键（包括转义后同名或嵌套重复）时直接拒绝，不采用最后一项。源码和产物沿用 1,000,000 字节和 8 MiB 上限。退出码 `0` 表示匹配，`2` 表示不匹配（两者均输出 JSON），`1` 表示用法、文件或回执无效。

`scope: supplied-receipt-bytes-only` 只证明给定字节与给定回执一致。自行构造的回执也可以匹配，不能凭 `matches: true` 证明授权、实际工具版本、产物格式或来源。脚本不提取连通性，不执行源码，不打开产物查看器，也不修改文件。应在受信证据目录中保存原始回执，不发布其中的会话数据。

## 产物回读比较

[端子分组比较器](../src/core/connectivity-readback.js) 接收已校验的 IR 和独立提取的 `[{terminals: [[componentId, terminalId], ...], referenceGround: boolean}]`。每个端子只出现一次，比较忽略分组和端子顺序，也不依赖网络名称。输出列出缺失或多出的端子及分组；未决 IR 和无效分组不能通过。这里比较的是带稳定元件与端子编号的连接分组，不比较图形、元件值或没有端子的普通网络，也不认证回读来源。

T01/T18 实测时须从实际生成的矢量产物独立提取端子分组及参考地，并保存与这次执行对应的源码和产物。不能把输入 IR、源码中的标签或同一份拓扑指纹直接作为回读数据。

[离线回执校验器](../src/render/readback-evidence.js) 接受 `verifyReadbackEvidence({ ir, backend, source, artifact, evidence })`。`source` 是原始 UTF-8 源码字符串，`artifact` 是原始产物字节；`evidence` 包含且只包含 `schema_version: 'schematic-readback/1.0'`、`backend`、`source_sha256`、`artifact_sha256` 和 `groups`。校验器先核对后端和两个小写 SHA-256 摘要，再比较端子分组；摘要不符与分组不符分别报告。它不打开文件、不执行后端，不验证摘要或分组的来源。第 84 轮已对固定 RLC 的两份实际 SVG 独立提取分组（见[证据](evidence/rlc-backends/README.md)）；其他图仍缺。

### 固定 RLC 离线命令

在仓库根目录执行（将路径替换成同一次实际执行留下的文件）：

```powershell
vp exec node scripts/verify-rlc-readback.mjs circuitikz diagram.tex diagram.svg readback.json
vp exec node scripts/verify-rlc-readback.mjs schemdraw diagram.py diagram.svg readback.json
```

建议将两次执行分别归档。`readback.json` 是上述 `schematic-readback/1.0` 回执，`groups` 必须来自各自的产物。CLI 以仓库的 RLC 夹具为比较目标，只读源码、产物及回执；回执最大 64 KiB，源码和回执须为有效 UTF-8，回执使用不带 BOM 的 JSON。退出码 `0` 表示供给的分组匹配，`2` 表示分组不匹配（均输出 JSON）；`1` 表示用法、文件或回执无效（错误输出）。`scope: supplied-groups-only` 不证明产物格式、授权或回读来源。

### 联合核对执行回执与回读记录

独立回读完成后，可对同一后端执行联合核对（以工作台下载的 CircuiTikZ 文件为例）：

```powershell
vp exec node scripts/verify-rlc-run.mjs circuitikz execution-data.json schematic.tex schematic-rendered.svg readback.json
```

该命令先核对执行回执和文件的字节，要求后端与参数一致、回执声明为 `svg`，再比对供给的端子分组及参考地。源码与产物各只读取一次，两项检查使用同一份已读入内存的字节；执行回执含重复键时在读取源码、产物或回读记录之前拒绝；执行字节、后端或格式声明不匹配时也不读取回读记录。这不锁定文件，也不是跨文件的原子快照；核对时仍须使用不会同时被修改的证据目录。`0` 表示匹配，`2` 表示不匹配并在 JSON 中给出原因，`1` 表示用法、文件或回执无效。`scope: supplied-receipt-and-groups-only` 不证明文件真是 SVG、回执获授权或分组来自产物，也不替代图面检查与独立取证。

### 把图面网标转录为回读记录

独立复核者先从实际图面记录器件和端子、各端子的逐字网标，以及由图面明确指出的参考地标签。保存转录时对应的原始 SVG 摘要；不要从预期 IR 或生成源码抄录。对只凭可见网标判断连接的图，可将转录整理为无 BOM 的 UTF-8 JSON（最多 64 KiB）。转录文件不得包含重复键；重复的参考网字段或同一端子块中转义后同名的网标字段在构建分组前即拒绝：

- 顶层仅有 `schema_version: "schematic-label-observations/1.0"`、`artifact_sha256`、`terminals` 与 `reference_ground_label`。
- `terminals` 为 1–256 项，每项仅包含 `component_id`、`terminal_id`、`net_label`。重复端子拒绝；网标按精确字符串分组，不修剪空白、折叠大小写或合并近似字形。字符串须非空、没有首尾空白，不超过 128 个 UTF-16 代码单元；拒绝控制字符和未配对代理项。
- `reference_ground_label` 须来自明确可见的参考地证据，且至少有一项端子转录使用这个标签。不能从 `GND` 等名称猜测；遇到不明端子网标或参考地，保留原始不确定记录，先不要生成可用于验收的回读文件。

在仓库根目录运行（以下路径仅示例，`readback.json` 应为新文件）：

```powershell
vp exec node scripts/prepare-rlc-label-readback.mjs circuitikz schematic.tex schematic-rendered.svg observations.json > readback.json
```

使用支持 UTF-8 字节重定向的 PowerShell 7.4+ 或等效终端。退出 `0` 才表示生成了回读 JSON；`2` 表示原 SVG 的摘要与转录记录不符，`1` 表示输入无效。失败时命令不会输出回读 JSON，但 shell 重定向仍可能创建空文件。脚本不读固定夹具、不解析 SVG，也不校验图面或转录来源；当前源码摘要只绑定传入的源码，仍须用执行回执把它与原产物对应起来。用[联合核对命令](#联合核对执行回执与回读记录)检查最终分组及两份回执，保留原转录及「按图面网标」的说明。

## 导出前的人工复核证明

导出与仿真入口要求 IR 携带与内容一致的修订状态，并且其中的复核记录必须是本进程 `confirm_crossing` 实际写入的：`validate` 现发的状态或客户端自造状态仍返回 `IR_CONFIRMATION_UNVERIFIED`。复核凭据按记录类型、`document_id` 与拓扑指纹绑定，只登记本次确认写出的记录；`document_id` 由文档自报，Host 不提供独立的文档身份认证；凭据只在当前 Host 进程内有效，搬到另一文档、改变电气拓扑或被改判取代的旧记录都不再放行（指纹不含走线坐标，纯画布平移不撤销确认）；进程重启或插件重载后需重新确认（仅刷新页面不失效）。重开旧文档时，带复核记录的已确认交点会重新出现在复核面板并标为需重新确认；无复核记录或重复 ID 的交点仍不列出。

## 交点报告的披露字段

渲染报告的 `crossings` 除 `id` 与 `resolution` 外，还按实际观察披露 `geometry`、`dot`、`bridge`、`evidence_strength`，人工确认过的交点另标 `user_confirmed: true`。这样消费方不必解析 SVG 图例就能知道某个交点的几何未被绘制（例如 `collinear`/`other` 的 `GEOMETRY NOT DEPICTED`），以及该判定依据是直接标记还是人工复核。字段只做披露，不改变 IR、拓扑指纹、连通判定或失败关闭条件。

## 预设优先级与严格档位

`options.preset` 是单次调用的操作者选择，始终优先。未显式给出时，操作者配置的严格档位（如 `gbt-strict`、`iec-standard`）不会被 IR 内的 `render_request.preset` 降级：只有 IR 请求同为严格档位时才按 IR 的选择走；非严格配置仍可沿用 IR 请求。显式文本入口 `draw_text` 也不再固定用 `default`，同样遵守该优先级，因此在严格配置下返回 `SYMBOL_UNVERIFIED` 而不是产出未核验预览。回归覆盖「IR 请求降级被拒」「显式单次选择仍可预览」「无 IR 请求时沿用配置」三种情形；这属于操作者授权层，不改动 IR、拓扑指纹或任何已记录的标准结论。

## 真实 RLC 证据采集

第 84 轮固定 RLC 证据是隔离目录中的直接执行，不是本节要求的 Host 受信 runner/逐次授权路径；Host runner 仍待接入。以下步骤继续作为扩展其他图与宿主路径的要求。

1. 每个后端单独留存一次执行的输入提交、固定 IR 摘要、后端与预设、受信 runner 和逐次授权的回执、实际工具版本、原始源码、原始 SVG 及两份 SHA-256。核对回执与落盘字节一致；不执行从归档或证据目录中取得的任意源码。记录失败和限制，不以另一后端或内置 SVG 顶替。
2. 由未参与本次出图的复核者先检查实际 SVG，记录打开方式，按图中的器件标识、引线、可见端子和网络标记采集端子分组及参考地。仅同名网络标签的连通性证据应明确标为「按图面网标」，不能写成几何导线回读。不要先看预期分组、读取源码网络标签或从 IR 填补图中缺失端子。单独记录器件值与电源极性的可见证据；回执比较器不检查这两项。
3. 第 60 轮起，两份机械源码在 IR 有唯一 `spice_ground: true`、该网络接至可见端子且相应行显示参考地时，加入 `Reference ground (SPICE node 0):` 图例。网标和端子不变；多个显式参考地不标为节点 0，并返回警告。第 84 轮已在两份实际 SVG 中核对参考地图例与极性（固定 RLC），其他图仍待验证。若实际 SVG 无可辨别的参考地符号或图例，不能仅凭 `GND` 字符串、输入 IR 的 `spice_ground` 或孤立圆点断定 `referenceGround: true`，也不能把未知填成 `false`。保留未确认记录，不生成通过的回执；先补足图面参考语义，再取得新一轮执行授权。
4. 锁定每份原始观察与字节摘要后，填写该后端的 `readback.json`。若证据仅来自可见网标，可用[转录转换](#把图面网标转录为回读记录)生成，再运行联合核对命令。分别记录退出码、输出及人工核对项。两个后端都可打开、各自证据独立且均与固定夹具匹配后，再判定 T18；任何一项缺失都不升级验收。`matches: true` 单独不能证明证据如何取得。

## 复现与剩余验收

`vp exec node --test tests/render/executor.test.js tests/host/host.test.js` 覆盖无 runner 拒绝、请求白名单、模拟产物的摘要与大小边界，以及源码生成不受影响。测试不启动真实后端。第 84 轮已在隔离环境直接执行两后端并完成独立回读（[证据](evidence/rlc-backends/README.md)）；Host `render_execute` 受信 runner 仍未接通，双后端实测覆盖固定 RLC 与固定反相/同相运放夹具。

### 无源图元的样式覆盖

非严格 SVG、CircuiTikZ 与 Schemdraw 入口都按标准家族选择现有普通无源画法。电阻的显式 `rectangular`（GB/T、IEC）或 `zigzag`（IEEE）只有与已有实现相符才接受；其他样式和跨用两种实现均返回 `RENDER_UNSUPPORTED`。电容和电感当前仅支持 `default`，不把请求的极性或磁芯变体降级为普通图元。此检查不增加任何新形状或标准许可；两个机械入口仅核对源码选择和内置预览，不证明后端执行。

### 理想直流电压源的样式覆盖

`energy.dc_voltage_source` 根据家族选择已经实现的理想源候选，只接受 `style: default`。在 SVG、CircuiTikZ 或 Schemdraw 请求 `cell`、`battery` 等其他样式时返回 `RENDER_UNSUPPORTED`，不会继续生成理想源再把报告标成长短线样式。`energy` 类目选择的标准与 [S00206 实际参考](SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)仍分开披露。这不是长短线变体实现，不改 IR、SPICE 或严格门禁。

### 无标准映射的通用候选

直接调用渲染器时，通用电流源、运放、SPST、单端子占位和固定器件封装预览不接受针对其精确类型的 `component_overrides`，返回 `RENDER_UNSUPPORTED`，不忽略明确的变体请求。分类覆盖仍可作用于同图支持该分类选项的其他元件；例如 `energy` 选 IEC 可改变电压源候选，但不为电流源指定 IEC 来源。Host 的 AND/OR 覆盖白名单及逐位号规则不变。

### 二输入 AND/OR 源码候选

[固定混合门夹具](../tests/fixtures/mixed-gates.ir.json)现支持两种候选源码。只接受已确认或原生数字 IR、显式 `A/B/Y`，无未决项、封装/供电或器件模型；不从图片候选推断门型或端子。默认非严格预设保持源 IR 的拓扑，源文件本身不执行。

| 后端                                                                                                | 门形选择                                                                | 端子锚点与拒绝                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CircuiTikZ（本机 1.6.6 源码核查）                                                                   | `ieeestd and/or port` 特征形；`european and/or port` 矩形，标识由库绘制 | 显式双输入，`in 1` 上、`in 2` 下、`out` 右；生成内部节点 ID，转义外部网标                                                                                                                                                                                                                       |
| [Schemdraw 0.23](https://raw.githubusercontent.com/cdelker/schemdraw/0.23/schemdraw/logic/logic.py) | `logic.And/Or(inputs=2)` 特征形；矩形显式拒绝，不用其他门形替换         | `in1`/`in2`/`out` 映射 `A/B/Y`；含逻辑门的文件固定 SVG 文本模式，按 [0.23 文本后端](https://raw.githubusercontent.com/cdelker/schemdraw/0.23/schemdraw/backends/svgtext.py) 的解析方式编码 `&`；拒绝 `$` 和会被 `splitlines()` 拆行的标签（含 NEL、Unicode 行／段分隔符），不将同一网标拆成多行 |

复验 `vp exec node --test tests/render/mixed-gates.test.js`。源级测试检查不同门形、六个端子组、引脚锚点、标签转义和拒绝分支；严格预设仍返回 `SYMBOL_UNVERIFIED`，真实 provisional 存档仍拒绝机械源。这不是编译、实际 SVG 回读、标准核验或 Host runner 证据。[固定源码清单与回读规程](evidence/mixed-gates-source/README.md)冻结三份候选的字节摘要；只读核对器可检测摘要不符、误用当前内置 SVG 和错误端子组。用户本轮逐次授权后，三份候选已在隔离目录实际执行（CircuiTikZ 两份 + Schemdraw 0.23），并[从实际 SVG 几何回读](evidence/mixed-gates-source/README.md#本轮获授权执行结果)端子分组、门形与体内标记，三份均与固定 IR 一致。

工作台高级选项的逻辑门候选为本次出图参数。「分类」仅影响本实现支持的 AND/OR；AND/OR 类型覆盖优先，不是按位号或变体。选择「继承」撤销，报告逐器件显示实际 `symbol_origin` 和 `logic_shape`。同一 Host `render`/`render_execute` 接受 `options.category_overrides.logic_basic` 和 `options.component_overrides['logic_basic.and'|'logic_basic.or']`；值须是固定的 `{system, standard, style}` 候选三元组，例如 `{"system":"IEC","standard":"IEC 60617:2026 DB","style":"rectangular"}`。无对应器件、未知范围或组合直接拒绝；不改变 IR、Reader 或宿主设置。后端执行仍校验源码哈希并单独授权。

命令/API 另支持 `options.symbol_instance_overrides`，例如 `{ "U1": { "system": "IEC", "standard": "IEC 60617:2026 DB", "style": "rectangular" } }`。键是当前 IR 的精确位号（区分大小写），仅接受支持的二输入 AND/OR（含 Reader 的短类型别名）。位号覆盖优先于类型和分类，省略该键即恢复继承；报告对命中的器件增加 `symbol_override_scope: instance` 并返回最终门形与来源。未知位号、非 AND/OR、缺字段或额外审核字段报 `RENDER_INSTANCE_OVERRIDE_INVALID`；不会改输入 IR、读图证据、网络、其他器件或全局设定。Schemdraw 仍明确拒绝矩形门，严格预设仍拒绝未经核验的实现。测试确认覆盖会改变待授权的源码摘要，但不改变拓扑指纹；拒绝授权时未派发。工作台「高级」中可选当前 IR 的 AND/OR 位号，再选候选符号；选择「继承」只移除此位号的覆盖。编辑或替换 IR（包括成功校验回填）及切换会话会清空位号设置，避免在另一张图上按同名位号误用。面板事件回放经同一 Host 验证独立选择、清除与候选报告；未在实际安装页面复验，也未验证符号变体或外部后端执行。

### DSH rc.5 执行接入的未验证边界

源码审计发现：宿主 `subprocess` 管理进程而非完整隔离；`sandbox.confine` 的文件约束不能代替禁网、读隔离、硬资源上限。`approval.request` 需要已打开的 Agent turn；空闲工作台的 `commands.execute` 本身不创建 turn，因此默认不能把执行授权接在该路径上。问答 UI 可作为后续测试候选，但它本身不是审批策略或审计，不能用于绕过 `never`。先在获准的专用 Host 用无执行副作用的 fake runner 验证拒绝、授权摘要绑定、取消和防重放，再考虑实体 runner。

Docker CLI 能连接 daemon 不代表已满足宿主隔离；终止 CLI 也不代表容器已经退出。部署 runner 必须独立验证容器身份、实际资源与输出配额、文件边界、禁网及取消/超时清理；不能从 Agent 直接暴露 daemon 控制权。恢复时 Windows Docker CLI 无法连接 Desktop Linux engine，WSL socket 也不存在。默认继续拒绝两类外部执行。
