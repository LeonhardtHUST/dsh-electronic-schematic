# Reader 纸本打印包（2026-12-06）

本目录把 [RLC 母本](../reader-review-fixture/master.svg) 与 [裸 X 对照](../reader-review-fixture/master-plain-cross.svg) 转成可直接打印的 300 dpi 位图与 PDF。源图是项目自制的静态矢量图，不含外链、脚本或标准原文。

## 打印要求

- 纸张/版式：**160 × 105 mm**；打印时选择「实际大小 / 100%」，关闭「适合页面」。
- 两份图必须**分开打印、分开交给不同标注者**；标注者只看自己那一张图和空表，不看本 README 或 [母本说明](../reader-review-fixture/README.md) 的答案表。
- 可用 [盲标注表](../reader-review-fixture/annotator-form.md) 收集器件、导体组与交点判断；表内不含答案。
- 打印后在纸背或单独记录：打印机、纸张、日期、哪一份（正例/裸 X 对照）。

## 文件与摘要

| 文件                                                | 说明                                        | SHA-256                   |
| --------------------------------------------------- | ------------------------------------------- | ------------------------- |
| `master.pdf` / `master.png`                         | 正例母本（弧桥在目标交叉处）                | `dc248add…` / `459984d5…` |
| `master-plain-cross.pdf` / `master-plain-cross.png` | 裸 X 对照（同一位置连续交叉、无弧、无圆点） | `2fd1e96d…` / `8b7eb9ef…` |

源 SVG 摘要见 [母本说明](../reader-review-fixture/README.md)（`3da659bc…` 与 `572104d8…`）。PNG 为 1890 × 1240 px，按 300 dpi 即 160.02 × 105.00 mm；PDF 页面 453.6 × 297.6 pt。[回归](../../../scripts/reader-print-pack.test.mjs)锁定 PNG 尺寸、PDF MediaBox 与四份文件摘要。

## 拍摄与送读

1. 同一张纸在均匀光下拍照，确保器件值、极性与交叉四条引线可读；不要修图擦除弧桥。
2. 照片用中性文件名；送 Reader 时只给照片与中性读图指令，**不要**附本 README、母本 SVG、标注表或预期分组。
3. 若 Reader 子代理能读取本工作区且无法限制，只能记为非盲试跑，不能宣称独立验收。
4. 人工标注只依据清晰纸本；Reader 输出不决定标注答案。

## 渲染检查

用 `office_render` 以 150 DPI 渲染两份 PDF：页面均为 945 × 620 px，电路完整无裁切，目标交叉只差弧桥/直线；记录见 [`render-check.json`](render-check.json)。这是交付前目视检查，不是 Reader 识别或标准验收。

## 边界

- 本包只解决「可打印素材」，尚未打印、拍照、人工标注或送模型。
- 不是标准图元合规性证明；不改变 T01–T18 或严格预设状态。
