# 固定 RLC 仿真验收

本规程针对 [P1-2 电路分析](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 的第一项实际 ngspice 数值检查。第 84 轮已取得固定 RLC 的显式直流源 `op` 真实 `ngspice-42` 结果，见[证据](evidence/rlc-ngspice/README.md)。另有[两份冻结 `tran`／`ac` 波形](evidence/rlc-ngspice-waveform/README.md)在同类隔离中独立取证。T15 仍为限定 `PASS`：真实求解只覆盖上述固定 RLC，来自本机隔离运行，不覆盖 Host 受信 runner、通用波形金标准或其他模型。

## 固定对照

使用 [RLC 串并联夹具](../tests/fixtures/rlc-series-parallel.ir.json)：V1 从 `VIN` 到参考地，直流 10 V；R1 从 `VIN` 接到 `VOUT`，100 Ω；L1（10 mH）和 C1（100 nF）均从 `VOUT` 接到地。按理想元件的稳态直流模型，电容开路，电感短路，因此 `VIN` 为 10 V，`VOUT` 为 0 V。电阻由 `VIN` 流向 `VOUT` 的电流为 0.1 A；V1 供电，流入其正端的电流为负。

| 回执信号  |                   解析预期 | 绝对容差 |
| --------- | -------------------------: | -------: |
| `v(vin)`  |                       10 V |     1 µV |
| `v(vout)` |                        0 V |     1 µV |
| `i(v1)`   | −0.1 A（按流入 V1 正端计） |    10 nA |
| `i(l1)`   |   +0.1 A（按 `VOUT`→地计） |    10 nA |

网表导出要求唯一显式参考，且至少一个导出的元件端子使用它；仅声明未使用的 `0` 或 `UNUSED_REF` 不能得到待执行请求。不自动挑选参考，也不据此保证其余支路都有直流回路或电路可求解。

容差是本夹具的核对阈值，不是求解器精度实测值。若实际工具使用其他信号名，须记录 runner 如何从原始求解器列名映射到这些名称、单位和方向。不得从上述表格或输入 IR 填补未输出的电流或电压。

## 取证与离线核对

1. 获授权后使用受信隔离 runner，从固定 IR 准备并执行带显式直流源的 `op`。保存输入提交、授权记录、实际工具版本和参数、原始网表、原始求解器输出及 `simulate_execute` 成功结果的 `data` 对象。若 runner 在内部添加工作点指令，另存实际送入求解器的输入；不要覆盖原始准备网表。具体执行、文件根和资源限制由 runner 负责。本规程不会安装或启动后端。
2. 不改写准备网表的字节，另存为 `schematic.cir`；将成功回执的 `data` 另存为无 BOM 的 UTF-8 JSON `simulation.json`，不带外层协议。只在受信目录内使用原始回执；共享回执前移除不必要的作业标识。
3. 在仓库根目录运行：

   ```powershell
   vp exec node scripts/verify-rlc-op.mjs schematic.cir simulation.json
   ```

   脚本只读网表（最多 64 KiB）及回执（最多 1 MiB，另限制 JSON 的嵌套和词法项数量）。拒绝任何层次的重复 JSON 键，包括转义后同名的键；即使末项恰好匹配摘要，也不忽略先前的执行状态或观测值。网表须与固定导出内容字节相同（LF、含末尾换行）；不会把 CRLF 或带 `.op` 的派生文件规范化后视为原件。核验网表的 SHA-256，以及按原信号顺序和拼写计算的规范 JSON 波形摘要。每列须恰有一个有限实数，大小写仅在信号名查找及去重时折叠；额外的可用列不参与这四项数值判断。结果为 `scope: supplied-op-receipt-only`：退出 `0` 表示匹配、`2` 表示不匹配，均输出 JSON；`1` 表示输入无效，只报固定错误码。

4. 独立对照原始求解器输出、实际执行输入及信号名映射，再归档解析值与核验结果。自行填入正确数值并重算摘要也能通过脚本，不能据此断言执行过 ngspice、确认版本真实性、授权或从求解器输出回读了电气连通性。

## 本地回执串联回归

运行 `vp exec node --test scripts/verify-rlc-op.test.mjs tests/core/simulation-runner.test.js`。固定 RLC 的 `op` 请求经过执行器的内存模拟 runner 生成回执，再交给离线命令。金标准数值可通过；若 `i(v1)` 反向，即使执行器生成的网表和波形摘要均有效，离线命令仍返回 `op-value-mismatch`。测试未调用或模拟宿主授权界面，未运行 ngspice；`source_execution: executed` 来自测试回调的成功返回，不是求解器证据（真实 `op` 证据见开头）。

`simulate` 仍只准备请求。只有受信 runner 和逐次授权同时具备时，`simulate_execute` 才可执行；取消或停用要在派发前生效。派发后由受信 runner 依据 `AbortSignal` 终止执行；若 runner 在信号取消后用普通子进程退出错误结束，Host 回报 `SIMULATION_ABORTED`，不输出成功回执或 runner 诊断。该分支通过内存 runner 回归，不证明真实进程终止或清理。第 84 轮的真实 `op` 和后续单次 `tran`／`ac` 不改变 Host 执行边界；它们只支持固定 RLC 的 T15 限定判定，不代替 P1-2 的受控 Host 执行验收。其他图与模型仍需按本规程取证。

## 固定 RLC tran/ac 离线波形核验

[核验器](../scripts/verify-rlc-waveform.mjs)只读已取得的样本文件，既不生成执行输入也不调用 ngspice。以上固定拓扑的电压传递函数为 `H(s) = sL / (RLC·s² + Ls + R)`。本节是将来获授权的固定夹具求解规程，不开放任意激励或修改插件执行门槛。

| 模式   | 待执行时固定的激励与取样                                                                                      | `columns` 按顺序                                                      | 判据                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tran` | 初始工作点为零；VIN 保持 0 V 至 10 µs，线性升至 11 µs 的 10 V 后保持；建议最大时间步 0.1 µs，不跳过初始工作点 | `time`, `v(vin)`, `v(vout)`                                           | 时间单位 `s`，严格递增，覆盖 0–500 µs（端点容差 1 ns），相邻实际样本距离不超过 0.2 µs；两列电压误差各不超过 20 mV |
| `ac`   | VIN 直流为 10 V，小信号为 1 V 零相位；线性三点在 2516.460605、5032.921210、7549.381816 Hz                     | `frequency`, `re(v(vin))`, `im(v(vin))`, `re(v(vout))`, `im(v(vout))` | 频率单位 `Hz`，每点容差 0.001 Hz，实部/虚部各不超过 0.001 V                                                       |

将实际输出按列转录为无 BOM、无重复键的 UTF-8 JSON（最多 4 MiB、100,000 行）：`schema_version` 固定 `rlc-waveform-samples/1.0`，`analysis` 为 `tran` 或 `ac`，并提供 `axis_unit`、`voltage_unit: "V"`、`columns` 和数值矩阵 `rows`。不得插值、补齐缺测或混入解析期望。参考点举例：瞬态 `VOUT` 在 20、40、100 µs 约为 6.04035、8.31590、4.70369 V；AC 三点的 `VOUT` 分别约为 `0.81633+j0.38722`、`1+j0`、`0.93506−j0.24641` V。阈值不是已测求解器精度。

```sh
vp exec node scripts/verify-rlc-waveform.mjs samples.json
vp exec node --test scripts/verify-rlc-waveform.test.mjs
```

退出码 `0` 仅表示提交样本与解析基准相符，`2` 表示疑似缺测、时轴或数值不匹配，`1` 表示输入无效。归档时另留原准备网表、实际执行输入及其摘要、版本/参数、原始输出和列/单位映射。

### 固定输入与待授权运行范围

以下两份输入已经冻结为 LF 字节；与已验证的 RLC IR 对照时只更换显式 V1 激励，保持 R1/L1/C1、网络位置、值和参考地不变。两份都用固定 `write` 输出 ASCII，只写本次临时目录下的单个文件。不接受自定义模型、包含路径、激励、控制语句或输出路径。

| 模式   | 固定输入                                                         | SHA-256                                                            |
| ------ | ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| `tran` | [rlc-waveform-tran.cir](../tests/fixtures/rlc-waveform-tran.cir) | `b69c71d6150b515a4f5e2efeb63f13af17989a7963173a9fff88048aedc847a5` |
| `ac`   | [rlc-waveform-ac.cir](../tests/fixtures/rlc-waveform-ac.cir)     | `54fb643d1d090482dd6f08edfd435ba1cdadbb41b3f98c382475388aeef2893b` |

本机只探测版本：`/usr/bin/ngspice` 为 `ngspice-42`，可执行文件 SHA-256 `820658317b0b54035208da41936fd6871ce924036e5ea4113a4168b821b7fc45`。获准后仍需按现场二进制及输入的真实摘要复核，禁读当前目录和用户的 `.spiceinit`（`-n`，不等同于禁用包自带的 `spinit`）、批处理（`-b`）；两种模式各用一个新的隔离目录，设置墙钟、内存和输出上限，不借用用户 HOME 或凭据。只选用有相应隔离能力的受信 runner；本次授权请求不覆盖其他输入或执行能力。保留版本、退出状态、运行日志、实际输入和原始输出；即使退出 0，也需要确认新生成的单个 raw 通过下面的解析和独立数值核验。遇到不兼容的 raw 形态先归档失败，不补样本或放宽阈值。

`vp exec node --test scripts/rlc-waveform-decks.test.mjs` 离线核对固定摘要、原 IR 导出拓扑和精确实验行；测试本身不执行这些输入。历史隔离执行及原始波形见下节。

### Linux 隔离预检（不执行求解器）

`vp exec node scripts/probe-rlc-isolation.mjs` 只用固定 shell canary 测试两份已固定摘要的输入挂载。WSL2 实测 `bubblewrap 0.9.0` + `prlimit 2.39.3`：每份输入挂载于只读 `/input.cir`，各自的 `/work` 只写一个 canary 文件；宿主目录示踪文件、示踪环境值和 `/mnt/d` 均不可见，网络/PID 命名空间不同。探针在里面读到地址空间 512 MiB、单文件 4 MiB、CPU 20 s、64 文件描述符、core 0；外层设置墙钟 10 s，但本次未撞到限额。只读 `/usr` 仍可见，不能理解成完全不可读取宿主文件。退出只删除本次创建且验证路径的测试目录。

没有用求解器做 canary；真实 ngspice 的启动依赖、行为、原始输出与异常终止仍须获授权后独立复验，不把该探针连到 `simulate_execute` 或用其声明产品 runner 通过。

用户本轮另行授权后，两份已冻结输入在该类隔离下实际执行：`tran` 5,021 行与 `ac` 3 行原始 ASCII 输出经列名转换后，由 `verify-rlc-waveform.mjs` 判定 `matches: true`。工具、隔离参数与全部摘要见[波形执行证据](evidence/rlc-ngspice-waveform/README.md)。这仍不是 Host 受信 runner，也不扩大解析基准或阈值。

### 只读转换 ngspice 文本波形

对授权 runner 已生成的单一 ASCII raw plot，可不经人工抄列，直接转换后调用独立解析基准：

```sh
vp exec node scripts/read-rlc-ngspice-raw.mjs waveform.raw > samples.json
# 上一步退出 0 后运行：
vp exec node scripts/verify-rlc-waveform.mjs samples.json
```

只支持固定夹具所用的 ngspice 文字 `Values:`，含 `time` 或 `frequency` 及两个电压列 `v(vin)`、`v(vout)`，上限 4 MiB / 20,000 点。转换只按列名重排，保留样本顺序与数值；AC 的频率必须是实频率（复数存储的虚部为 ±0）。应使用 runner 已授权生成的 ASCII `write` 输出，不把 `-b -r` 直接流式写入的复频率虚部假定为零（见 ngspice 42 的 [`rawfile.c`](https://sourceforge.net/p/ngspice/ngspice/ci/ngspice-42/tree/src/frontend/rawfile.c?format=raw) 和 [`outitf.c`](https://sourceforge.net/p/ngspice/ngspice/ci/ngspice-42/tree/src/frontend/outitf.c?format=raw)）。只接受本夹具的线性 AC，不解析对数频率网格属性。拒绝二进制、多 plot、缺点、越界、额外向量，以及 `Command:`/`Option:` 等不适用于本夹具的段落。转换失败退出 `1`、仅报 `INVALID_RAW`，无部分 JSON。不要将不可信 raw 交给求解器加载；转换器不启动求解器，也不解释任何 raw 命令。

转换器和数值核验器既有合成回归，也可用 `vp exec node --test scripts/rlc-waveform-decks.test.mjs` 从两份归档 raw 复算全部样本与解析判定，核对输入、raw 和样本摘要。复算只读归档，不新增 `tran` 或 `ac` 求解，也不构成 Host 执行或授权证据。任一成功退出都不证明波形的来源、求解参数或真实性。
