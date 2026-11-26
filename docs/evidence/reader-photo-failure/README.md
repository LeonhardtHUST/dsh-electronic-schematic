# 真实照片 Reader 失败：低清交叉裁片

本目录记录一次真实低清照片裁片的 Reader 失败。输入来自 Wikimedia Commons 的公共领域手绘电路照片，裁出无圆点/弧桥的交叉区域；Reader 返回的 IR 被 Host 生命周期校验拒绝，T07 仍为 `BLOCKED`。

## 来源与输入

- 原图：[Dans knife switch circuit](https://commons.wikimedia.org/wiki/File:Dans_knife_switch_circuit.jpg)，作者 OJW，Public domain（PD-self）；本次只使用裁片，不复制原图。
- 裁片：[input.png](input.png)，500×350，真实照片的低清交叉区域；保留虚线/实线交叉，无圆点或弧桥。裁片由 Chromium 从原图截取，未做合成绘制。

## 调用与结果

- 调用：`/schematic {"action":"reader","prompt":"This is a low-resolution crop of a real hand-drawn circuit photo. If the crossing has no discernible junction dot or bridge, keep it ambiguous and do not output an assertive netlist. Record only what is visibly supported. Return one provisional schematic IR JSON only.","options":{"maxImages":1}}`。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `low`。
- Host 结果：`READER_INVALID_IR`，没有 `data.ir`；生命周期错误为 `crossing x2: declared ambiguous conflicts with evidence (connected)`。
- 这说明模型把交叉标为 ambiguous，但同一交叉证据写成 connected，IR 自相矛盾；Host fail-closed，不输出断言式网表。

## 结论

- 真实照片路径已经走到 IR 校验，但未得到可校验的 ambiguous IR；T07 仍 `BLOCKED`。
- 合成模糊图的 ambiguous 部分证据仍在 [上一目录](../reader-ambiguous-crossing/README.md)，不能替代真实照片成功。
- 未保存模型原始正文；只保存 Host 错误与自相矛盾字段，避免把未校验内容当证据。
