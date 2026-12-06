# RLC 直流工作点真实 ngspice 证据

本目录固定第 84 轮在获授权本机环境中用真实 ngspice 求解固定 RLC 夹具的直流工作点，并通过仓库既有 `executeSimulation` 的 runner 契约生成回执、用离线命令核对。它不证明 Host 已接入受信 runner，也不覆盖 `tran`/`ac` 或波形金标准。

## 固定输入

- 夹具：`tests/fixtures/rlc-series-parallel.ir.json`；V1 从 `VIN` 到地 DC 10 V，R1 100 Ω 从 `VIN` 到 `VOUT`，L1 10 mH 与 C1 100 nF 从 `VOUT` 到地。
- 准备：`prepareSimulation(ir, { analysis: 'op' })` 生成 `schematic.cir`（SHA-256 `319c5c046eadc83d7fca4d8de4a769f893b0ed312ac08c67e55bfbb6bc682243`，`source_execution=not-executed`）。
- 执行输入：`run-with-op.cir` 在固定网表的 `.end` 前加入 `.op`，不改 `schematic.cir` 字节。

## 执行与回执

- 工具：`ngspice-42`，Linux；本次运行输出报告 `Using SPARSE 1.3 as Direct Linear Solver`，编译版同时含 KLU，但证据只记录实际运行输出。
- runner：`ngspice-runner.mjs` 通过 `spawnSync('ngspice', ['-b','run.cir'])` 执行，解析 `vin`/`vout`/`v1#branch`/`l1#branch`，按 IR 端子方向映射为 `v(vin)`、`v(vout)`、`i(v1)`、`i(l1)`，再交给 `executeSimulation` 生成官方回执。
- 原始输出：`ngspice.out`（SHA-256 `2987415c282d61b1fd850062ee24e2c06cf6d19cbab1c565dd43db31881ba845`）。
- 回执：`simulation.json`（SHA-256 `9809aa7cbe8632e2926dfcda2ef73a8f22552ab59771544d6fba0fb8d3b6a57c`），`status=completed`、`source_execution=executed`、`version=ngspice-42`、`netlist_sha256` 与 `schematic.cir` 一致。
- 数值：`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`，与固定解析值一致（容差见 [仿真规程](../../SIMULATION-ACCEPTANCE.md)）。
- 核对：`verify.json` 为 `vp exec node scripts/verify-rlc-op.mjs schematic.cir simulation.json` 的输出，`matches: true`。

## 边界

- 这是本机隔离目录中的显式手动执行，不是 Host 注入的受信 runner 或宿主逐次授权回执；`simulate_execute` 在真实宿主中仍默认拒绝。
- 只覆盖带显式直流源的 `op`；`tran`/`ac` 仍只准备请求，未执行，也无波形金标准。
- `executeSimulation` 只验证 runner 回执的数值/摘要契约；`ngspice.out` 是实际求解器输出，`schematic.cir`/`run-with-op.cir` 保留输入字节。
- 回执中的信号名/方向映射由 runner 显式记录，未从 IR 自动补齐未输出的量。

## 2026-12-06 复跑

用当前 `exportSpice` 重新生成的网表与归档 `schematic.cir` 逐字节相同（SHA-256 `319c5c04…`），在 `bwrap`（无网络）中用 `ngspice-42` 执行 `.op` 得到相同工作点：`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`。命令、退出码与日志见 [repro-2026-12-06.json](repro-2026-12-06.json) 与 [repro-2026-12-06.log.txt](repro-2026-12-06.log.txt)；这是固定夹具的隔离执行，不是 Host 受信 runner。
