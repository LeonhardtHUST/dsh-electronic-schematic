# 固定语法：文本生成原理图预览和候选源码

[本地命令](../scripts/draw-passive-text.mjs)接收一份显式电路描述，直接生成 `schematic-ir/1.0`，再交给原有渲染器。本地命令无需模型、Host 或外部渲染器；DSH Host 的 `draw_text` 同样使用这个解析器。工作台也提供相同入口；三者都不是自然语言识别。

```sh
vp exec node scripts/draw-passive-text.mjs tests/fixtures/rlc-series-parallel.txt svg
vp exec node scripts/draw-passive-text.mjs tests/fixtures/rlc-series-parallel.txt circuitikz
vp exec node scripts/draw-passive-text.mjs tests/fixtures/rlc-series-parallel.txt schemdraw
```

[固定文本样例](../tests/fixtures/rlc-series-parallel.txt)首三行依序为格式版本 `schematic-passive/1`、`circuit <名称>`、`ref <参考网>`。之后逐行填写 `<位号> <端子1网名> <端子2网名> <数值> <单位>`。R/L/C/V 的单位分别是 `Ohm`、`H`、`F`、`V`；如 `10 mH` 写成 `0.01 H`。位号、网名与单位区分大小写；直流电压的端子 1/2 对应正/负参考方向，电压可为负。只合并完全相同的网名，不推断接线、地或缺失值。每个声明网络至少连接两个端子，唯一参考网必须实际使用。输入限 16 KiB、64 个器件；非法值、缺项、重复位号、额外指令和未知后端拒绝整份输出。

输出 JSON 包含可再次输入工作台的 `ir` 与 `render` 结果。SVG 为内置按网标排列的预览；两种机械源码为可编辑候选，标为 `not-executed`，不编译、不生成外部后端产物，也不执行 SPICE。`born-digital` 表示明确文本声明，不证明电路物理正确或图元标准合规。固定样例的三个网络和八个端子与既有 RLC 夹具一致；三种输出的同一 IR 拓扑指纹一致（本机三次 CLI 回执均为 `aa9f3d33f00b818c3765bcf384bb26564817774a403a2c08364b7a2a120dd883`）。参考节点保存在 IR 与机械源图例，内置预览只显示网标。

`vp exec node --test scripts/draw-passive-text.test.mjs` 比对人工录入的端子等价类、极性和数值，并检查两份源文本以及失败输入。

## DSH 命令与激活后的工具

```text
/schematic {"action":"draw_text","options":{"text":"schematic-passive/1\ncircuit RC\nref GND\nV1 VIN GND 10 V\nR1 VIN GND 100 Ohm","backend":"circuitikz"}}
```

`schematic` 重工具接受同一 JSON 请求；不会注册额外常驻工具。`text`、`backend` 是唯二选项；缺省使用内置 SVG，显式后端可选 `svg`、`circuitikz` 或 `schemdraw`。此入口固定 `default` 绘图候选样式，不读取已保存的渲染偏好；其他风格需对返回的 `data.ir` 另行调用 `render`。不接收附件、整份 IR、模型提示词或执行参数。返回 `data.ir`、预览 SVG 及所选后端的候选源码，所有结果仍是未执行。命令本身不会写入项目或工作台。

`vp exec node scripts/probe-dsh-agent-loop.mjs --text-authoring` 在 DSH rc.5 的真实命令运行时和原生工具执行器上回放同一固定 RLC 请求；两路 IR、SVG、源码与报告完全相同（不含单次作业身份），普通轮次仍无重工具或提示。假适配器只发出固定工具调用，命令本身没有触发模型；不代表自然语言生成、最新归档安装、已连接的 Web 工作台或外部后端执行。

## 隔离 Host 的真实自然语言冒烟

[真实模型回读](evidence/rc5-live-text-go/README.md)覆盖中文 RLC 需求触发自动激活、`draw_text` 成功、两种候选源码回执及停用后轻工具恢复。另保留一次无效文本拒绝。仅有脱敏转录，未归档原始图源，未编译或运行后端。

## 工作台

展开「从结构化文本画图」，填写或插入 RC 示例，再选择「预览与源码」。工作台向同一个 Host 发出无附件的 `draw_text`，在结果区提供预览、生成的 IR 下载及所选候选源码。预览和下载均保留原编辑器内容；编辑器非空时须再确认替换，也可取消。换会话清除文本和旧结果；修改文本、输出选项或编辑器会使旧预览失效。Client 回放覆盖确认/取消替换、过大输入、错误、延迟回执和下载入口；[在 rc.5 官方安装的候选包](evidence/installed-text-authoring/README.md)上已复跑 Client 与原生命令/工具，另在[已认证的真实页面](evidence/workbench-live-text/README.md)用固定 RLC 验证内置 SVG 解码、TeX/Python 与 IR 下载、空稿显式采用及 Host 校验；非空稿的取消及无效输入都不改稿。未运行生成的源码，也未使用自然语言。
