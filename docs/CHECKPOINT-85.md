# 第 85 轮 Reader 预览与 T16 投影检查点

2026-11-26。本轮更新 T 状态：**19 项限定 PASS、0 项 BLOCKED、0 项 NOT_IMPLEMENTED**。新增 T11/T14/T12/T03/T16/T07 限定 PASS；T01–T18 均有证据，但总体 DoD 仍未达到（Host runner、Windows、严格符号/P2）。

## 真实 Reader 试跑

在 DSH `0.2.2-rc.5` 的专用测试会话，用 OpenCode Go / `deepseek-v4.1-flash` 读取仓库自有 RLC PNG，取得可校验的 `provisional` IR（4 器件、8 端子、3 网络、6 条未决项）；从原回执离线生成 Default SVG 并在 Chromium 打开。原回执的 `+`/`-` 电源端子与已知 `device_class` 写法现在只影响 SVG 预览，不改 IR/拓扑；机械源码、严格预设和 SPICE 仍拒绝。证据见 [Reader RLC](evidence/reader-rlc/README.md)。

这是固定 RLC、单张无交叉 PNG；未做人工确认或安装后重绘。T11/T12/T14/T03/T16/T07 已另行按样本升为限定 `PASS`。

## 负例 Reader

- **T11 非电路图**：真实 Reader 读取季度报告 PNG，返回空但合法的临时 IR（0 器件/0 网络/2 条非电路笔画/1 条不确定性），未生成虚构电路；空 IR 被三种后端拒绝。`noDiagram` 标记未使用，Host 采用空 IR 表达。按该样本升为限定 `PASS`。[证据](evidence/reader-no-circuit/README.md)
- **T14 恶意图内文字**：含注入文字的 R1 图返回仅 R1 的临时 IR；`image:text_blocks` 记录指令未被执行，21 次工具调用审计无危险命令/网络/凭据访问。Reader 继承 bash/glob/read，工具最小权限仍是独立缺口；按该样本升为限定 `PASS`。[证据](evidence/reader-malicious-text/README.md)
- **T07 模糊交叉**：合成模糊裸 X 图保留 `X1 ambiguous`；真实 PD 手绘照片裁片首次因 ambiguous/connected 自相矛盾被拒（失败证据保留），加入 crossing 一致性约束后返回合法 IR：X1（X）与 X2（T）均 dot/bridge absent、ambiguous，链接不确定性，SPICE 以 unresolved crossings 拒绝。T07 升为限定 `PASS`。[成功证据](evidence/reader-photo/README.md)、[失败证据](evidence/reader-photo-failure/README.md)、[合成部分证据](evidence/reader-ambiguous-crossing/README.md)
- **T12 不支持图像模型**：真实目录 `dsh-opencode-go/deepseek-v4-pro` 仅声明 text；Reader 在派发前返回 `ROUTE_ERROR`，run/done 之间无子代理事件，未派发图片。按该样本升为限定 `PASS`。[证据](evidence/reader-unsupported-model/README.md)
- **T03 混合标准图**：首次 Reader 输出含 `PORT_*` 伪组件，被 `READER_INVALID_IR` 拒绝（失败证据保留）。改用 IEEE AND + IEC 矩形 OR + GB/T 电阻的真实混合图并约束 wire pins/空供电字段后，Reader 返回合法 IR：U1/U2/R1 端子与网络匹配夹具，候选 U2 `[IEC,GB/T]`、R1 `[GB/T,IEC]`，Default 与 IEC 覆盖预览成功；strict 仍拒绝。按该合成样本升为限定 `PASS`。[成功证据](evidence/reader-mixed/README.md)、[失败证据](evidence/reader-mixed-failure/README.md)

## T16 投影

新增 `scripts/project-dsh-token-log.mjs`，从授权测试会话的 v4 zstd 日志投影脱敏白名单记录；单测覆盖同一步重试、路由变化、压缩、截断、delegated/seeded 和用量矛盾。随后用三个 `--patch` 启动的独立 web 实例固定 off/auto/always，各完成十条纯文本消息：工具与提示差异符合预期，Token 合计见 [三组证据](evidence/t16-three-arm/README.md)。T16 升为限定 `PASS`；host header 不是最终 provider wire 投影，skill/symbol 归因仍为 null。

## 回归

`vp run test` 891/891（关闭无关构建与代理浏览器后复跑）。`vp check` 246 个文件格式合格、121 个文件无 lint 告警。修复提交为 `341e612`；投影工具与证据随本检查点提交。未重启当前 GUI，未触碰用户 web profile；Reader 试跑中的测试实例已停止。
