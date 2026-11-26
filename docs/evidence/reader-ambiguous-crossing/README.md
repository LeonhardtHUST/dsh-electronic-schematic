# 真实 Reader 部分证据：模糊交叉（合成图）

本目录保存一次带模糊的裸 X 交叉图片的 Reader 结果。模型保留了 `ambiguous` 交点并链接不确定性，没有输出断言式网表；**但输入是合成的模糊截图，不是 T07 要求的低清照片**，所以 T07 仍为 `BLOCKED`。

## 输入与调用

- 输入：[input.png](input.png)，1,280×813 的合成 PNG，两条线在中心交叉，无圆点/弧桥，图像做了轻微高斯模糊；SHA-256 `7817f59c0af6a9a5636286225ac048006be8a3a36d9118b1c7a1918c24e00d5b`。
- 调用：聊天命令 `/schematic {"action":"reader","prompt":"Read this low-quality crossing image. If the junction dot or bridge is not discernible, keep the crossing ambiguous and do not output an assertive netlist. Return only the provisional schematic IR.","options":{"maxImages":1}}`。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `low`；作业 `40b31788-4e8f-4c8a-9372-48faf8a43e5f`，约 5 分 47 秒，`completed`。

## 结果

- IR 无器件、2 个线网标签；`observations.crossings` 只有 `X1`：`geometry=X`、`dot=absent`、`bridge=absent`、`resolution=ambiguous`，附像素列剖面证据与 0.55 置信度。
- `uncertainties` 包含 `X1` 的连接疑问；没有把交叉猜成连接或断开。
- `verify.json` 记录 schema 通过、交叉字段、链接 uncertainty、`exportSpice` 以 `unresolved crossings: X1` 拒绝；空 IR 也不能进入渲染器。
- 复跑：`vp exec node docs/evidence/reader-ambiguous-crossing/verify.mjs`。

## 边界

- 合成模糊图，不是相机照片；没有真实的低清、反光、压缩或局部遮挡噪声。
- 未做人工复核/确认、未做安装后重绘；Reader 仍继承父会话工具，未验证最小权限。
- 因此本目录只支持“Reader 能把裸 X 保留为 ambiguous”的部分结论，T07 仍为 `BLOCKED`。
