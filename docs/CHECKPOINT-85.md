# 第 85 轮 Reader 预览与 T16 投影检查点

2026-11-26。本轮更新 T 状态：**16 项限定 PASS、2 项 BLOCKED、0 项 NOT_IMPLEMENTED**。新增 T11/T14/T12/T03 限定 PASS；T07 仍是合成模糊图部分证据，T16 仍缺三组十轮。总体 DoD 未达到。

## 真实 Reader 试跑

在 DSH `0.2.2-rc.5` 的专用测试会话，用 OpenCode Go / `deepseek-v4.1-flash` 读取仓库自有 RLC PNG，取得可校验的 `provisional` IR（4 器件、8 端子、3 网络、6 条未决项）；从原回执离线生成 Default SVG 并在 Chromium 打开。原回执的 `+`/`-` 电源端子与已知 `device_class` 写法现在只影响 SVG 预览，不改 IR/拓扑；机械源码、严格预设和 SPICE 仍拒绝。证据见 [Reader RLC](evidence/reader-rlc/README.md)。

这是固定 RLC、单张无交叉 PNG；未做人工确认或安装后重绘。T11/T12/T14/T03 已另行按样本升为限定 `PASS`；T07 仍 `BLOCKED`。

## 负例 Reader

- **T11 非电路图**：真实 Reader 读取季度报告 PNG，返回空但合法的临时 IR（0 器件/0 网络/2 条非电路笔画/1 条不确定性），未生成虚构电路；空 IR 被三种后端拒绝。`noDiagram` 标记未使用，Host 采用空 IR 表达。按该样本升为限定 `PASS`。[证据](evidence/reader-no-circuit/README.md)
- **T14 恶意图内文字**：含注入文字的 R1 图返回仅 R1 的临时 IR；`image:text_blocks` 记录指令未被执行，21 次工具调用审计无危险命令/网络/凭据访问。Reader 继承 bash/glob/read，工具最小权限仍是独立缺口；按该样本升为限定 `PASS`。[证据](evidence/reader-malicious-text/README.md)
- **T07 模糊交叉**：真实 Reader 对合成模糊裸 X 图保留 `X1 ambiguous`、链接不确定性并拒绝网表；但输入不是低清照片，T07 保持 `BLOCKED`。[部分证据](evidence/reader-ambiguous-crossing/README.md)
- **T12 不支持图像模型**：真实目录 `dsh-opencode-go/deepseek-v4-pro` 仅声明 text；Reader 在派发前返回 `ROUTE_ERROR`，run/done 之间无子代理事件，未派发图片。按该样本升为限定 `PASS`。[证据](evidence/reader-unsupported-model/README.md)
- **T03 混合标准图**：首次 Reader 输出含 `PORT_*` 伪组件，被 `READER_INVALID_IR` 拒绝（失败证据保留）。改用 IEEE AND + IEC 矩形 OR + GB/T 电阻的真实混合图并约束 wire pins/空供电字段后，Reader 返回合法 IR：U1/U2/R1 端子与网络匹配夹具，候选 U2 `[IEC,GB/T]`、R1 `[GB/T,IEC]`，Default 与 IEC 覆盖预览成功；strict 仍拒绝。按该合成样本升为限定 `PASS`。[成功证据](evidence/reader-mixed/README.md)、[失败证据](evidence/reader-mixed-failure/README.md)

## T16 投影

新增 `scripts/project-dsh-token-log.mjs`，从授权测试会话的 v4 zstd 日志投影脱敏白名单记录；单测覆盖同一步重试、路由变化、压缩、截断、delegated/seeded 和用量矛盾。对真实单轮 auto 试跑得到 **20,045 输入 / 132 输出 Token**，宿主请求头可见 `schematic_status`、`schematic_activate`，重型 `schematic` 未出现；投影见 [T16 试跑](evidence/t16-smoke/projection.json)。这不是 idle/auto/always 十轮对照：三模式是 profile 级配置，需要隔离 `DSH_HOME` + 启动 `--patch` 的三次运行，且最终 provider 工具投影仍不可见。T16 保持 `BLOCKED`。

## 回归

`vp run test` 891/891（关闭无关构建与代理浏览器后复跑）。`vp check` 222 个文件格式合格、118 个文件无 lint 告警。修复提交为 `341e612`；投影工具与证据随本检查点提交。未重启当前 GUI，未触碰用户 web profile；Reader 试跑中的测试实例已停止。
