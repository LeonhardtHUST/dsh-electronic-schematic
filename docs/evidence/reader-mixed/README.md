# 真实 Reader：混合标准图到 Default/IEC 预览

本目录保存一次真实混合标准图片的 Reader 成功结果：图像包含 IEEE 形 AND、IEC 矩形 OR、GB/T 矩形电阻；Reader 返回合法临时 IR，逐器件保留多个标准候选，并可从 IR 生成 Default 预览和 IEC 覆盖预览。输入是合成的混合图，不是照片；T03 按此样本限定 `PASS`。

## 输入与调用

- 输入：[input.png](input.png)，由 `mixed-gates.ir.json` 用组件覆盖渲染：U1 AND `IEEE distinctive-shape`、U2 OR `IEC 60617:2026 DB rectangular`、R1 GB/T 矩形；SHA-256 `6562e086c3679b35b4578f3e44b726346995c03af7c5157b655807dcc4bffb05`。
- 调用：聊天命令 `/schematic {"action":"reader","prompt":"Read this mixed-standard logic schematic… Critical IR rules: observations.wires[].pins may reference only actual component ids and terminal keys… do not invent PORT_* … omit null power fields.","options":{"maxImages":1}}`。
- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / `low`；作业 `9c7af225-3573-49d8-8448-388480598be1`，约 3 分 18 秒，`completed`。

## 结果

- Reader IR 通过 schema 与 lifecycle；U1/U2/R1 的端子表与 `mixed-gates` 夹具完全一致，六网络一致。
- 逐器件候选：U1 `[IEEE, custom]`，U2 `[IEC, GB/T]`，R1 `[GB/T, IEC]`；`detected_families=[IEEE, IEC, GB/T]`；7 条不确定性。
- Default 预览成功；U2 的 `logic.or` 别名只在预览行规范化为 `logic_basic.or`，原始 IR 保留 Reader 类型。Default 将两门都画成 IEEE 形；用 `component_overrides` 将 U2 覆盖为 IEC 后，输出为矩形门。
- `gbt-strict`/`iec-standard` 仍以 `SYMBOL_UNVERIFIED` 拒绝，不宣称严格标准或逐图元核验。
- 校验：[verify.json](verify.json)；复跑：`vp exec node docs/evidence/reader-mixed/verify.mjs`。

## 边界

- 合成图，不是扫描/照片；没有噪声、旋转、遮挡或真实出版图。
- 未做人工确认或安装后 Host 重绘；Reader 继承父会话工具（本次 17 次 bash/read_image 调用）。
- U1 的候选含 `custom`，Default 输出不保留混合家族；T03 仅证明 Reader 可逐器件保留候选并能转换到 Default/IEC 预览，不宣称严格标准通过。
