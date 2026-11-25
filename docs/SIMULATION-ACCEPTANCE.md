# RLC 直流工作点验收

本规程针对 [P1-2 电路分析](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 的第一项实际 ngspice 数值检查。第 84 轮已取得固定 RLC 的显式直流源 `op` 真实 `ngspice-42` 结果，见[证据](evidence/rlc-ngspice/README.md)。T15 仍为限定 `PASS`：真实求解来自隔离目录中的本地 runner，不是 Host 受信 runner；不覆盖 `tran`/`ac`、波形金标准或其他模型。以下规程仍为扩展要求。

## 固定对照

使用 [RLC 串并联夹具](../tests/fixtures/rlc-series-parallel.ir.json)：V1 从 `VIN` 到参考地，直流 10 V；R1 从 `VIN` 接到 `VOUT`，100 Ω；L1（10 mH）和 C1（100 nF）均从 `VOUT` 接到地。按理想元件的稳态直流模型，电容开路，电感短路，因此 `VIN` 为 10 V，`VOUT` 为 0 V。电阻由 `VIN` 流向 `VOUT` 的电流为 0.1 A；V1 供电，流入其正端的电流为负。

| 回执信号  |                   解析预期 | 绝对容差 |
| --------- | -------------------------: | -------: |
| `v(vin)`  |                       10 V |     1 µV |
| `v(vout)` |                        0 V |     1 µV |
| `i(v1)`   | −0.1 A（按流入 V1 正端计） |    10 nA |
| `i(l1)`   |   +0.1 A（按 `VOUT`→地计） |    10 nA |

容差是本夹具的核对阈值，不是求解器精度实测值。若实际工具使用其他信号名，须记录 runner 如何从原始求解器列名映射到这些名称、单位和方向。不得从上述表格或输入 IR 填补未输出的电流或电压。

## 取证与离线核对

1. 获授权后使用受信隔离 runner，从固定 IR 准备并执行带显式直流源的 `op`。保存输入提交、授权记录、实际工具版本和参数、原始网表、原始求解器输出及 `simulate_execute` 成功结果的 `data` 对象。若 runner 在内部添加工作点指令，另存实际送入求解器的输入；不要覆盖原始准备网表。具体执行、文件根和资源限制由 runner 负责。本规程不会安装或启动后端。
2. 不改写准备网表的字节，另存为 `schematic.cir`；将成功回执的 `data` 另存为无 BOM 的 UTF-8 JSON `simulation.json`，不带外层协议。只在受信目录内使用原始回执；共享回执前移除不必要的作业标识。
3. 在仓库根目录运行：

   ```powershell
   vp exec node scripts/verify-rlc-op.mjs schematic.cir simulation.json
   ```

   脚本只读网表（最多 64 KiB）及回执（最多 1 MiB）。网表须与固定导出内容字节相同（LF、含末尾换行）；不会把 CRLF 或带 `.op` 的派生文件规范化后视为原件。核验网表的 SHA-256，以及按原信号顺序和拼写计算的规范 JSON 波形摘要。每列须恰有一个有限实数，大小写仅在信号名查找及去重时折叠；额外的可用列不参与这四项数值判断。结果为 `scope: supplied-op-receipt-only`：退出 `0` 表示匹配、`2` 表示不匹配，均输出 JSON；`1` 表示输入无效，只报固定错误码。

4. 独立对照原始求解器输出、实际执行输入及信号名映射，再归档解析值与核验结果。自行填入正确数值并重算摘要也能通过脚本，不能据此断言执行过 ngspice、确认版本真实性、授权或从求解器输出回读了电气连通性。

## 本地回执串联回归

运行 `vp exec node --test scripts/verify-rlc-op.test.mjs tests/core/simulation-runner.test.js`。固定 RLC 的 `op` 请求经过执行器的内存模拟 runner 生成回执，再交给离线命令。金标准数值可通过；若 `i(v1)` 反向，即使执行器生成的网表和波形摘要均有效，离线命令仍返回 `op-value-mismatch`。测试未调用或模拟宿主授权界面，未运行 ngspice；`source_execution: executed` 来自测试回调的成功返回，不是求解器证据（真实 `op` 证据见开头）。

`simulate` 仍只准备请求。只有受信 runner 和逐次授权同时具备时，`simulate_execute` 才可执行；取消或停用要在派发前生效。第 84 轮的真实 `op` 不改变 Host 执行边界，也不把 T15 或 P1-2 扩大为 `tran`/`ac`、波形或 Host runner 验收；其他图与模型仍需按本规程取证。
