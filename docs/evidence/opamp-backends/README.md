# 运放双后端真实执行与独立回读

本目录记录反相/同相运放夹具在真实 Schemdraw 与 CircuiTikZ 中的执行、SVG 打开、独立端子回读，以及供电显示/隐藏的对照。它支持 T02 的固定夹具限定验收；不代表 Host 受信 runner、标准图元认证或其他器件通过。

## 输入与工具

- 夹具：`tests/fixtures/opamp-inverting.ir.json`、`opamp-noninverting.ir.json`。
- Schemdraw `0.23`（Python `3.14.7`，隔离 venv）；TeX Live 2023 / pdfTeX `3.141592653-2.6-1.40.25` + `dvisvgm 3.2.1`。
- 源码生成：`renderSchematic(ir, { backend, preset:'default', powerPresentation:{ diagram_context:'analog_analysis', user_settings:{ supply_pins, hidden_power_annotation:'show' } } })`，分别生成 show/hide 源码。

## 实际产物

| 夹具/后端       | show SVG                           | hide SVG                           | 截图                                            |
| --------------- | ---------------------------------- | ---------------------------------- | ----------------------------------------------- |
| Schemdraw 反相  | `schemdraw-inverting-show.svg`     | `schemdraw-inverting-hide.svg`     | `schemdraw-inverting-show.png` / `...-hide.png` |
| Schemdraw 同相  | `schemdraw-noninverting-show.svg`  | `schemdraw-noninverting-hide.svg`  | `schemdraw-noninverting-show.png`               |
| CircuiTikZ 反相 | `circuitikz-inverting-show.svg`    | `circuitikz-inverting-hide.svg`    | `circuitikz-inverting-show.png`                 |
| CircuiTikZ 同相 | `circuitikz-noninverting-show.svg` | `circuitikz-noninverting-hide.svg` | `circuitikz-noninverting-show.png`              |

截图由 Chromium 实际打开 SVG 后采集。show 图可见运放 `+`/`−`、反馈网络、OUT、VCC/VEE 与参考地图例；hide 图隐藏 VCC/VEE 引线并显示 “Supply pins hidden (connections retained in IR)” 注解。

## 独立回读

`readback-opamp.mjs` 从实际 SVG 提取：

- Schemdraw：输入网标坐标与 `r=2.7` 端子圆点/符号短路径；用可见 `+`/`−` 形状把上/下输入映射到 `IN_MINUS`/`IN_PLUS`。
- CircuiTikZ：文本元素的 `matrix` 变换坐标与显式 `+`/`−` 文本，把上/下输入映射到 `IN_PLUS`/`IN_MINUS`。
- 两者都按行/左右提取 RIN/RF/RG 的端子 1/2 与网标。仿真参考只取唯一的 SPICE 节点 0 文字图例，不从 `GND` 网名推定。八份历史 show/hide 回执复算完全一致；[回归](../../../scripts/readback-opamp-legend.test.mjs)另覆盖图例改指 `VOUT`、缺失、重复及无效图例，未改历史 SVG。

`verify-opamp-readback.mjs` 把回读分组与固定 IR 的 `compareTerminalReadback` 比较。四个 show 产物均 `matches: true`，无缺/多端子或分组：

| 产物                 | 回读摘要    | 核验                                               |
| -------------------- | ----------- | -------------------------------------------------- |
| Schemdraw 反相 show  | `f364f132…` | `schemdraw-inverting-show.verify.json` matches     |
| Schemdraw 同相 show  | `03666d15…` | `schemdraw-noninverting-show.verify.json` matches  |
| CircuiTikZ 反相 show | `84f6b551…` | `circuitikz-inverting-show.verify.json` matches    |
| CircuiTikZ 同相 show | `143672b0…` | `circuitikz-noninverting-show.verify.json` matches |

复现命令（在仓库根目录）：

```sh
node docs/evidence/opamp-backends/readback-opamp.mjs schemdraw docs/evidence/opamp-backends/schemdraw-inverting-show.svg
node docs/evidence/opamp-backends/verify-opamp-readback.mjs tests/fixtures/opamp-inverting.ir.json docs/evidence/opamp-backends/schemdraw-inverting-show.readback.json
```

## 供电显示/隐藏对照

`hidden-check.json` 由 `check-opamp-hidden.mjs` 生成，核对四个组合：

- show/hide 的 `topology_fingerprint` 完全相同（反相 `9505b7eb…`，同相 `b9020a7c…`）；
- hide 的报告仍保留 `V_PLUS=VCC`、`V_MINUS=VEE` 与信号端子映射；
- hide 源码包含 “Supply pins hidden” 注解且不包含 VCC/VEE 引线；
- hide SVG 的独立回读只有可见信号端子，不把隐藏供电当作图中连接（`hidden_power: true`）。

## 边界

- 只覆盖两个固定运放夹具与隔离目录/venv 的直接执行；不是 Host `render_execute` 受信 runner，也不含标准图元认证、其他器件、真实图片或 Windows/用户 profile。
- 回读依赖可见 `+`/`−` 标记与网标/坐标；不把隐藏供电的缺失解释为断路，IR/报告保留供电映射。
- 源码/产物只对应本目录固定字节；重新生成会变化。
