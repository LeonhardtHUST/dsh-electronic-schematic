# 第 85 轮 Reader 预览与 T16 投影检查点

2026-11-26。本轮不改变 T01–T18 状态：**12 项限定 PASS、6 项 BLOCKED、0 项 NOT_IMPLEMENTED**，总体 DoD 未达到。

## 真实 Reader 试跑

在 DSH `0.2.2-rc.5` 的专用测试会话，用 OpenCode Go / `deepseek-v4.1-flash` 读取仓库自有 RLC PNG，取得可校验的 `provisional` IR（4 器件、8 端子、3 网络、6 条未决项）；从原回执离线生成 Default SVG 并在 Chromium 打开。原回执的 `+`/`-` 电源端子与已知 `device_class` 写法现在只影响 SVG 预览，不改 IR/拓扑；机械源码、严格预设和 SPICE 仍拒绝。证据见 [Reader RLC](evidence/reader-rlc/README.md)。

这是固定 RLC、单张无交叉 PNG；未做人工确认、安装后重绘或 T03/T07 指定样本，T03/T07/T11/T12/T14 仍 `BLOCKED`。

## T16 投影

新增 `scripts/project-dsh-token-log.mjs`，从授权测试会话的 v4 zstd 日志投影脱敏白名单记录；单测覆盖同一步重试、路由变化、压缩、截断、delegated/seeded 和用量矛盾。对真实单轮 auto 试跑得到 **20,045 输入 / 132 输出 Token**，宿主请求头可见 `schematic_status`、`schematic_activate`，重型 `schematic` 未出现；投影见 [T16 试跑](evidence/t16-smoke/projection.json)。这不是 idle/auto/always 十轮对照：三模式是 profile 级配置，需要隔离 `DSH_HOME` + 启动 `--patch` 的三次运行，且最终 provider 工具投影仍不可见。T16 保持 `BLOCKED`。

## 回归

`vp run test` 889/889（串行 `--test-concurrency=1` 复跑；并行全量曾在两个慢子进程上出现两次 ETIMEDOUT，单独复跑 54/54 通过）。`vp check` 192 个文件格式合格、113 个文件无 lint 告警。修复提交为 `341e612`；投影工具与证据随本检查点提交。未重启当前 GUI，未触碰用户 web profile；Reader 试跑中的测试实例已停止。
