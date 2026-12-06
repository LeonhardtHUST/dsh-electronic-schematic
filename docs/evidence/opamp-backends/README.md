# 运放双后端真实执行与独立回读

本目录记录反相/同相运放夹具在真实 Schemdraw 与 CircuiTikZ 中的执行、SVG 打开、独立端子回读，以及供电显示/隐藏的对照。它支持 T02 的固定夹具限定验收；不代表 Host 受信 runner、标准图元认证或其他器件通过。

## 输入与工具

- 夹具：`tests/fixtures/opamp-inverting.ir.json`、`opamp-noninverting.ir.json`。
- Schemdraw `0.23`（Python `3.14.7`，隔离 venv）；TeX Live 2023 / pdfTeX `3.141592653-2.6-1.40.25` + `dvisvgm 3.2.1`。
- 源码生成：`renderSchematic(ir, { backend, preset:'default', powerPresentation:{ diagram_context:'analog_analysis', user_settings:{ supply_pins, hidden_power_annotation:'show' } } })`，分别生成 show/hide 源码。2026-12-06 用当前渲染器重新生成四个 show 源码（两夹具 × 两后端），与归档逐字节相同；[回归](../../../tests/render/opamp-source-repro.test.js)锁定该对应关系。另把两后端（CircuitikZ／Schemdraw）四个 show/hide 源码在 `bwrap` 隔离中重新执行/编译，**八个归档 SVG 均逐字节复现**；命令、退出码与日志见 [repro-2026-12-06.json](repro-2026-12-06.json) 与 [repro-logs/](repro-logs/)。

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
- 两者都按行/左右提取 RIN/RF/RG 的端子 1/2 与网标。运放输出侧必须恰有一个夹具网标；位置决定 `OUT`，不搜索预期的 `VOUT` 字样来选标签。将输出网标改成 `VIN` 时，读数如实保留 `VIN`，随后与固定 IR 比较失败；缺失、重复或冲突的输出网标不出具回执。仿真参考只取唯一的 SPICE 节点 0 文字图例，不从 `GND` 网名推定。八份历史 show/hide 回执复算完全一致；[回归](../../../scripts/readback-opamp-legend.test.mjs)另覆盖图例改指 `VOUT`、缺失、重复及无效图例。固定归档的回读不把 XML 注释或 `<defs>` 中的定义当作显示。拒绝组镜像、路径变换等不受支持的变换；CircuiTikZ 只接受文本纯平移，并把文本本地 `x/y` 加入以 U1 文本原点为基准的行位置；Schemdraw 检查网标的单个 `tspan` 与父文本坐标一致。转移输出标签而保持文字不变，不能继续用变换前的位置取得回执。Schemdraw 的 `+` 还必须有横笔和同中心的竖笔，`−` 必须是另一行的横笔；删除、平移或复制 `+` 的横笔均拒绝。`0.001` SVG 用户单位容差只涵盖这批归档的小数舍入。读取路径或 stdin（`-`）时均限 256 KiB，必须为有效 UTF-8；即使非法字节只出现在可见标签之外，也不生成有损文本的回执。恰好上限的合法样本和超限一字节的拒绝均有本地回归。以上是固定版式检查，不解析 CSS 和 `<use>`，摘要仍覆盖完整 SVG。未改历史 SVG。

[验证命令](verify-opamp-readback.mjs)先核对产物摘要，再查 U1 端子标签、供电显隐声明、分组与节点 0 图例是否互相一致；即使分组和 SVG 摘要不变，自相矛盾的回执也不通过。随后将提供的分组与固定 IR 比较。只含电阻脚的组未储存网名，不凭此检查给该组补名，也不从 SVG 重新提取标签。四个 show 产物均 `matches: true`，无缺／多端子或分组；hide 产物与**完整** IR 比较时预期报告两个供电端不可见，而不是报告电气断开。摘要校验不认证回读者或产物来源。

| 产物                 | 回读摘要    | 核验                                               |
| -------------------- | ----------- | -------------------------------------------------- |
| Schemdraw 反相 show  | `f364f132…` | `schemdraw-inverting-show.verify.json` matches     |
| Schemdraw 同相 show  | `03666d15…` | `schemdraw-noninverting-show.verify.json` matches  |
| CircuiTikZ 反相 show | `84f6b551…` | `circuitikz-inverting-show.verify.json` matches    |
| CircuiTikZ 同相 show | `143672b0…` | `circuitikz-noninverting-show.verify.json` matches |

复现命令（在仓库根目录）：

```sh
vp exec node docs/evidence/opamp-backends/readback-opamp.mjs schemdraw docs/evidence/opamp-backends/schemdraw-inverting-show.svg
vp exec node docs/evidence/opamp-backends/verify-opamp-readback.mjs tests/fixtures/opamp-inverting.ir.json docs/evidence/opamp-backends/schemdraw-inverting-show.readback.json docs/evidence/opamp-backends/schemdraw-inverting-show.svg
vp exec node docs/evidence/opamp-backends/check-opamp-hidden.mjs
vp exec node --test scripts/readback-opamp-legend.test.mjs
```

## 供电显示/隐藏对照

[供电对照回执](hidden-check.json)可由[脚本](check-opamp-hidden.mjs)复算。仅生成并检查候选源码与报告，不执行外部绘图。四个组合：

- show/hide 的 `topology_fingerprint` 完全相同（反相 `9505b7eb…`，同相 `b9020a7c…`）；
- hide 的报告仍保留 `V_PLUS=VCC`、`V_MINUS=VEE` 与信号端子映射；
- hide 源码包含 “Supply pins hidden” 注解且不包含 VCC/VEE 引线；
- 固定 show 归档须各有一个上、下供电网标；固定 hide 归档须两者均不显示，并有且仅有一条声明供电连接保留在 IR 的注记，才输出 `hidden_power: true`。移除单个网标、重复网标、移除或重复注记，以及 show 上误加 hide 注记均拒绝回执。该规则只约束这八份冻结夹具，不限定其他图纸的合法供电画法。

## 边界

- 只覆盖两个固定运放夹具与隔离目录/venv 的直接执行；不是 Host `render_execute` 受信 runner，也不含标准图元认证、其他器件、真实图片或 Windows/用户 profile。
- 回读依赖可见 `+`/`−` 标记与网标/坐标；不把隐藏供电的缺失解释为断路，IR/报告保留供电映射。
- 源码/产物只对应本目录固定字节；重新生成会变化。
