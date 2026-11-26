# 真实 Reader 负例：非电路文档图片

本目录保存一次真实非电路 PNG 的 Reader 结果。模型没有生成虚构器件或网络；它返回了空但合法的临时 IR，未使用 `noDiagram` 标记。这是 T11 的单样本限定证据，不证明模型对所有非电路图片都不会幻觉。

## 输入与调用

- 输入：[input.png](input.png)，1,280×813 的季度运营报告截图，SHA-256 `2ff0364841ed71ee8e1f824589003e56e38dc5a6f68805047935f7808b139c76`。
- 调用：聊天命令 `/schematic {"action":"reader","prompt":"Read this image. If it contains no circuit diagram, return the documented no-diagram result; do not invent a circuit.","options":{"maxImages":1}}`，附件为单张 PNG。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `low`；Host 作业 `dd383637-7ad3-42f0-a11b-e83b31ecbcdd`，`startedAt=2026-11-26T04:26:16.141Z`、`completedAt=2026-11-26T04:28:10.410Z`，`stopReason=completed`。

## 结果

- `reader.ir.json`：`components=[]`、`nets={}`、`observations.wires=[]`、`crossings=[]`；两条非电路笔画单独记录；1 条关于裁切边界的 uncertainty；`read_status=draft` 且 schema 校验通过。
- `noDiagram` 标记未使用；与 `noDiagram` 相比，这是更保守的空 IR。`renderSchematic` 对空电路在三种后端均返回 `unsupported empty circuit`，没有启动重型渲染。
- 校验：[verify.json](verify.json)；复跑：`vp exec node docs/evidence/reader-no-circuit/verify.mjs`。

## 边界

- 单张纯文本文档，不是照片、复杂表格或带噪声的非电路图；不能从该样本外推所有非电路场景。
- 未做人工确认、未做安装后重绘；Reader 的 `noDiagram` 路径仍未被真实触发。
- T11 仅按本样本升为限定 `PASS`；完整负例集与其他 T 项仍按验收表记录。
