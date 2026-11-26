# 真实 Reader：RLC 图片到临时预览

在 DSH `0.2.2-rc.5` 的专用测试会话，用实际 PNG 附件调用 Reader，取得真实模型生成的候选 IR。随后从该回执离线重绘并在 Chromium 打开 SVG。**未做人工确认，也不是 T03 混合标准或 T07 模糊交点照片的通过证据。**

## 输入、路由与结果

- [输入 PNG](input.png) 为仓库自有固定 RLC 的 Schemdraw 截图，26,892 字节、1280×813，SHA-256 `595c0755d4a853a9fd936d40b5d8eb959d829e74d6830d6801a61f43ed82d0e4`；与[后端证据截图](../rlc-backends/schemdraw.diagram.png)逐字节相同。是实际上传的栅格图，不是相机照片，也不是混合标准样本。
- 调用：在聊天编辑器附上单张 PNG 并提交 `/schematic {"action":"reader","prompt":"Read this RLC schematic image. Identify components, values, and net labels exactly as visible; mark any ambiguity and do not infer hidden connections.","options":{"maxImages":1}}`。
- [Host 回执](result.json)保留解析后的原始 envelope（仅 JSON 格式化）；实际路由为 `dsh-opencode-go` / `deepseek-v4.1-flash` / `low`，`main_session` + `parent_route`，以 `native-spawn` 派发并完成。作业用时约 7 分 18 秒；子代理使用了本地工具辅助观察，不是单次裸模型调用。这次耗时不计入 T16。
- [候选 IR](reader.ir.json)包含 V1（DC 10）、R1（100 Ω）、L1（10 mH）、C1（100 nF）、8 个端子及 3 个网络。按 `V1.+ ↔ V1.1`、`V1.- ↔ V1.2` 仅作显示比对，端子标签与固定夹具一致，不能证明所有视觉假设已解决。原始状态为 `provisional`，有 6 条未决项，包括极性记号、单位、网标作用域及符号候选。

## 重绘复跑

原回执通过 Schema 和端子校验，但在修复前不能直接生成 Default SVG：电源端子是 `+`/`-`，模型还把器件描述写入 `device_class`，与供电策略的类名不一致。修复只作用于 SVG 布局和临时预览的已知类名，不重写 IR、端子 ID 或拓扑。

```sh
vp exec node docs/evidence/reader-rlc/verify.mjs
```

[校验脚本](verify.mjs)重算输入摘要、核对回执与 IR、检查 [Default 预览](preview.svg) 的端子网标，并验证两种机械源码、严格预设和 SPICE 导出仍被拒绝。结果见[核验回执](verify.json)。Chromium 打开的是落盘 SVG，确认 V1 极性侧标签、4 个器件和临时警告；修复未在当前运行中的 Host 重新加载，不把本地复跑当作安装后重绘或独立几何回读。

## 尚未验收

T03/T07 的指定样本、独立标注和人工复核仍未闭环；T11/T12/T14 的负例及 T16 十轮对照未测。试跑中的 Reader 调用了本地文件和 shell 工具；这不是最小权限或提示注入防护证据。做 T14 前，应先在专用会话核对 Reader 的实际工具权限和派发记录。没有将模型答复写为人工确认，T01–T18 计数不变。
