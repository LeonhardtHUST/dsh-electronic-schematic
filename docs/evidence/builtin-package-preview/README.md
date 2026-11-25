# 特殊器件内置 SVG 执行与独立回读

本目录记录 SN74HC00N、LM393P、ADS8681W 在插件内置 SVG 渲染器中的浏览器预览、供电/上拉/多域策略指纹，以及从实际 SVG 提取端子的独立回读。它支持 T08/T09/T10 的**内置 SVG 限定**验收；机械后端尚未支持这些特殊器件，本目录不宣称机械后端通过。

## 输入与设置

- 夹具：`tests/fixtures/sn74hc00n-quad.ir.json`、`lm393p-pullups.ir.json`、`ads8681w-domains.ir.json`。
- 渲染：`renderSchematic(ir, { backend: 'svg', preset: 'default', powerPresentation: { diagram_context: 'engineering_schematic', user_settings: { supply_pins, external_pullups: 'show', reference_voltage_pins: 'show' } } })`。
- `summary.json` 记录 show/hide 的成功/拒绝、字节数、拓扑指纹与文本标签。

## 浏览器预览

| 夹具      | 观察                                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SN74HC00N | 4 个 NAND 单元、14 个编号端子、U1 共享供电（14 VCC / 7 GND）；show/hide 指纹均为 `f8259f7c…`                                                                          |
| LM393P    | 两个比较器单元、`VCC_IC` 与 `V_PULLUP` 分离、R1/R2 上拉保留；show/hide 指纹均为 `ce2120d4…`                                                                           |
| ADS8681W  | 16 个编号端子按 analog/digital/power/reference 域分组；AGND/REFGND/DVDD/DGND/AVDD/VREF 可见；engineering 上下文 hide 返回 `RENDER_UNSUPPORTED`，show 指纹 `ded8fe19…` |

截图由 Chromium 实际打开对应 SVG 采集：`sn74hc00-show.png`、`sn74hc00-hide.png`、`lm393-show.png`、`ads8681w-show.png`。

## 独立回读

`readback-sn74hc00.mjs`/`readback-lm393.mjs`/`readback-ads8681w.mjs` 从实际 SVG 的文本坐标与引脚/网标位置提取端子分组；`verify-package-readback.mjs` 与固定 IR 的 `compareTerminalReadback` 比较。

| 产物           | 回读摘要    | 结果                                                                      |
| -------------- | ----------- | ------------------------------------------------------------------------- |
| SN74HC00N show | `bde92d15…` | `matches: true`（14 端子/11 网络）                                        |
| SN74HC00N hide | `288a9f59…` | `matches: true`（共享供电仍保留在图中；策略指纹不变）                     |
| LM393P show    | `ae6873f7…` | `matches: true`（12 端子/9 网络；VCC_IC 与 V_PULLUP 独立）                |
| ADS8681W show  | `c4cc68bd…` | `matches: true`（16 端子/15 网络；仅 AGND 为参考地，DGND 不误标为参考地） |

对应核验输出在 `*.verify.json`。复现命令：

```sh
node docs/evidence/builtin-package-preview/readback-sn74hc00.mjs docs/evidence/builtin-package-preview/sn74hc00-show.svg
node docs/evidence/builtin-package-preview/verify-package-readback.mjs tests/fixtures/sn74hc00n-quad.ir.json docs/evidence/builtin-package-preview/sn74hc00-show.readback.json
```

## 边界

- 仅内置 SVG；Schemdraw/CircuiTikZ 机械后端目前不支持这些特殊器件，未执行机械源码，也没有机械产物回读。
- 仅固定夹具；未含标准图元认证、真实图片、其他封装或 Windows/用户 profile。
- ADS8681W 的 hide 在 engineering 上下文按策略拒绝；这不是错误，也不表示供电域被移除。
- 源码/产物只对应本目录固定字节；重新生成会变化。
