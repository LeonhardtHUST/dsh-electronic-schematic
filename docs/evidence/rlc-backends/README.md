# RLC 双后端真实执行与独立回读证据

本目录固定第 84 轮在获授权隔离环境中对固定 RLC 夹具的真实后端执行结果。它证明 Schemdraw 与 CircuiTikZ 两种源码都被实际渲染，且从实际 SVG 独立提取的端子分组与固定 IR 一致；不证明 Host `render_execute` 授权 runner 路径已接通。

## 固定输入与源码

- 输入：`tests/fixtures/rlc-series-parallel.ir.json`（V1 DC 10 V、R1 100 Ω、L1 10 mH、C1 100 nF）。
- 源码生成：`vp exec node scripts/export-rlc-sources.mjs`，后端分别输出 `diagram.py` 与 `diagram.tex`。
- 本目录的 `schemdraw.diagram.py` 与 `circuitikz.diagram.tex` 来自同一次生成；Schemdraw 修复（`SourceV` 极性、参考地图例裁剪）在提交 `b092906`，CircuiTikZ 显式 `+`/`-` 注解在提交 `ba96c68`。

## Schemdraw

- 工具：Schemdraw `0.23`，Python `3.14.7`，隔离 venv `/tmp/venv-schemdraw2`。
- 执行：在源码目录运行 `/tmp/venv-schemdraw2/bin/python diagram.py`；生成 `schemdraw.diagram.svg`（5,262 字节，SHA-256 `0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c`）。
- 源码摘要：`e4be283e9410fd8429f8008f74a4b3e6a8a5643c241705154c3dbf677d1b6b08`（1,344 字节）。
- 视觉检查：`schemdraw.diagram.png`（SHA-256 `595c0755d4a853a9fd936d40b5d8eb959d829e74d6830d6801a61f43ed82d0e4`）为 Chromium 实际打开 SVG 的截图；V1 的 `+` 位于 VIN 端、`−` 位于 GND 端；V1/R1/L1/C1 值与参考地图例完整可见。
- 回读：`schemdraw.readback.json` 从 SVG 的 2.7 半径端子圆点与相邻网标按行/左右位置提取，记录每个端子的圆点/网标坐标、`artifact_sha256` 和 `schema_version`；可由 `node readback-schemdraw.mjs schemdraw.diagram.svg > schemdraw.readback.json` 重建。`schemdraw.evidence.json` 由 `node make-schemdraw-evidence.mjs schemdraw.readback.json schemdraw.diagram.py schemdraw.diagram.svg` 生成，按网标分成三个端子组（GND 标 `referenceGround: true`）。
- 核对：`schemdraw.verify.json` 为 `verify-rlc-readback.mjs` 的输出，`matches: true`，无缺/多端子或分组；`schemdraw.receipt-check.json` 为 `verify-render-receipt.mjs` 对 `schemdraw.receipt.json` 的字节核对，`matches: true`。

## CircuiTikZ

- 工具：TeX Live 2023（pdfTeX `3.141592653-2.6-1.40.25`）、`dvisvgm 3.2.1`，Linux。
- 编译与转换：`latex -interaction=nonstopmode -halt-on-error diagram.tex` 生成 DVI；`dvisvgm --bbox=min --output=diagram-circuitikz-text.svg diagram.dvi` 生成保留字体的 SVG。
- 产物：`circuitikz.diagram.svg`（23,019 字节，SHA-256 `a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c`）。
- 源码摘要：`6636ef3b82464a6ed70c3542b5f54c0549876932307749a11d36aea23e58337f`（892 字节）。
- 历史截图：[circuitikz.diagram.png](circuitikz.diagram.png)（SHA-256 `0f6e8e67674f74852b2b6860dfe19fc48d40ceea441d7021268d631d7ffc9d4c`）为 Chromium 打开 SVG 的记录。**不能用它证明两端极性注记已正确分置**：下列独立 SVG 回读显示 `+`、`−` 均在圆体右侧。
- 回读：`circuitikz.readback.json` 从 SVG 文本元素的变换坐标按行/左右位置提取网标，记录坐标、`artifact_sha256` 和 `schema_version`；可由 `node readback-circuitikz.mjs circuitikz.diagram.svg > circuitikz.readback.json` 重建。`circuitikz.evidence.json` 由 `node make-circuitikz-evidence.mjs circuitikz.readback.json circuitikz.diagram.tex circuitikz.diagram.svg` 生成，分组为同一三个端子组。
- 核对：`circuitikz.verify.json` 与 `circuitikz.receipt-check.json` 均为 `matches: true`。

## 电压源极性标记的后端差异

`rlc-voltage-geometry` 从两份固定历史 SVG 独立回读了 V1，不从源码中的 `pos` 推定图面位置。可运行 `python3 -B docs/evidence/rlc-backends/readback-voltage-polarity.py` 重算[位置回执](voltage-polarity.json)：先匹配归档 SVG 摘要，再分别读文本锚点与库笔画的中心，并按本夹具的左正右负核两侧。回执明确记录 CircuiTikZ 为 `false`、Schemdraw 为 `true`；这个布尔值只表示图面标记位置，既不是极性模型，也不是标准放行。该命令仅接受这两份冻结档案。读数单位为各自 SVG 用户坐标：

| 产物       | 主体与引线                                                                                                  | 极性标记的实际位置                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| CircuiTikZ | [圆体及轴线](circuitikz.diagram.svg#L56-L59)左右端横坐标为 `24.1836`、`47.9961`，圆内同轴线段长 `23.8125`。 | [`+`、`−` 文本](circuitikz.diagram.svg#L65-L66)的锚点为 `(55.607974, −50.059601)` 和 `(78.001974, −50.059601)`；均在圆体右侧。 |
| Schemdraw  | [圆体](schemdraw.diagram.svg#L1)中心 `(72, 0)`、半径 `18`；左右引线止于 `x=54`、`90`，圆内没有贯穿直径。    | `+` 由交叉短线组成，中心 `(63, 0)`，靠左；`−` 以竖短线表示，中心 `(81, 0)`，靠右。两者都在圆内。                               |

CircuiTikZ 文本锚点按元素的 `x,y` 加矩阵平移复算。**归档里有两个标记，不等于两个标记已分置到各自端子侧。** 两份既有端子网标回读仍为 `V1.1 → VIN`、`V1.2 → GND`；端子分组与极性标记摆放是两项不同证据。对照历史 `.tex` 和当前生成器，先前把两个 `node[pos=...]` 放在会展开内部路径的 `to[V,...]` 后。新源码改用独立节点：对左端 `x=0`、右端 `x=4` 的电压源行，分别在 `(1,y)` 和 `(3,y)` 下方放 `+`、`−`。源码回归核对位置与端子网。2026-12-06 已在 bwrap 隔离编译当前源码并回读：[当前构建证据](../rlc-current-2026-12-06/README.md)显示左 `+`、右 `−`，三组端子不变；旧归档不重写，也不扩大标准或验收结论。

## SPICE 参考证据的复算规则

两份 SVG 都必须含唯一有效的节点 0 文字图例，且图例必须指向可见端子所用的网标。第 180 轮独立复核确认旧版仅缩短 `viewBox` 就能令图例整行在框外、仍生成新回执。现要求图例锚点在画布内：CircuiTikZ 检查父文本和六个子段的有效位置、固定相对横距及同一基线；Schemdraw 检查单个 `tspan` 的 x 和父 y 加 14 后的基线。移出画布、只裁框或把 CircuiTikZ 最后一段另放一行都不能出具回执。第 181 轮另将锚点绑定到唯一根 SVG 坐标系：限于这两份产物的绘图元素及父子结构，拒绝套入第二个 viewport、`clipPath`、`desc` 或 `style` 的文字，也拒绝被改为空尺寸或使用非十进制 `viewBox` 的根画布。普通绘图分组仍可读，未实例化的定义不作证。第 182 轮复现只改或新增样式表也能遮藏文字而不改变坐标；现于剥离 CDATA 和定义前检查同一批 SVG 字节。CircuiTikZ 仅接受归档字体样式块的固定 SHA-256，必须位于绘图根层；Schemdraw 不接受样式表，只在独立 `path`／`circle` 上允许内联样式，并继续拒绝显式隐藏、裁切等声明（不校验所有形状样式取值，也不求值其绘制结果）。新增样式即使藏在定义中也拒绝；父组文字样式不接受，注释中的伪样式不作证。这只核结构与锚点，不求值 CSS 或保证字形轮廓未被裁切，也不证明物理接地。生成分组时不再把固定网名 `GND` 当作 CircuiTikZ 的参考；两条路径都拒绝将旧回读与摘要不符的 SVG 配对。回读忽略 XML 注释及 `<defs>` 中未实例化的定义；把唯一图例移到这些位置不算显示。它只识别冻结样本所用的字面 SVG 图元，不解析 CSS 或 `<use>`。回读转证据和最终比对均拒绝含重复键的 JSON，不用最后一项悄悄覆盖先前的摘要或分组。两条回读路径从同一次有界读取解码并计算摘要，只接受不超过 256 KiB 的非空、有效 UTF-8 普通文件。恰好上限的合法副本仍可复算；超一字节或可见标签之外的非法 UTF-8 也拒绝，不生成回执。摘要仍绑定完整产物字节，不认证回读者或外部执行环境。

[回归](../../../scripts/rlc-archive-reference.test.mjs)复算两份历史回读及分组；把副本中的图例改指 `VOUT` 时，两后端均跟随显示，但固定 RLC 的 IR 校验随后拒绝该参考组。缺失、重复、非节点 0 或指向无端子网标的图例均拒绝。把原本可见的参考图例移入嵌套 `<defs>`（在内层闭合之后）也等同缺失；两后端均以各自的历史 SVG 副本作了反例，没有从隐藏定义补写节点 0。两条回读路径还要求 `V1`、`R1`、`L1`、`C1` 各有一个标题；CircuiTikZ 必须每行恰有两个网标，且用文字局部 `x/y` 加纯平移后的坐标确认各在标题一侧。归档 JSON 继续保留历史平移字段；不把它们当成最终文本位置。冻结版的 `VOUT` 将 `OUT` 单独定位在 `tspan` 中，回读另核对该段与 `V` 的相对横距和同基线；把后缀移到远处或另一行时，即使提取的字符串仍拼成 `VOUT`，也不生成回执。该约束限于网标，不测字形宽度或通用文字排版。两个后端的固定回读在排除未实例化定义后，都会拒绝图层或元素上的显式隐藏、透明度及裁切／遮罩／滤镜声明（含普通行内样式）；源坐标正确却被父组遮掉的网标不生成回执。不求值 CSS 样式表，不把此检查当作任意 SVG 的可见性认证。其他 SVG 变换（包括组镜像和复合矩阵）拒绝出具回读。Schemdraw 的冻结图不用 SVG 变换，回读据此拒绝含变换的图。它要求每个圆心只有一个对应外侧网标，网标的父文本与单个 `tspan` 的位置一致，不再按最近距离任选；重复、错侧、错行或只挪动 `tspan` 均拒绝。删改标题、添加孤立网标或将两个网标挪到同侧的合成对照均拒绝。两后端另要求标题符合冻结位号行序，且标题基线位于该行上方、不超过相邻行较小间距的一半。只把 L1／C1 标题互换时，两行网标仍相同，分组无法发现问题；现回读拒绝该副本，也拒绝仍按原顺序但远离本行的标题。这是冻结排版的关联门禁，不是标准标题位置或通用 SVG 图元分类。两个后端的原有 JSON 结构与归档字节不改。这些检查适用于固定 RLC 排版，不是任意 SVG 的走线复原。原归档字节未改，未重跑后端。

两条固定 SVG 回读另核对标题文字中的数值：`V1: DC 10`、`R1: 100 Ω`、`L1: 10 mH`、`C1: 100 nF`。CircuiTikZ 用分段 `tspan` 而非空格，欧姆符号为 U+2126；Schemdraw 用单行文字及 U+03A9。换数值、单位或 `DC` 标记即使端子网标不变，也不输出通过的回读。检查不重写归档 JSON，不验证极性笔画、文字渲染后的版面或原始电路参数。

## 通用电阻实际矢量几何

[只读提取器](readback-resistor-geometry.py)从两份锁定摘要的真实 SVG 路径测量 `R1`，不是解析 TeX/Python 源模板。CircuiTikZ 使用独立闭合矩形与引线路径；Schemdraw 的矩形和两段引线位于同一条路径。两者均实测矩形两侧中点与左右共轴引线相接。几何端点是引线外端，不把图上的圆点或网标当作标准图元的一部分。左右分别对应 VIN、VOUT 的证据仍来自上面的独立端子回读。

| 实际产物   | 体框宽 × 高     |   宽高比 | 端子横向跨度 | 线宽（体框 / 引线） |
| ---------- | --------------- | -------: | -----------: | ------------------- |
| CircuiTikZ | 31.75 × 11.9062 | 2.666678 |   113.386969 | 0.797 / 0.3985      |
| Schemdraw  | 36 × 18         |        2 |          144 | 2 / 2               |

长度按各自 SVG 用户坐标记录，不把一份成图的坐标单位换算到另一份。由宽高比与线宽比可知二者并非同一个几何实现的等比缩放；[内置 SVG 候选](../../SYMBOL-AUDIT.md#s00555通用电阻内置-svg待核验)是另一个 5:1 的矩形。三者的外形相似不意味着任意一个几何符合标准。这里不含标准原图，也不给出合规判定或发布授权；未重新执行外部后端。

```sh
python3 -B docs/evidence/rlc-backends/readback-resistor-geometry.py
python3 -B docs/evidence/rlc-backends/test-resistor-geometry.py -v
```

[取证回执](resistor-geometry.json)保存轮廓边界、引线端点与源 SVG 摘要。校验覆盖字节变动、重复矩形、断开引线和异常体框；不是任意 SVG 路径分析器。

另读 R1 的端点绘制：历史 CircuiTikZ 在 `(-20.605469, 22.3242)`、`(92.7815, 22.3242)` 分别画默认实填路径及同路径描边；Schemdraw 在 `(0, 86.4)`、`(144, 86.4)` 画 `r=2.7` 的黑填充圆。内置候选在 `(200, 284)`、`(500, 284)` 使用白填充描边圆。对照 [S00016／S00017 原件](../../standards-audit/connection-lines.md)时，这些是各自夹具的端子标识，既不证明交叉并网，也不认证任一后端的端子样式。两份机械档案的填充核对复用同一锁定摘要；[反例](test-resistor-geometry.py)将 Schemdraw 端点改为空心，保持中心与引线不变，仍不能通过原档案绘制核对。

## 通用电容实际矢量几何

[只读提取器](readback-capacitor-geometry.py)在**同一对锁定摘要的历史 SVG**中回读 C1。两份产物均为两片等长平行直线极板；左右引线在同一轴上，分别止于各自极板，不跨越板间。左端 `C1.1 → VOUT`、右端 `C1.2 → GND` 来自原有[两份标签回读](circuitikz.readback.json)（另见 [Schemdraw 回读](schemdraw.readback.json)），不是从极板形状推断。

| 产物       | 极板长 | 板间距 | 引线轴相对极板中点的 Y 偏移 | 线宽（极板 / 引线） |
| ---------- | -----: | -----: | --------------------------: | ------------------- |
| CircuiTikZ | 23.813 | 7.9375 |                     −0.0005 | 0.797 / 0.3985      |
| Schemdraw  |     18 |   6.48 |                           0 | 2 / 2               |

读数使用各自产物的 SVG 用户单位。CircuiTikZ 引线彼此同轴，但不能声称与极板中点精确重合；脚本的 0.001 匹配容差仅针对这份归档，不是标准容差。板长／板缝分别约 `3.000063` 和 `2.777778`，线宽比例也不同，不是同一实现的等比缩放。[S00567 原件的插图比例对照](../../SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)只作图样比较，不从点阵估算标准公差。未重跑后端，也不推及极性电容或严格合规。

```sh
python3 -B docs/evidence/rlc-backends/readback-capacitor-geometry.py
python3 -B docs/evidence/rlc-backends/test-capacitor-geometry.py -v
```

[回执](capacitor-geometry.json)保留极板与端子锚点坐标及源 SVG 摘要。

## 通用线圈实际矢量几何

[只读提取器](readback-inductor-geometry.py)从同一对固定摘要的历史 SVG 复算 L1，[机器回执](inductor-geometry.json)记录端点、线宽和路径类型，不重跑后端：

- [CircuiTikZ 的 L1 路径](circuitikz.diagram.svg#L79)以 15 个 `C` 段和 3 个 `S` 段形成带回绕的线圈轮廓；18 是三次曲线片段数，不是匝数。[两段引线](circuitikz.diagram.svg#L77)中心线同在 `y=90.3554`，线圈路径两端均在 `y=90.5154`。按「轮廓端点减相邻引线端点」记，左右偏差分别为 `(-0.3984, +0.16)`、`(+0.3984, +0.16)` SVG 用户单位；因此**不写成中心线端点精确重合**。这里比较的是路径坐标，而非笔画覆盖范围或电气断开判定。
- [Schemdraw 的 L1 路径](schemdraw.diagram.svg#L1)在 `y=172.8` 排列四条半圆弧：半径 `4.5`，单弧跨 `9`，总跨度 `36`。左右引线在 `x=54`、`x=90` 接至弧列两端；序列化中的 `172.79999999999998` 与 `172.8` 仅相差浮点尾数。未见磁芯平行线。
- 两份[网标回读](circuitikz.readback.json)（另见 [Schemdraw](schemdraw.readback.json)）均为左 `L1.1 → VOUT`、右 `L1.2 → GND`。这是固定夹具的端子映射，不是由路径形状证明的连通性。

`--winding` 从同一对原始归档另算构型：CircuiTikZ 有 5 个轴线上方接点、4 个下方接点，8 段终点横坐标小于起点，轮廓轴线跨度 `24.6093`；Schemdraw 是四段相邻半圆，弧高 `4.5`，跨度 `36`。前者计的是命令接点，并非曲线极值或匝数；两张图的 SVG 单位不通用。旧回执内容与默认命令不变。

```sh
python3 -B docs/evidence/rlc-backends/readback-inductor-geometry.py --winding
python3 -B docs/evidence/rlc-backends/readback-inductor-geometry.py
python3 -B docs/evidence/rlc-backends/test-inductor-geometry.py -v
```

相同端子映射不意味着线圈构型相同，不能把 Schemdraw 或内置 SVG 的半圆系列回读用作 CircuiTikZ 的图样证据，也不能据此宣称任何后端符合严格标准。

## 无源端子的几何与文字关联

运行 `vp exec node scripts/verify-rlc-passive-anchors.mjs`，核对每份归档 SVG 的实际 SHA-256 与 R1/C1/L1 三份几何读数及该后端的文字回读均一致，再逐脚关联。独立复核确认五份 JSON 的八处摘要声明一致；本工具另对 SVG 实际字节复算摘要并报告长度。Schemdraw 的引线外端与回读端子圆心重合（允许浮点尾差），并核对标签位于对应侧。CircuiTikZ 按位号和端子序号关联；核对每个标签在原回执文字行中恰出现一次，再将 [固定归档的文字原点](circuitikz.diagram.svg#L68-L94) `(-20.604526, -45.709601)` 加上历史平移量，确认有效文字锚点位于对应端子外侧，基线位于引线轴下 `3.404 ± 0.002` SVG 用户单位。该原点只适用这一份 SHA-256，不能套用于别版产物。这里比较文字起始锚点，不测字形边界，不把平移量当端子坐标，容差也不是标准尺寸。

[合成负例](../../../scripts/verify-rlc-passive-anchors.test.mjs)覆盖错配摘要、重复端子、重叠几何行、平移量看似在端子外而有效文字锚点已在端子内、所有基线等量偏移但间距和分组不变，以及误用别份产物的文字原点。工具只比较已提供的两类记录，不重新解析图形、追线、检查 V1 极性或独立认证执行；结果不含标准或许可结论。

## 边界

- 两次执行都在独立隔离目录/venv 中进行，不是 Host `render_execute` 的受信 runner 授权路径；后者在真实宿主中仍返回 `SANDBOX_DENIED`。
- 回读由本目录的 SVG 解析提取，属于对实际产物的独立读取，不是对源码网络标签的复制；左/右端子按两端元件绘制方向映射为 IR 的 `1`/`2`。
- 产物只覆盖本固定 RLC 夹具；不覆盖运放、逻辑门、复杂供电、真实图片或标准图元认证。
- 归档/源码摘要只对应本目录固定字节；重新生成会变化。
