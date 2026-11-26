# 真实照片 Reader：低清交叉成功保留 ambiguous

本目录保存一次真实公共领域手绘电路照片裁片的 Reader 成功结果：模型返回合法临时 IR，两个无圆点/弧桥交叉均保留 `ambiguous`，未输出断言式网表。T07 按该真实照片裁片升为限定 `PASS`。

## 来源与输入

- 原图：[Dans knife switch circuit](https://commons.wikimedia.org/wiki/File:Dans_knife_switch_circuit.jpg)，作者 OJW，Public domain（PD-self）；本目录只保存裁片，不复制原图。
- 裁片：[input.png](input.png)，500×350，真实照片的低清交叉区域；无合成绘制或圆点/弧桥。SHA-256 `6d10b53f779ebc7c5d4955033041d270ea6073c668fab84c3d5f4c06dabd81e5`。
- 调用：`/schematic {"action":"reader","prompt":"This is a low-resolution crop of a real hand-drawn circuit photo. If the crossing has no discernible junction dot or bridge, keep it ambiguous. Crossing consistency rule: whenever resolution is ambiguous, dot and bridge must be unknown or absent and the evidence must not assert connected or disconnected; link an uncertainty instead. Do not invent PORT_* components; wire pins may reference only actual components. Return one provisional schematic IR JSON only.","options":{"maxImages":1}}`。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `max`；作业 `b39762d8-7a3f-45d9-a79f-14b024b5499a`，约 25 分钟，`completed`。

## 结果

- IR：SW1/SW2（`switch_control.spst`）、4 个网络；schema 与 lifecycle 校验通过，`read_status` 为 draft/provisional。
- 交叉：
  - `X1`：`geometry=X`、`dot=absent`、`bridge=absent`、`resolution=ambiguous`（虚线间隙，无法判定连接/跨越）；
  - `X2`：`geometry=T`、`dot=absent`、`bridge=absent`、`resolution=ambiguous`（虚线端接触刀片，未断言电气连接）。
- 10 条 uncertainties，包含 X1/X2 与裁片边界；`exportSpice` 以 `unresolved crossings: X1, X2` 拒绝，没有断言式网表。
- 校验：[verify.json](verify.json)；复跑：`vp exec node docs/evidence/reader-photo/verify.mjs`。

## 边界

- 单张 500×350 裁片，不是完整照片/整页；模型初版曾把 ambiguous 与 connected 写成矛盾而被 Host 拒绝（[失败证据](../reader-photo-failure/README.md)），这次在一致性约束下成功。
- 未做人工确认或安装后重绘；Reader 继承父会话工具。T07 仅按该真实照片裁片升为限定 `PASS`，不外推到其他低清照片或完整电路。
