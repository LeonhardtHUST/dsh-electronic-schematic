# 运放双后端真实执行（部分证据）

本目录记录第 84 轮补充：把反相/同相运放夹具接入已安装的 Schemdraw 与 CircuiTikZ 真实后端，实际生成 SVG 并在 Chromium 打开。它证明两个后端能渲染运放夹具、极性/反馈/供电显隐可见；**尚缺运放端子的独立回读**，因此 T02 仍为 `NOT_IMPLEMENTED`，本目录不构成 T02 通过证据。

## 输入与工具

- 夹具：`tests/fixtures/opamp-inverting.ir.json`、`opamp-noninverting.ir.json`。
- Schemdraw `0.23`（Python `3.14.7`，隔离 venv）；TeX Live 2023 / pdfTeX `3.141592653-2.6-1.40.25` + `dvisvgm 3.2.1`。
- 源码生成：`renderSchematic(ir, { backend, preset:'default', powerPresentation:{ diagram_context:'analog_analysis', user_settings:{ supply_pins, hidden_power_annotation:'show' } } })`，固定夹具与显隐两种设置。

## 观察

| 夹具 | 拓扑指纹（show/hide 相同）                                         | 观察                                                                                                         |
| ---- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| 反相 | `9505b7ebb2b0a3f504d45cf0f081a19b45620ba0089f9da2aab2484e75042182` | `IN−` 接 FB，`IN+` 接 GND，OUT=VOUT；show 时 VCC/VEE 可见，hide 时仅隐藏供电并保留 “Supply pins hidden” 注解 |
| 同相 | `b9020a7cd7d5a658c17b49e370e9e7695eed7c5bf66a714f7123a5fbbb44cd7a` | `IN+` 接 VIN，`IN−` 接 FB，OUT=VOUT；RG 从 FB 到 GND，RF 从 VOUT 到 FB；show/hide 同上                       |

- Schemdraw 实际 SVG：`schemdraw-*.svg`；截图：`schemdraw-inverting-show.png`、`schemdraw-inverting-hide.png`。
- CircuiTikZ 实际 SVG：`circuitikz-*.svg`；截图：`circuitikz-inverting-show.png`、`circuitikz-noninverting-show.png`。
- 两后端源码与 SVG 的 SHA-256 可由目录内文件复算；本轮未写回执/readback。

## 边界

- 只证明两个后端实际执行、运放极性/反馈/供电显隐在 SVG 中可见；未从 SVG 独立提取 9 个逻辑端子与 6 个网络，不能替代 T02 要求的独立产物回读。
- 未涉及浏览器交互式验证、真实机械后端授权、标准图元核验或其他器件。
- 源码/产物只对应本次固定夹具；重新生成会变化。
