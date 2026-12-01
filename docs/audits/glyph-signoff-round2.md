# 图元记录复核（第二轮，复签）

范围：只核 `docs/standards-audit/glyph-records.yaml` 的 7 条，逐条对照 `docs/audits/glyph-signoff.md` 第 3 节第 1–7 项。只读：未改 YAML / 代码 / PDF，未向仓库写临时文件。

方法（可复现）

- `vp exec node scripts/audit-glyph-geometry.mjs` → `matches: true`（10 项全过）。本批命中 3 条：resistor 比例 5、inductor r=15（note 已改为「记录口径为单弧跨 30、弧高 15」，不再与 0.5 冲突）、ground 4 条线段。
- 其余数值按坐标核对 `src/render/index.js`：接地 4 条线 = (40,gy−18→gy−6)、(18→62)、(25→55)、(32→48)，即 44/30/16、横线 y 差 6；电感 path 为 4 段 `a15 15 0 0 1 30 0`（单弧跨 30、弧高 15、总跨 120）；junction dot `r="5"`（index.js:181）；直流源圆 r=32、`+` 在 x=332（左）、`−` 在 x=362–376（右）、引线止于 318/382。
- 标准文本核对（`/tmp/standards-text` 只读）：A00269 §4.1/§4.6 在 4728.12 PAGE 166，§4.6 明文「如果有助于简图的布局…输入也可示于右边和输出示于左边」；A00270 PAGE 167；A00054 正文在 4728.2 PAGE 76「根据IEC60375,补充的说明可附加在符号S00205~S00207」；4728.1 §4.4.4 模数网格、§4.6 端子的表示（PAGE 7）；S00016 PAGE 11「圆,点」，S00020 形式 2「采用符号:S00016」（PAGE 12）；S00583 PAGE 12「半圆」、S00585 同页「半圆,直线」。
- 测试：`tests/render/{glyph-records,glyph-record-count,glyph-geometry,ground-legend,audit-records}.test.js` 15/15 通过；geometry 测试只钉数值，不校验 YAML 字符串。

## 1 逐条表

| id                             | 上一轮要求                                                                                | 是否落实 | 是否可签署 | 依据                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------- | -------- | ---------- | -------------------------------------------------------------- |
| connection.junction-dot        | r=5；补「圆,点」；partial；notes 记形式 2 对应未核                                        | 是       | 可签       | yaml:222/226/228/229；index.js:181（r=5）；4728.3 P11「圆,点」 |
| power.dc-voltage-source.circle | notes 记「圆+穿圆直线、我们未画」、极性 + 左/− 右；A00054→additional indications；partial | 是       | 可签       | yaml:136–138；index.js:91–94；4728.2 P61/P76                   |
| power.reference-ground.lines   | our_geometry 改「一段竖直 stem + 三条递减横线（44/30/16，间距 6）」                       | 是       | 可签       | yaml:144；index.js:304–307；audit 读数 4 条线段                |
| passive.inductor.semicircles   | our_geometry 写单弧跨 30/弧高 15（0.5；总跨 0.125）；脚本 note 不再冲突                   | 是       | 可签       | yaml:53；index.js:85；脚本 49–55                               |
| passive.resistor.rect          | normative 引 4728.1 §4.4.4 与 §4.6，或声明只给形状类别                                    | 是       | 可签       | yaml:19；4728.1 P7；audit 比例 5                               |
| logic.or.rectangular           | A00269→P166；「默认左入右出、为布局可镜像」；删「图形比对未做」                           | 是       | 可签       | yaml:71/73；4728.12 P166；A00270 P167                          |
| logic.and.rectangular          | 同上一项：P166 + 措辞由「须」改为「默认…可镜像」                                          | **否**   | **不可签** | yaml:84 仍为「第 165 页」「须…左入右出」                       |

## 2 仍需修正的字段

1. `logic.and.rectangular.normative`（yaml:84，阻塞）：仍写「A00269（第 165 页）：…须补画 I/O 线并左入右出」。4728.12 文本 PAGE 166 才是 §4.1/§4.6；§4.6 是「应假设左端为输入、右端为输出」，同段紧接着允许「输入也可示于右边和输出示于左边」。建议对齐 OR 条：`A00269 §4.1/§4.6（第 166 页）：符号=轮廓+限定符号，需补画 I/O 线；§4.6 说明默认左入右出、为布局可镜像`。
2. `power.reference-ground.lines.notes`（yaml:151，非阻塞）：「与我们四段线一致」仍复用上一轮被点名的「四段」说法；建议改为「与我们 1 竖 stem + 3 横线（共 4 条线）一致」。
3. `connection.junction-dot.notes`（yaml:229，非阻塞）：把 4728.3 的条目属性挂到了 6988.1——「形式 2／采用符号:S00016」出自 4728.3 P12 S00020 属性，而 6988.1 §7.1.3.1（P32–33）正文只列 S00019/S00020/S01414/S01415 与 S00022，未提 S00016；建议拆开写来源。「对应关系未核」本身已写明，不影响签署。

签署前置（上一轮第 8 项，非本批）：`docs/standards-audit/gbt-4728-symbols.md` 残留明文仍在——:107「`verified` 2（第 6、10 项）」与 :70/:97 已改的「文本层可判定，但运行时未放行」自相矛盾；:48 电感「贝塞尔鼓包、包高 24／0.80」、:78 运放「高 120」、:90 接地「不绘制任何接地图形」均与现码/现记录相反。上一轮已判定该项「应在任何签署前处理」。

## 3 可签署清单

- 可签署（6）：`connection.junction-dot`、`power.dc-voltage-source.circle`、`power.reference-ground.lines`、`passive.inductor.semicircles`、`passive.resistor.rect`、`logic.or.rectangular`。
- 不可签署（1）：`logic.and.rectangular`（先改第 2 节第 1 项）。
- 落签值建议：`reviewer: 'reviewer-4（技术核对通过 2026-12-01）'`；`license: pending` 与 `runtime_release: false` 不得动（`tests/render/glyph-records.test.js:36、51` 强制，当前 15/15 通过）。
- 前置：按上一轮口径，上述 6 条宜在 `gbt-4728-symbols.md` 残留明文处理（或队长明确接受）后落签。本报告只证明「字段与可核材料一致」：junction r=5 为静态代码坐标（仍无已解析交叉的渲染样例，与上一轮同），记录中「已比对」类图形结论来自上一轮原图裁剪，本轮未重做，不构成图形等同性或标准符合性结论。

统计：7 条中落实 6、未落实 1；字段层面可签署 6（受第 8 项前置约束）、不可签署 1。
