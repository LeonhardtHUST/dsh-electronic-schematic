# 真实 Reader 失败：混合标准图

本目录记录一次真实混合标准夹具图片的 Reader 尝试。模型/Reader 没有返回可校验的 IR，Host 以 `READER_INVALID_IR` 拒绝；因此 T03 仍为 `BLOCKED`。

## 输入与调用

- 输入：[input.png](input.png)，由 `tests/fixtures/mixed-gates.ir.json` 的 Default 内置 SVG 截图得到；混合器件为 U1 AND（IEEE 候选）、U2 OR（IEC/GB/T 候选）、R1（GB/T）。
- 调用：`/schematic {"action":"reader","prompt":"Read this mixed-standard logic schematic image. Record each device's symbol-family candidates from visible geometry only; do not force a single standard. Return only the provisional schematic IR.","options":{"maxImages":1}}`。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `low`。
- 结果：`{"ok":false,"error":{"code":"READER_INVALID_IR","message":"Reader output could not be analyzed: IR schema or topology check failed"}}`，没有 `data.ir`。

## 结论

- 这次真实 Reader 没有生成可用的混合标准 IR，也没有进入 Default/GB-T 重绘；T03 保持 `BLOCKED`。
- 失败原因在 Reader 输出 schema/topology 边界，不能从本证据判断是模型识别问题还是 IR 组装问题；没有把失败重试结果覆盖成通过。
- 没有保留模型原始输出正文；只保存 Host 错误 envelope，避免把未校验内容当作证据。
