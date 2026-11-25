# 特殊器件的内置 SVG 预览（部分证据）

本目录记录 SN74HC00N、LM393P、ADS8681W 在插件内置 SVG 渲染器中的预览与供电/上拉策略指纹。它是浏览器与策略层的补充证据，**不是**机械后端产物，也不是独立端子回读；T08/T09/T10 仍为 `NOT_IMPLEMENTED`。

## 输入与设置

- 夹具：`tests/fixtures/sn74hc00n-quad.ir.json`、`lm393p-pullups.ir.json`、`ads8681w-domains.ir.json`。
- 渲染：`renderSchematic(ir, { backend: 'svg', preset: 'default', powerPresentation: { diagram_context: 'engineering_schematic', user_settings: { supply_pins, external_pullups: 'show', reference_voltage_pins: 'show' } } })`。
- 生成摘要：`summary.json`（每个夹具的 show/hide 状态、字节数、拓扑指纹、文本标签）。

## 观察

| 夹具      | 结果                                                                                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SN74HC00N | 4 个 NAND 单元与 14 个编号端子；U1 共享供电单元（14 VCC / 7 GND）；show/hide 的拓扑指纹均为 `f8259f7c…`，SVG 文本标签相同；hide 仅改变共享供电显示/注解，不改变网络                         |
| LM393P    | 两个比较器单元（3/2/1、5/6/7 引脚），U1 共享供电 `VCC_IC`/`GND` 与外部上拉 `V_PULLUP` 分离；R1/R2 保留在图中；show/hide 指纹均为 `ce2120d4…`                                                |
| ADS8681W  | 16 个编号端子按 analog/digital/power 域分组；AGND/REFGND/DVDD 等标签可见；hide 在 engineering 上下文返回 `RENDER_UNSUPPORTED`，符合“不得隐藏工程图供电/基准”的约束；show 指纹为 `ded8fe19…` |

内置 SVG 截图：`sn74hc00-show.png`、`sn74hc00-hide.png`、`lm393-show.png`、`ads8681w-show.png`，均由 Chromium 实际打开对应 SVG 采集。

## 边界

- 这些是内置 SVG 预览，不是 Schemdraw/CircuiTikZ 机械后端产物；机械后端目前不支持这些特殊器件，未做独立端子回读。
- 因此本目录不能把 T08/T09/T10 标为通过；它只补强浏览器可见性、供电/上拉分离与 show/hide 指纹不变。
- 未含标准图元认证、真实图片或其他器件。
