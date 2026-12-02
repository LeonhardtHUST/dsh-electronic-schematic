# rc.5 真实模型自然语言绘图冒烟

复用[隔离 headless](../t16-rc5-isolated-go/README.md)的安装包与官方 Host 服务补丁，在新会话固定 `activation: auto`，使用已获授权的 `dsh-opencode-go / deepseek-v4.1-flash / max`。未启动 Web 或操作 ego。本次只请求生成预览和候选源码，不执行仿真或编译。

输入为中文自然语言：指定标题 `RLC_SERIES_PARALLEL`，V1 直流 10 V（VIN→GND），R1 100 Ω（VIN→VOUT），L1 10 mH 与 C1 100 nF 各接 VOUT→GND，GND 为参考。没有传入结构化文本、IR、图片或已有源码。

[脱敏转录](receipt.json)来自先前的 Host 回读：真实模型触发 `draw_text`，收到成功 SVG 预览回执；另一次文本调用被 `PASSIVE_TEXT_UNSUPPORTED` 拒绝，随后两次 `render` 分别成功返回 CircuiTikZ 与 Schemdraw 候选。七次 settled attempt 均匹配指定路由，前六次观察到重工具，模型调用 `schematic_deactivate` 后，末步只剩两个轻工具。这个多步绘图作业不计入 T16 普通轮。

运用原始结果的临时核对中，三份产物与仓库渲染器的复算结果一致，器件值和端子组与固定夹具一致。归档时将 `document_id` 误当会话内部标识改名，改变了 SVG 标题，故未写出产物；随后日志读取未获工具批准，停止访问，不补造原件。当前仅交付成功/失败分类及请求头的转录；字节数是 JSON 回执文本长度，不是文件大小。`vp exec node docs/evidence/rc5-live-text-go/verify.mjs` 只核对转录内部一致性，不复验模型、日志、原始图源、机械产物或最终 provider wire。
