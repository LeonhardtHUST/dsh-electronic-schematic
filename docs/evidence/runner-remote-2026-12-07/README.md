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

## 结果

| 动作                            | 结果                                                                   |
| ------------------------------- | ---------------------------------------------------------------------- |
| `confirm_execution`（render）   | 签发一次性 grant，不执行后端                                           |
| `render_execute`                | 23,020 字节 SVG，SHA-256 `bcde4450…`，pdfTeX `3.141592653-2.6-1.40.25` |
| `confirm_execution`（simulate） | 签发 netlist/analysis 绑定 grant                                       |
| `simulate_execute`              | `ngspice-42`，`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`      |

回执：[render.json](render.json)、[simulation.json](simulation.json)；runner 日志：[runner.log.txt](runner.log.txt)。

## 边界

- runner 是独立进程 + Unix socket + HMAC 一次性 grant，仍依赖运维把它放进沙箱（bwrap/容器/systemd 等）；
- 不是 DSH Host 注入的 runner，没有 DSH 原生逐次授权审计；
- 只验证固定 RLC 夹具、CircuitikZ/Schemdraw/op；不证明其他后端版本或部署环境。
