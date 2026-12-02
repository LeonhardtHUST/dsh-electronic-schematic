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
- 视觉检查：`circuitikz.diagram.png`（SHA-256 `0f6e8e67674f74852b2b6860dfe19fc48d40ceea441d7021268d631d7ffc9d4c`）为 Chromium 实际打开 SVG 的截图；器件值、值标签、参考地图例完整可见；电压源上方有显式 `+`（VIN 侧）与 `-`（GND 侧）注解，解决 IEC 圆形符号本身不显示逐端极性的问题。
- 回读：`circuitikz.readback.json` 从 SVG 文本元素的变换坐标按行/左右位置提取网标，记录坐标、`artifact_sha256` 和 `schema_version`；可由 `node readback-circuitikz.mjs circuitikz.diagram.svg > circuitikz.readback.json` 重建。`circuitikz.evidence.json` 由 `node make-circuitikz-evidence.mjs circuitikz.readback.json circuitikz.diagram.tex circuitikz.diagram.svg` 生成，分组为同一三个端子组。
- 核对：`circuitikz.verify.json` 与 `circuitikz.receipt-check.json` 均为 `matches: true`。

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

## 通用电容实际矢量几何

[只读提取器](readback-capacitor-geometry.py)在**同一对锁定摘要的历史 SVG**中回读 C1。两份产物均为两片等长平行直线极板；左右引线在同一轴上，分别止于各自极板，不跨越板间。左端 `C1.1 → VOUT`、右端 `C1.2 → GND` 来自原有[两份标签回读](circuitikz.readback.json)（另见 [Schemdraw 回读](schemdraw.readback.json)），不是从极板形状推断。

| 产物       | 极板长 | 板间距 | 引线轴相对极板中点的 Y 偏移 | 线宽（极板 / 引线） |
| ---------- | -----: | -----: | --------------------------: | ------------------- |
| CircuiTikZ | 23.813 | 7.9375 |                     −0.0005 | 0.797 / 0.3985      |
| Schemdraw  |     18 |   6.48 |                           0 | 2 / 2               |

读数使用各自产物的 SVG 用户单位。CircuiTikZ 引线彼此同轴，但不能声称与极板中点精确重合；脚本的 0.001 匹配容差仅针对这份归档，不是标准容差。两份产物的板长／板间距与线宽比例不同，不是同一实现的等比缩放；未重跑后端，也不推及极性电容或严格合规。

```sh
python3 -B docs/evidence/rlc-backends/readback-capacitor-geometry.py
python3 -B docs/evidence/rlc-backends/test-capacitor-geometry.py -v
```

[回执](capacitor-geometry.json)保留极板与端子锚点坐标及源 SVG 摘要。

## 通用线圈实际矢量几何

只读检查同一对历史 SVG 中的 L1，不重跑后端：

- [CircuiTikZ 的 L1 路径](circuitikz.diagram.svg#L77-L85)以连续三次 Bézier 段形成带回绕的线圈轮廓，并未绘制磁芯平行线。两段引线中心线同在 `y=90.3554`，线圈路径两端均在 `y=90.5154`，相差 `0.16` SVG 用户单位；因此**不写成中心线端点精确重合**。这里比较的是路径坐标，而非笔画覆盖范围或电气断开判定。
- [Schemdraw 的 L1 路径](schemdraw.diagram.svg#L1)在 `y=172.8` 排列四条半圆弧：半径 `4.5`，单弧跨 `9`，总跨度 `36`。左右引线在 `x=54`、`x=90` 接至弧列两端；序列化中的 `172.79999999999998` 与 `172.8` 仅相差浮点尾数。未见磁芯平行线。
- 两份[网标回读](circuitikz.readback.json)（另见 [Schemdraw](schemdraw.readback.json)）均为左 `L1.1 → VOUT`、右 `L1.2 → GND`。这是固定夹具的端子映射，不是由路径形状证明的连通性。

相同端子映射不意味着线圈构型相同，不能把 Schemdraw 或内置 SVG 的半圆系列回读用作 CircuiTikZ 的图样证据，也不能据此宣称任何后端符合严格标准。

## 边界

- 两次执行都在独立隔离目录/venv 中进行，不是 Host `render_execute` 的受信 runner 授权路径；后者在真实宿主中仍返回 `SANDBOX_DENIED`。
- 回读由本目录的 SVG 解析提取，属于对实际产物的独立读取，不是对源码网络标签的复制；左/右端子按两端元件绘制方向映射为 IR 的 `1`/`2`。
- 产物只覆盖本固定 RLC 夹具；不覆盖运放、逻辑门、复杂供电、真实图片或标准图元认证。
- 归档/源码摘要只对应本目录固定字节；重新生成会变化。
