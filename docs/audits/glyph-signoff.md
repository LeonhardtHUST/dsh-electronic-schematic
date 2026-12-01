# 内置 SVG 图元记录签署前核对（9 条）

范围：只核 `docs/standards-audit/glyph-records.yaml` 的 9 条 id（resistor.rect、capacitor.plates、inductor.semicircles、or.rectangular、and.rectangular、opamp.triangle、dc-voltage-source.circle、reference-ground.lines、junction-dot）。只读核查：未改 yaml、代码与 PDF；标准图形只在 `/tmp/rv3/fig` 临时裁剪判读，未进仓库。

## 1 方法

- 页码口径：`/tmp/standards-text/*.txt` 的 `===== PAGE n =====` 即 PDF 页序（1-based，含封面），与 PyMuPDF `doc[n-1]` 对齐；已用 4728.2 p.61 的文本块（`S00206` y0=378.3）与图片块（y=412–452）互证。「页」指被引字段（名称/形状类别/备注）所在页；图在别页时按记录既有写法标注。
- 文本：按 PAGE 切页后查符号号与注释号，例 `awk '/===== PAGE/{p=$3}{print p"\t"NR"\t"$0}'`；4728.12 查 S01566/S01567/A00269/A00270，4728.2 查 S00200/S00205–S00207/A00054，4728.3 查 S00016/S00019/S00020/S00022，6988.1 查 §7.1.3.1，IEC 快照查 A00352（p.1948）与 A00269 §4.6（p.1871）。
- 图：`/tmp/pdf-venv/bin/python`（PyMuPDF 2.2）读 `get_images()/get_image_rects()` 取包围盒，并用文本块坐标确认「符号号→图」的对应（4728.4 p.12 `S00583` y=121→图 y=139；4728.12 p.54 `S01566` y=262→图 y=281、`S01567` y=611→图 y=629；4728.13 p.22 `S01782` y=513→图 y=531；4728.2 p.59 `S00200` y=495→第二图 y=529；4728.3 p.11 `S00016` y=185→图 y=203），再在 /tmp 按 900–1200 dpi 裁剪判读。
- 我们的几何：`vp exec node scripts/audit-glyph-geometry.mjs` 输出与 `docs/standards-audit/geometry-audit.json` 逐字节相同（diff 为空）；该 10 项只覆盖本批 6 条，or.rectangular、dc-voltage-source.circle、junction-dot 无审计读数，改由渲染实测（fixtures + `renderSchematic`，脚本在 /tmp/rv3，逐条取 `<g data-component>` 内的坐标）。
- 证据缺口：junction dot 未取到渲染样例（无 fixture 生成已解析交叉），以 `src/render/index.js:181`（`r="5"`）与 `docs/standards-audit/gbt-4728-symbols.md:96`（同记 r=5）互证，不当作测量读数。

## 2 逐条结论

| id                             | 结论   | 依据                                                                                                                                                                                                                                |
| ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| passive.resistor.rect          | 需修正 | S00555「电阻器,一般符号」/ PDF p.5 / 形状类别「矩形」全部一致；120×24=5:1、两端共轴引线与实测一致；但 normative 的「模数网格」「端子约定」实出自 GB/T 4728.1—2018 §4.4.4、§4.6，记录未注明。                                        |
| passive.capacitor.plates       | 可签署 | S00567 / p.9「形状类别:直线」一致；间距 16、板长 48 与渲染（x=342/358，y 496–544）一致；p.8 图为两条直线极板+两端引线，文本无量化要求。                                                                                             |
| passive.inductor.semicircles   | 需修正 | S00583 / p.12「半圆」与 p.12 首图（四个鼓包、无磁芯线）一致，四个 r=15 半圆总跨 120 与实测一致；但「幅/宽=0.5」未定口径：对总跨 120 为 0.125，对单弧跨 30 才是 0.5。                                                                |
| logic.or.rectangular           | 需修正 | S01566 / p.54「字符,矩形」与备注「≥1 可代以 1」一致，p.54 上图矩形+`≥1` 本轮已比对；但 normative 把 A00269 §4.1/§4.6 记作 p.165（实为 p.166），且「须左入右出」过强（§4.6 允许镜像），notes「图形比对未做」已过期。                 |
| logic.and.rectangular          | 需修正 | S01567「字符,矩形」在 p.55，p.54 下图矩形+体内 `&`、左二入右一出与记录一致；仅 normative 需按上条同样收窄（页码，及「须」→「默认」）。                                                                                              |
| analog.opamp.triangle          | 可签署 | S01782 / p.22「等边三角形,矩形」一致；A00352 §2.3 在 IEC 快照 p.1948 有正文（符号指示+数值置于轮廓内紧邻输入，±1 可省数字）；底 90、深 77.94 与实测一致。                                                                           |
| power.dc-voltage-source.circle | 需修正 | S00206 / p.61 与 IEC 快照 p.194（Circles, Lines）、A00054 一致；但 p.61 第二图（S00206）为圆+穿圆直线，我们引线止于圆周、圆内无直线，该差异未记；notes「+ 在上」与实际「+ 在左、− 在右」不符。                                      |
| power.reference-ground.lines   | 需修正 | S00200 / p.59「直线」与 p.59 第二图（竖直 stem+三条递减横线）一致，实测 1 竖+3 横（44/30/16）；our_geometry 的「四段横线」与自身 notes 及实测矛盾。                                                                                 |
| connection.junction-dot        | 需修正 | S00016 / p.11「连接点」与 6988.1 §7.1.3.1（p.32–33，S00019/S00020/S01414/S01415 与 S00022）引文一致；但实测点径 r=5（记录 r=4），未记形状类别「圆,点」，也未说明 S00016 点仅随 S00020/S00022 形式 2 使用、与本处 X 交叉的对应关系。 |

统计：可签署 2、需修正 7、无法核对 0。

## 3 需修正字段（按优先级）

1. `connection.junction-dot.our_geometry`：`r=4` → `r=5`（`src/render/index.js:181`；`gbt-4728-symbols.md:96` 亦记 r=5）；`clause_or_shape` 补「形状类别：圆,点」；`conformance` → `aligned-with-text-partial`，`notes` 补「6988.1 的四种连接形式中 S00016 点仅随 S00020/S00022 形式 2 使用；我们在 X 交叉上单画点，对应关系未核」。
2. `logic.or.rectangular.normative` 与 `logic.and.rectangular.normative`：`A00269（第 165 页）…须补画 I/O 线并左入右出` → `A00269 §4.1/§4.6（GB/T p.166；IEC 快照 p.1870–1871）：符号＝轮廓＋限定符号，须补画 I/O 线；§4.6 为默认左入右出，为布局可镜像`。
3. `power.dc-voltage-source.circle`：`notes` 的「+ 在上」改为「+ 在左、− 在右（横向引线）」并补「S00206 图为圆+穿圆直线，我们圆内无直线，该差异待图比对」；`conformance` → `aligned-with-text-partial`；`normative` 的「追加附加标记（极性指示）」→「追加补充说明（additional indications，A00054 未限定极性）」。
4. `power.reference-ground.lines.our_geometry`：`四段横线（stem + 三条递减）` → `一段竖直 stem + 三条递减横线（44/30/16，间距 6）`。
5. `passive.inductor.semicircles.our_geometry`：`幅/宽 = 0.5` → `单弧跨 30、弧高 15（弧高/跨=0.5；对总跨 120 为 0.125）`；并修 `scripts/audit-glyph-geometry.mjs` 该条 note（现写「幅/宽 = r/15」，r=15 时得 1，与 0.5 冲突）。
6. `passive.resistor.rect.normative`：补引 `GB/T 4728.1—2018 §4.4.4（模数网格）、§4.6（端子表示）`，或改为「条目仅给形状类别；尺寸规则见 4728.1，无数值要求」。
7. `logic.or.rectangular.notes`：删「图形比对未做」——p.54 上图（矩形+`≥1`）本轮已比对。
8. 关联但不在本批（阻塞性）：`docs/standards-audit/gbt-4728-symbols.md:70`「比例与结构合规…结论：`verified`」与 `:97`「结论：`verified`」是仅存的「可据以声称符合标准」的明文，与 `runtime_release: false`／0 verified 冲突，而 yaml 头把它列为生成依据；`:90`「渲染器不绘制任何接地图形」已过期。
9. 非阻塞：`src/render/index.js:82` 注释称 S00583 形状类别「半圆+直线」，与已修正记录（仅「半圆」）相反；`passive.capacitor.plates.page` 可写成 `9（形状类别；图为 p.8）` 以与其他条口径一致。

子项不可核（记录已自述，签署不等于图形等同）：IEC 60375 的极性/方向约定不在本机；A00269 的注释附图（`A00269_Illustration_*.pdf`）不在本机；A00352、A00269 的示例图未逐图比对；字体、字距、门体宽高比未逐项比对。

## 4 签署建议

- 可写 `reviewer`（技术核对通过）：`analog.opamp.triangle`、`passive.capacitor.plates`。其余 7 条做完第 3 节 1–7 项再签；第 8 项应在任何签署前处理。
- 建议值 `reviewer: reviewer-3（技术核对通过 2026-12-01）`；写入后 `license: pending`（`tests/render/glyph-records.test.js:51` 强制）与 `runtime_release: false`（同文件 :36 强制）均须保持不变。
- 放行口径：`src/render/audit-records.js:37-45` 要求 `runtime_release === true` 且同类型记录的 reviewer 与 license 都非 pending 才放行；故即使填了 reviewer，严格预设仍返回 `SYMBOL_UNVERIFIED`，0 个 verified 图元不变。
- 本报告不构成「符合 GB/T 4728 / IEC 60617」的结论：只核对字段与可核材料的一致性，未做图形等同性比对，也未取得许可结论。
