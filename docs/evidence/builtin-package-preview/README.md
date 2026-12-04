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

[SN74HC00N](readback-sn74hc00.mjs)、[LM393P](readback-lm393.mjs) 和 [ADS8681W](readback-ads8681w.mjs) 的历史回读脚本从 SVG 文本坐标提取端子分组，但其中的 `referenceGround` 是按固定网名补入的，不是图中观察。历史 SVG 没有节点 0 图例。[当前验证命令](verify-package-readback.mjs)绑定 SVG 摘要，只比较提供的端子分组，不判断参考地，输出 `reference_ground: not-evaluated`。比较前仍校验原 IR：可以不声明仿真参考，但非法的 `spice_ground` 字段不能因忽略参考证据而通过检查。这不认证回读来源或物理接地。

| 产物           | 回读摘要    | 结果                                                         |
| -------------- | ----------- | ------------------------------------------------------------ |
| SN74HC00N show | `bde92d15…` | `matches: true`（14 端子/11 网络）                           |
| SN74HC00N hide | `288a9f59…` | `matches: true`（共享供电仍保留在图中；策略指纹不变）        |
| LM393P show    | `ae6873f7…` | `matches: true`（12 端子/9 网络；VCC_IC 与 V_PULLUP 独立）   |
| ADS8681W show  | `c4cc68bd…` | `matches: true`（仅端子分组，16 端子/15 网络；未观察节点 0） |

ADS8681W 回读从同一次读取的 SVG 字节计算摘要并提取固定列的数字脚号；每个脚号只出现一次，必须在对应固定域行与列显示正确的完整功能标题，每处网标另须在指定坐标有唯一文字。例如 3 脚标题 `REFGND` 与同列网标 `AGND` 分别核对，不能相互替换；把成对标题和网标换列、或把 `reference` 域标题写为 `digital`，即使端子对网名完全一致也不发回执。这里只比对冻结产物，不能拿 [S01793／AD573 示例](../../SYMBOL-AUDIT.md#adc-s01793转换功能不是-ads8681w-端子定义)推断 ADS8681W 引脚。注释、`defs` 和 `data-net` 不作为端子证据，重复、缺失或偏离该布局的标签不会生成回执。它只支持这份归档的字面 SVG 语法，不解释一般 SVG 的样式、变换或视觉可读性。LM393P 回读同样按同一份字节计算摘要，并用各单元、共享供电及电阻标题定位固定文字槽；不任选重叠文字，不拿其他行的标签补缺。两个单元的 `+`／`−`、`OC` 及 R1/R2 的标题行和 `4.7 kΩ` 只按归档的字面位置核验；交换极性标记、改写 `OC`、互换电阻标题或改变上拉值时，不会因网标没变就生成回执。这不是输出级电气测量，也不把字面 `OC` 等同于 [S01801 原页标记](../../SYMBOL-AUDIT.md#比较器-s01800s01801功能图元不是-lm393p-封装)。改变实际显示的 `VCC_IC` 为 `V_PULLUP` 后，新读数反映合并，端子分组核对因此不通过。这里不验证比较器标准符号、电源规格或输出电气行为。

`nand-evidence-inspection` 独立复核 SN74HC00N 的两份归档均保留 14 个端子和相同的 11 个分组；不能从分组确认每一脚的网名（整体改名可保持分组）。两份 PNG 摘要相同，SVG 除描述文本外结构相同，故不可把 hide 算成一份不同的可见供电图；两份仍显示独立共享供电。归档 `summary.json` 的两个 NAND `bytes` 值实际为文本长度（6843／6934），UTF-8 文件长度是 6847／6938 字节；旧摘要保留，不用于验证文件长度。复核也发现旧提取器会接受错行输出、画布外供电标签或重复网标，且提取和摘要各读一次。旧的完整坐标修订未通过归档正例并已撤回。本次单独验证了字节和文字来源：仅从一次读取的有效 UTF-8 字节（上限 256 KiB）提取标签并计算摘要；将唯一输出网标藏入嵌套定义、未实例化的 `<symbol>`、注释或 CDATA 均不再生成回执，两份历史回执完整复算相同。回读现另用 A–D 和共享供电标题定位固定文字槽：端子编号和网标必须各占唯一位置，右侧网标比脚号基线低 9 个 SVG 用户单位，供电网标比标题低 12 个单位；被选取的文字须在冻结样本高度内。回归拒绝错行、同位重复、移出画布和缺供电标题；原位置改名可能改变实读分组，也可能只改网名而保留分组；不读取 `data-net` 作证。另核每个输出行的唯一弧形门体、半径 6 白填充非圆与从其外缘到端子的引线：两份归档的轴上接点均为 x=375、387。删除、移位、重复非圆，藏于定义／描述或使引线与圆脱开时，即使网名完好也不发回执。[S01467／S01579 原页](../../SYMBOL-AUDIT.md#与非门-s01579非圆不是独立端子)允许穿圆的规则不因此改变；这里只锁定冻结候选的接法，未做一般图形解析或证明供电显隐、物理连通。

历史 `*.verify.json` 保留原始字节；新版回执明确缩小核验范围，不覆盖旧档。验证器只接受此归档的 `schematic-label-observations/1.0` 分组封套：四字段为 `schema_version`、`artifact_sha256`、`groups`、`hidden_power`。`hidden_power` 只校验是布尔值，不当成从图面确认的供电显隐。缺版本、其他回执格式或额外放行声明按无效拒绝；画面与分组证据的来源仍不由摘要认证。复现命令：

```sh
vp exec node docs/evidence/builtin-package-preview/verify-package-readback.mjs tests/fixtures/sn74hc00n-quad.ir.json docs/evidence/builtin-package-preview/sn74hc00-show.readback.json docs/evidence/builtin-package-preview/sn74hc00-show.svg
vp exec node docs/evidence/builtin-package-preview/readback-sn74hc00.mjs docs/evidence/builtin-package-preview/sn74hc00-show.svg --check-names
vp exec node --test scripts/package-archive-readback.test.mjs
```

给任一[固定回读器](readback-sn74hc00.mjs)的 SVG 路径后附 `--check-names`，可把实读文本逐脚比对该器件固定的本地 IR，不使用调用方另传的映射。命令从同一次有界读取的原始字节验证固定 IR 的 SHA-256，摘要不符则在解析前拒绝；回执同时记录 SVG 摘要与固定 IR 的相对路径／摘要。即使只重排 JSON 空白也不默认为同一个归档基准。Git 检出时用[夹具规则](../../../tests/fixtures/.gitattributes)保留固定 IR 的 LF，用[本目录规则](.gitattributes)保留历史 SVG 原字节。这是与分组回读不同的 `fixed-package-name-check/1.0` 回执：四份历史 SVG 分别通过 14、14、12、16 个槽位；把某一组的文字整体改名后，分组照常匹配，逐脚网名核对返回退出码 2 与不匹配的端子。旧格式和归档字节不变。仍不认证物理连通、参考地、供电显隐或标准图元。

三个固定封装回读器共用文字准入检查：第 183 轮独立复核指出，把网标原样移进 `<desc>` 仍会被旧读取器计入。现在绘图文字须属于单一正尺寸根 SVG 或其绘图分组，锚点须在根框内；嵌套画布、非绘图祖先、局部重绑命名空间均拒绝。未实例化定义的几何及显隐属性不作证，但其中的样式表也可能影响绘图文字，因此在剥离定义之前就拒绝任何样式表。普通绘图中的变换、隐藏、裁切或行内样式仍拒绝，不求值 CSS 或保证字形未被裁切。四份历史回执复算一致。

## 边界

- 仅内置 SVG；Schemdraw/CircuiTikZ 机械后端目前不支持这些特殊器件，未执行机械源码，也没有机械产物回读。
- 仅固定夹具；未含标准图元认证、真实图片、其他封装或 Windows/用户 profile。
- ADS8681W 的 hide 在 engineering 上下文按策略拒绝；这不是错误，也不表示供电域被移除。
- 源码/产物只对应本目录固定字节；重新生成会变化。
