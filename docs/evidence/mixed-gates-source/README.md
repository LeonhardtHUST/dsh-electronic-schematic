# 固定混合门：源码冻结与回读准备

[固定 IR](../../../tests/fixtures/mixed-gates.ir.json)仅描述抽象的二输入 AND、OR 和一个电阻；它不是实际照片或器件接线建议。[源码清单](manifest.json)冻结两份 Default 特征形源码（CircuiTikZ、Schemdraw）和一份 CircuiTikZ 自定义矩形源码的字节数和 SHA-256。三者拓扑指纹相同。Schemdraw 矩形不支持，不在计划中。矩形只作库实现候选，不是严格 IEC 或 GB/T 图元。

## 不执行的复现

在 WSL/Linux 用 [离线命令](../../../scripts/mixed-gates-evidence.mjs)验证输入和输出摘要；以下仅将固定生成的源码写进专用空目录。输入换行按 LF 固定。如果日后渲染修改导致摘要不匹配，应重新核对并冻结，不沿用旧执行授权。

```sh
OUT=$(mktemp -d)
vp exec node scripts/mixed-gates-evidence.mjs manifest
vp exec node scripts/mixed-gates-evidence.mjs source circuitikz-default > "$OUT/default.tex"
vp exec node scripts/mixed-gates-evidence.mjs source schemdraw-default > "$OUT/default.py"
vp exec node scripts/mixed-gates-evidence.mjs source circuitikz-rectangular > "$OUT/rectangular.tex"
```

## 取得授权后才采集机械产物

先核对实际字节与清单。独立确认后端版本、只读输入、可写产物目录、禁网、超时、资源限制，以及执行的具体候选摘要。授权不扩展到用户源码、IR 变体或 ngspice。产物必须来自获准执行而非内置预览。另保存执行方法、版本、状态和产物 SHA-256；有宿主执行回执时可用[通用回执核对](../../RENDER-EXECUTION.md#离线核对执行回执)分别核对。

从每份**实际机械 SVG**独立读出端子标签、锚点和导线／同名网；不要把下列预期写成观测。记录 AND、OR 的外形和功能标记是否可见；矩形候选另核对门内标记。预期分组：`INPUT_A={U1.A}`、`INPUT_B={U1.B}`、`INPUT_C={U2.B}`、`GATE_OUT={U1.Y,U2.A}`、`OUT={U2.Y,R1.1}`、`REF={R1.2}` 且只有末组标为参考地。分组匹配不证明尺寸、标准权利、SPICE 节点 0 或实际门逻辑。

把观察写成 `schematic-readback/1.0` JSON：顶层仅 `schema_version`、`backend`、`source_sha256`、`artifact_sha256`、`groups`；每组包含 `terminals`（`[[位号,端子],…]`）和布尔 `referenceGround`。将候选 ID、原始源码、原始 SVG 和观察文件分别传入：

```sh
vp exec node scripts/mixed-gates-evidence.mjs check circuitikz-default "$SOURCE" "$SVG" "$OBSERVATIONS"
```

退出 `0` 表示提交的分组、参考地和摘要一致，`2` 表示分组或参考地不一致，`1` 表示输入或摘要错误。当前内置 SVG 的精确副本会被拒绝；这不是通用预览检测，命令不解析 SVG，不能认证外部产物来源或观察者。

## 本轮获授权执行结果

用户授权后实际执行了三份冻结源码，几何回读与固定 IR 的分组全部一致：

| 候选                     | 工具                                 | 源码        | 实际 SVG                                                      | 门形读数                         | 分组核对                                                   |
| ------------------------ | ------------------------------------ | ----------- | ------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------- |
| `circuitikz-default`     | TeX Live 2023 pdfTeX / dvisvgm 3.2.1 | `93cd8026…` | [diagram.svg](circuitikz-default/diagram.svg) `354bbd77…`     | 两个弯曲体（特征形），体内无标记 | [check](circuitikz-default/check.json) `matches: true`     |
| `circuitikz-rectangular` | 同上                                 | `3283be7b…` | [diagram.svg](circuitikz-rectangular/diagram.svg) `1a0843bf…` | 两个矩形体，体内 `&` / `≥1`      | [check](circuitikz-rectangular/check.json) `matches: true` |
| `schemdraw-default`      | Schemdraw 0.23 / Python 3.12.3       | `639b4ac2…` | [diagram.svg](schemdraw-default/diagram.svg) `4c76e692…`      | 两个填充弯曲体，体内无标记       | [check](schemdraw-default/check.json) `matches: true`      |

- 执行：每个候选在独立临时目录，源码由 `mixed-gates-evidence.mjs source` 生成并先校验摘要；CircuiTikZ 用 `latex -interaction=nonstopmode -halt-on-error` 生成 DVI，再 `dvisvgm --bbox=min` 转 SVG；Schemdraw 用临时 venv 内 `schemdraw==0.23` 运行 `diagram.py`。无网络（仅安装该依赖时使用），无用户 profile 或现有环境改动。
- 回读：[readback-gate-svg.mjs](../../../scripts/readback-gate-svg.mjs) 从**实际 SVG** 量取闭合/填充体的矩形、体内标记、端子圆点与标签行；门的 `A`/`B`/`Y` 来自标签并核对左右侧，电阻按左右位置记为 `1`/`2`（图面本身不编号）。相邻位置只允许一个有效标题或网标；多个候选或同一标签需供两处使用时拒绝发回执，不按先后或最近距离任选一个。端子点同时落入两个体框的固定邻接范围也拒绝；合成对照只挪近第二个门即可复现旧回读把点分给最近体框。历史三个样本在既有范围内均可唯一关联。这里只用冻结布局的邻接关系，不沿线追踪实际导通。随后 [check](../../../scripts/mixed-gates-evidence.mjs) 校验源码与产物摘要并比对固定 IR 的分组。
- 结果：六组 `INPUT_A={U1.A}`、`INPUT_B={U1.B}`、`INPUT_C={U2.B}`、`GATE_OUT={U1.Y,U2.A}`、`OUT={U2.Y,R1.1}`、`REF={R1.2}`（仅 `REF` 标参考地）在三份产物上全部匹配；`shapes.json` 保留几何诊断（体框、弯曲标志、体内标记）。
- [回归](../../../scripts/readback-gate-svg.test.mjs)复算三份历史端子分组、轮廓和门内标记，不执行候选源码。回读要求唯一有效的 SPICE 节点 0 图例，且图例必须指向有观察端子的网；重复图例、冲突图例及无可见端子的参考均拒绝生成观察回执。只出现在未实例化的 `<defs>`（含带属性与嵌套定义）或 `<symbol>` 中的图例、网标、门内标记不计入；合成回归验证把唯一可见标记移入定义后不再生成回执，附加的未使用定义也不干扰可见标签。回读不展开 `<use>` 引用。共享预处理还排除注释与 CDATA 中的伪标签；把唯一节点 0 图例、端子网标或功能标记移入 CDATA，均不再发回执。另拒绝在定义外指定 `display`、`visibility`、透明度和裁切／遮罩／滤镜（属性或行内声明）；文字和父组均不使用行内样式。第 184 轮开始仅从单一 SVG 的绘图层取证；嵌套 SVG、`desc`、`clipPath` 与子层的命名空间重绑均拒绝。在清除定义和 CDATA 前只放行固定导出用的有限字体字号规则，不求值 CSS；定义中的附加样式表也可能影响绘图，因此不因未实例化而忽略。第 144 轮验证调用超时，未执行；第 162 轮在新增 CDATA 回归后另行验证，三份历史归档复算与显式隐藏反例均通过。CircuiTikZ 的下划线由窄矩形独立绘制；第 163 轮验证它与前段同基线，末端紧接后段锚点。把 `INPUT_A` 的 `A` 移远后，即使字符串仍能拼成原网名，也不再生成回执。比较的是归档坐标，不测字形宽度或字体。这里验证冻结图例披露，不验证仿真实际运行。
- GB/T 4728.12—2022 PDF 54（印刷 50）可见 S01566、S01567 的矩形图样，内标 `≥1` 与 `&`；S01567 的属性续至 PDF 55。PDF 205（印刷 201）A00348 允许以公认特征形替代列举的简单元件，但不推荐，也不准用来组合复杂符号。两种特征形后端产物不能当作这一分册的矩形样本。固定候选回读核对 `AND` 对应 `&`、`OR` 对应 `≥1`，并要求标记的文本锚点只落在对应矩形门体内。缺失、互换、重复、移出门体或混入特征形候选时拒绝出具回执。Schemdraw 的特征形由折线近似，不能按有无 Bézier 指令判成矩形。该回读不测印刷字形边界或尺寸，不认证门逻辑；`≥1` 是本夹具约定，不否定 S01566 在无混淆时允许的 `1`。
- [A00269 §4.6](../../standards-audit/gbt-4728-symbols.md)允许清楚指明信号流时采用反向布局，因此左入右出是本组冻结产物的约定，不是标准强制方向。直接将几何画成镜像的合成对照仍读到 `A`／`B`／`Y`，但拒绝出具本夹具的回执；不按坐标悄悄换角色。通过 SVG `transform` 改变画面的镜像、缩放、旋转或组合变换也拒绝出具回执，不用变换前坐标误认左入右出。只支持归档使用的纯平移矩阵语法。`gate-transform-evidence` 独立清点：两份 CircuiTikZ SVG 分别有 22、25 个平移矩阵，只作用于文字和下划线；Schemdraw SVG 无 `transform`。归档中没有镜像误收实例，该缺陷由合成反例复现。这不判反向布局不合规，也不解释 CSS 变换。
- 逐端子网标另验：`vp exec node scripts/mixed-gates-evidence.mjs labels "$SVG"` 将固定 IR 的 8 个端子网名、节点 0 图例与从该 SVG 回读的标签逐项对照，并附输入 SVG 的 SHA-256。它比较固定读取规则归一化后的文本，不验证一般 SVG 的逐字渲染、源码对应关系或执行来源。三份归档均匹配；合成副本将 `GATE_OUT` 与 `REF` 一致改名后，旧 `check` 仍匹配分组，新 `labels` 则报告三个端子及参考标签不匹配。退出 `0` 表示标签匹配，`2` 表示差异，`1` 表示文件无效或回读不完整。两种证据不可互相替代。第 185 轮补 `operations`：`vp exec node scripts/mixed-gates-evidence.mjs operations "$SVG"` 只比对固定夹具 U1=AND、U2=OR 的标题操作，与端子分组和逐脚网名互不替代。分组与网名完全不变而把两门标题互换时，前两项仍匹配，本项报告 `matches: false`；重复标题、未列入夹具的门或未识别的标题不生成回执。它不推导布尔逻辑，也不证明门体图样合规；三份归档均列为 U1 AND／U2 OR，但不据标题操作对外部产物作真值判断。
- 边界：`&`/`≥1` 与体形只说明库按所选形状绘制，**不是** IEC/GB/T 图元核验或发布授权，运行时图元仍为 0 个 `verified`。机械产物来自本机隔离直接执行，不是 Host 受信 runner 或 `render_execute` 授权链。回读工具是几何启发式，不能证明执行来源；摘要只绑定归档字节。路径回读支持固定候选使用的线段与 Bézier 指令及其相对坐标；遇到不支持的指令或不完整数据时丢弃整条路径，不把已解析的前段当作门体。不是通用 SVG 解析器。Schemdraw 仍拒绝矩形门。T03/T18 的既有范围不因此扩大到标准认证或其他夹具。

## 2026-12-06 复跑

三份冻结源码与清单摘要一致；在 `bwrap`（无网络）中重新编译/执行后，三份归档 SVG 均逐字节复现（CircuitikZ default／rectangular、Schemdraw default）。命令、退出码与日志见 [repro-2026-12-06.json](repro-2026-12-06.json) 与 [repro-logs/](repro-logs/)；矩形门仍只是库实现候选，不是严格 IEC／GB/T 图元，也不是 Host 受信 runner。
