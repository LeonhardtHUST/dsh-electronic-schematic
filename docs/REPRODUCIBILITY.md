# 复现索引（2026-12-06）

本页汇总本轮可独立复算的证据入口。它们都是**本机隔离执行或客户端导出**，不是 Host 受信 runner、浏览器工作台加载、真实 Reader 或发布许可。

| 项                  | 记录                                                                          | 关键摘要                                                                                                                        | 执行/隔离                                                        |
| ------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 当前 RLC 双后端     | [rlc-current-2026-12-06](evidence/rlc-current-2026-12-06/README.md)           | CircuitikZ 源码 `dee631e7…`，SVG `bcde4450…`（两次编译一致）；Schemdraw 源码 `e4be283e…`，SVG `0cda9561…`（与旧归档逐字节相同） | bwrap 0.9.0，无网络；TeX Live 2023/dvisvgm 3.2.1；schemdraw 0.23 |
| 运放双后端          | [opamp-backends/repro](evidence/opamp-backends/repro-2026-12-06.json)         | 两夹具 × show/hide 共 8 个归档 SVG 全部逐字节复现                                                                               | bwrap；同上工具链                                                |
| 混合门              | [mixed-gates-source/repro](evidence/mixed-gates-source/repro-2026-12-06.json) | 三份冻结源码/三份归档 SVG 全部逐字节复现                                                                                        | bwrap；同上工具链                                                |
| 固定 RLC `.op`      | [rlc-ngspice/repro](evidence/rlc-ngspice/repro-2026-12-06.json)               | 网表 `319c5c04…` 与归档相同；`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`                                                | bwrap + ngspice-42                                               |
| 单页夹具 ENET       | [netlist-rebuild](evidence/eda-client-netlist-rebuild-2026-12-06/README.md)   | 7,658 字节，`9692dbd3…`，四网八端子通过                                                                                         | 真实客户端 V4.1.105，CDP API 导出                                |
| 两页夹具 ENET       | [two-page-rebuild](evidence/eda-client-two-page-rebuild-2026-12-06/README.md) | 7,678 字节，`07417d39…`，四网八端子通过                                                                                         | 同上                                                             |
| RC 夹具 ENET        | [rc-netlist](evidence/eda-client-netlist-rc-2026-12-06/README.md)             | 6,022 字节，`cf647512…`，三网六端子通过                                                                                         | 真实客户端 V4.1.105，CDP API 导出                                |
| 平板双页 ENET       | [flat-two-sheet](evidence/eda-client-flat-two-sheet-2026-12-06/README.md)     | 7,530 字节，`122b8420…`，三网八端子通过                                                                                         | 真实客户端 V4.1.105，CDP API 导出                                |
| Web 两步确认        | [runner-remote](evidence/runner-remote-2026-12-07/README.md)                  | agent.ts 真实弹出 Confirm 对话框；Confirm 后网关 `Failed to fetch`，未成功返回 SVG                                              | ego + agent.ts；runner 日志 RUNNER_DENIED（客户端取消）          |
| 独立 runner + grant | [runner-remote](evidence/runner-remote-2026-12-07/README.md)                  | render 23,020 B `bcde4450…`；op 10/0/-0.1/0.1；一次性 grant                                                                     | Unix socket runner + HMAC/nonce；非 DSH 原生 Host runner         |
| 可选本机执行        | [plugin-local-runner](evidence/plugin-local-runner-2026-12-06/README.md)      | CircuitikZ 23,020 B `bcde4450…`；`op` 值 10/0/-0.1/0.1                                                                          | 插件侧 bwrap，设置默认关闭；非 Host 受信 runner                  |
| 真实 Web 设置页     | [installed-execution](evidence/installed-execution-2026-12-06/README.md)      | agent.ts 实例安装当前包；截图 `7da7c921…` 确认复选框与风险提示                                                                  | ego + DSH Web；未选会话，只读                                    |
| 执行候选安装        | [installed-execution](evidence/installed-execution-2026-12-06/README.md)      | 462,039 字节，`7dbce96f…`，schema 含开关默认 false                                                                              | 临时 `DSH_HOME`，未加载工作台                                    |
| 当前候选安装        | [installed-current](evidence/installed-current-2026-12-06/README.md)          | 458,540 字节，`65a523c8…`，五项检查通过                                                                                         | 临时 `DSH_HOME`，未加载工作台                                    |

## 复算入口

```sh
vp exec node --test tests/render/rlc-current-artifact.test.js
vp exec node --test tests/render/opamp-source-repro.test.js
vp exec node --test tests/render/mixed-gates-repro.test.js
vp exec node --test tests/render/rlc-op-repro.test.js
vp exec node --test tests/host/client-netlist.test.js
vp exec node --test scripts/verify-eprj3-bound-pages-enet.test.mjs
```

## 边界

- 原始 `.enet` 是合成夹具导出件；历史构建 `252e78e2…`／`a5092378…` 未被逐字节复现。
- 所有 bwrap 执行均**不是** Host 受信 runner；`render_execute`／`simulate_execute` 默认仍失败关闭。
- 安装证据是 profile 级安装，不是浏览器工作台加载或 Reader 运行。
- 本页不替代标准许可、技术签署或发布授权。
