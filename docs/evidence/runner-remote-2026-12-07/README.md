# 独立 runner 端到端（2026-12-07）

本目录记录 `scripts/schematic-runner.mjs` 与插件 `confirm_execution`/`render_execute`/`simulate_execute` 的真实互通，不是 Host 受信 runner。

## 运行方式

```sh
SOCK=/tmp/dsh-runner-e2e2.sock
SECRET=0123456789abcdef0123456789abcdef
DSH_SCHEMATIC_RUNNER_SOCKET=$SOCK \
DSH_SCHEMATIC_RUNNER_SECRET=$SECRET \
node scripts/schematic-runner.mjs
```

插件侧使用相同的 `DSH_SCHEMATIC_RUNNER_SOCKET`/`DSH_SCHEMATIC_RUNNER_SECRET`，设置 `allowBackendExecution=true`。

> 该命令是历史记录。归档日志中的 socket 是 `/tmp/dsh-runner-e2e2.sock`；当前 runner 要求显式 socket 的父目录不得被 group/other 写，因此 `/tmp` 本身会被拒绝。复跑请先 `install -d -m 700 /tmp/dsh-runner-e2e2`，并把 socket 设为 `/tmp/dsh-runner-e2e2/runner.sock`；归档日志路径不改写。

## 结果

| 动作                            | 结果                                                                   |
| ------------------------------- | ---------------------------------------------------------------------- |
| `confirm_execution`（render）   | 签发一次性 grant，不执行后端                                           |
| `render_execute`                | 23,020 字节 SVG，SHA-256 `bcde4450…`，pdfTeX `3.141592653-2.6-1.40.25` |
| `confirm_execution`（simulate） | 签发 netlist/analysis 绑定 grant                                       |
| `simulate_execute`              | `ngspice-42`，`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`      |

回执：[render.json](render.json)、[simulation.json](simulation.json)；runner 日志：[runner.log.txt](runner.log.txt)。

## 日志来源

[runner.log.txt](runner.log.txt) 是同日 15:41 的**直连 e2e** 日志：`socket_path=/tmp/dsh-runner-e2e2.sock`，ping、render 与 simulate 均记录 `ok:true`。它**不是**下节 Web 尝试的日志；Web 尝试的 runner 日志未归档。因此本目录不把 `RUNNER_DENIED` 或“客户端取消”归因于这次 Web 尝试。

## 边界

- runner 是独立进程 + Unix socket + HMAC 一次性 grant，仍依赖运维把它放进沙箱（bwrap/容器/systemd 等）；
- 不是 DSH Host 注入的 runner，没有 DSH 原生逐次授权审计；
- 只验证固定 RLC 夹具、CircuitikZ/Schemdraw/op；不证明其他后端版本或部署环境。

## agent.ts 真实 Web 两步确认（2026-12-07）

新包与 runner 已部署到 `agent.ts` 容器（bubblewrap、TeX Live、Schemdraw 0.23 已安装；runner 用 `DSH_SCHEMATIC_BWRAP_PROC=tmpfs` 适配 LXC）。ego 实际操作：

1. 选择会话 `Ping Pong Reply`，写入固定 RLC IR 并 Validate 通过；
2. 点击 **Execute backend render**，实际出现 **Confirm backend execution** 对话框，显示 `circuitikz`、源码 SHA-256、拓扑指纹与过期时间（[截图](agent-web-confirm.png)）；
3. 点击 Confirm 后 UI 返回 `gateway/internal: Failed to fetch`。该次 Web 尝试没有归档 runner 日志，无法从归档证据判断 runner 收到请求后的具体结局；本目录不再声称日志显示 `RUNNER_DENIED`。

因此：**两步确认 UI 已真实出现**。CircuitikZ 尝试时 Confirm 后返回 `gateway/internal: Failed to fetch`；同一会话把 IR 的 `render_request.backend` 改为 `schemdraw` 后重试，Web UI **成功返回**：5,264 字节 SVG，`version: schemdraw 0.23`，`sha256 2654e8c3…`（[截图](agent-web-success.png)、[人工摘要](agent-web-receipt.json)）。成功说明 runner 进程与插件在运行时完成了 HMAC 回执校验；**HMAC 回执本身未归档**，独立复核需要 runner secret（仓库不保存）。`agent-web-receipt.json` 只是人工摘要，不是 runner 签名回执。失败与成功都不是 Host 受信 runner 证据。
