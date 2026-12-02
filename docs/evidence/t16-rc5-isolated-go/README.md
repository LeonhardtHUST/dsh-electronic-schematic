# rc.5 隔离 Headless 的 OpenCode Go 三组采集

在用户授权后，新建独立 `DSH_HOME`，不操作现有 Web 或浏览器。使用 DSH `0.2.2-rc.5`、Node `26.13.1`、`dsh-opencode-go 0.4.9`、工作台 `0.1.0`（归档 SHA-256 `7935455b30af32a0cd729bb1f65fb3f1ada8723d1366605c6bde2b3403d8d829`）。两个包由 DSH 官方 CLI 安装；Go 的凭据只经环境变量交给子进程，不把其值放进补丁、命令行或归档。目标 `dsh-opencode-go / deepseek-v4.1-flash / max`；使用同一空工作目录，相同工具权限（read-only、never）和默认 Agent preset 记录。过滤额外宿主工具并禁用模型生成会话标题，详见[公共补丁](base.patch.yml)。该配置与当前 Web 不同。

## 首采未通过阳性对照

单独的 `off` 冒烟得到真实模型文本回复，并从宿主日志核对了目标路由。之后用未增加 Session Controller 的 stock headless 执行三组各十轮：30 条规定消息均真实完成且命中目标路由，但 **三组工具快照全为空**，`always` 十轮都没有重工具和工作台提示提交。比较器退出 `2`，`comparisons: null`。保留[拒绝回执](missing-controller.receipt.json)和[逐请求用量](missing-controller.observations.json)，**不把三组真实请求当成激活效果对照**。

无凭据的启动诊断明确报告：工作台等待 `sessionController`，Session Controller 等 `fileUploads`，后者等 Connection；试补这些服务时，Connection 再等待 stock headless 默认禁用的 `credentials`。随后以[单独补丁](controller.patch.yml)在临时 `DSH_HOME` 启用该服务与官方依赖，不启动 Web 监听或打开浏览器。一个独立 `always` 冒烟实际看到 `schematic_status`、`schematic` 和一条工作台系统提示标记；冒烟不计入任一组。

## 装配后重新采集：30/30

从三个新的会话重新开始，不复用首采或冒烟。每臂十轮完成、十份匹配的工具快照，无已观察到的失败、重试、工具调用、压缩或路由变化。工具只按 Host `request/header` 报告；系统提示的固定标记仅按持久化事件计数。`always` 命中工作台标记一次，`off` / `auto` 为零；三组均未命中 Reader 标记，不能由此推出逐请求不可见。

| `activation` | Host 工作台工具（每轮）                  | 聚合输入 | 输出 | 缓存读：已知值之和／有回执轮数 |
| ------------ | ---------------------------------------- | -------: | ---: | -----------------------------: |
| `off`        | 无                                       |    2,969 |  321 |                      1,536 / 6 |
| `auto`       | `schematic_status`、`schematic_activate` |    7,206 |  262 |                      5,760 / 9 |
| `always`     | `schematic_status`、`schematic`          |   10,642 |  275 |                      8,576 / 9 |

`auto` 相对 `off` 十轮原始输入／输出差为 **+4,237 / −59**，`always` 为 **+7,673 / −46**。缓存读有缺测，两组完整差值均留空。历史回答会进入下轮上下文，三臂的实际回复不同；总差不等于插件本身的因果开销，也不代表每轮都附加某个固定值。

[逐请求用量](observations.json) · [Host 工具快照](host-snapshots.json) · [比较回执](comparison.json)。这是新版真实 **headless** 数据；现有 Web profile 仍未发送新版 T16 测试提示，不能用本次结果认证 Web 或 provider wire。

## 复现口径

以[规程](../../TOKEN-BASELINE.md)的十句纯文本为准。对每个 `off` / `auto` / `always` 新建会话，显式 `--patch` 固定该臂激活配置；首轮不传 `--session-id`，之后使用 `--json` 会话事件返回的同一 ID，通过 `--session-id` 顺序恢复，每轮等待 CLI 退出并核对 settled 记录才发下一条。每轮启动一个 headless 进程，不等同 Web 常驻进程或 Web 会话。

在归档授权日志前用[投影器](../../../scripts/project-dsh-token-log.mjs)的 `--check-t16-web` 核对路由与规定输入；该开关的名字来自原 Web 规程，解析器只检查同格式的 Host 日志，不识别调用入口。再用[三臂比较器](../../../scripts/compare-web-token-logs.mjs)传入三份 zstd 日志（off、auto、always），保留空值与原始差值。只归档派生数据，不提交原始日志、会话 ID、系统提示或模型回复。模型历史、网络请求与工具最终可见性的测量边界不因换用 headless 而扩大。
