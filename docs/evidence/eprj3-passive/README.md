# 固定无源单页：嘉立创 EDA 专业版文件夹工程离线回读

使用 `lceda-connect 0.4.2` 在 WSL2 为[合成 IR](passive.ir.json)和[显式封装选择](footprints.json)构建了一个 V4 `.eprj3` 文件夹工程。先在新临时目录试跑，再在此前不存在的目标下真实落盘。随后由独立侧车读取原理图图元，重建网络；审计者仅对比已落盘产物的读取结果与输入 IR，不用生成器的中间网络作为预期。

| 网名 | 实际端子   | 标志计数 |
| ---- | ---------- | -------: |
| VIN  | R1.1、R2.1 |        0 |
| VOUT | C1.1、R1.2 |        0 |
| REF  | C1.2、R2.2 |        1 |

实测三组六端子均匹配，无额外或悬空端子；`pinCount=7` 包括单独的 REF 标志端点。`spice_ground: true` 映射为 `powers.REF="down"`，回读看见连接在 REF 的标志，**不证明目标模拟器将它当作 SPICE 节点 0**。格式校验 0 错误、0 警告；构建电气检查另报两个 `W001`：VIN/VOUT 没有电源标志。它们在输入里不是电源标志，不为消除警告而添加。构建包含 12 段线，仍生成一个无焊盘、无网络的 PCB 存根，不是可生产的 PCB。

## 手动离线复跑

历史基线锁定 `lceda-connect 0.4.2`；新版 `0.4.4` 单独记录如下。先执行 `vp exec node "$CLI" --version`，不要把同名 PATH 中的其他版本混为已测版本。以下 `CLI` 须指向锁定版本的 CLI JavaScript 文件，`scratch` 为新建的独立临时目录；不使用 `--force` 或 `--gen`。命令不接触当前 EDA 或 DSH 工程。

```sh
vp exec node scripts/export-eprj3-design.mjs docs/evidence/eprj3-passive/passive.ir.json docs/evidence/eprj3-passive/footprints.json > "$scratch/design.json"
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --dry-run --schematic-only
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --schematic-only
vp exec node "$CLI" eprj3 validate "$scratch/project" --json > "$scratch/validate.json"
vp exec node "$CLI" eprj3 netlist "$scratch/project" --json > "$scratch/netlist.json"
vp exec node docs/evidence/eprj3-passive/verify.mjs "$scratch"
```

[0.4.2 基线](readback.json)保存归约的真实回读、校验统计和实际项目文件摘要。只归档自有夹具与回读，不复制 EDA 侧车内置库。哈希绑定本次证据，不替代读回检查、版本或来源人工核对。

## 0.4.4 独立复跑

2026-11-29 在 WSL2 / Node `26.13.1` 用本机 `lceda-connect 0.4.4` 运行上面的同一流程。试跑没有留下目标工程，真实构建和格式校验退出 0（0 错误、0 警告）；原理图布局 lint 100/100，ERC 仍有 `VIN` 和 `VOUT` 两条 `W001`。独立审计者直接从落盘工程的侧车网表与原始 IR 对比，逐端子确认六端子均对应正确网络，无缺失、额外或重复端子；REF 的第七个符号引脚是标志，不是器件端子。

[0.4.4 回读](readback-v0.4.4.json)和 0.4.2 存档除了 `sha256` 外完全相等：输入、封装选择和 design 摘要相同，工程索引、原理图和 PCB 存根摘要不同。0.4.4 在另外一个新目录重建，三份所列工程文件的摘要及归约读数都相同。这里只对比各自生成、各自回读，未混用 0.4.2 和 0.4.4 的生成器与读取器，也不为跨版本字节差异归因。

上述两个 RC 版本的回读均未打开编辑器、未复读目标客户端自身导出的网表，也未核验字体、编辑性、真实封装、布局/布线或仿真。客户端验收时只打开新建测试项目的 `.eprj3` 索引，保持 `sch/` 与 `pcb/` 子目录同在，不替换或保存用户工程。先读回项目名和页名，再对照本页三组网；即使能打开，仍须单独验证客户端的实际网表。

## 0.4.4 单页无源 RLC 扩展

锁定 `lceda-connect v0.4.4`，按本页同样流程在新目录构建[无源 RLC 夹具](rlc-passive.ir.json)。用[显式封装表](rlc-passive.footprints.json)替代 RC 封装表，校验收尾改用 `vp exec node docs/evidence/eprj3-passive/verify.mjs "$scratch" --rlc`。`L1` 只接受侧车内置 `IND` 和显式 `L0603`；不把 `R0603` 或其他封装猜作电感。此用例不含源、器件模型或激励。

表内是落盘后的侧车独立网表回读；复核代理只看原始 IR、侧车回读和门禁输出，不用生成设计充当预期。另由脚本用手录预期核对，并复跑原 RC 夹具以确认原有结果不变。

| 网名 | 端子       | 标志数 |
| ---- | ---------- | -----: |
| MID  | L1.1、R1.2 |      0 |
| REF  | C1.2、R2.2 |      1 |
| VIN  | R1.1、R2.1 |      0 |
| VOUT | C1.1、L1.2 |      0 |

[归约回执与摘要](readback-rlc-v0.4.4.json)保存 8/8 端子、一枚额外的 REF 标志与 16 段导线；无重复或悬空端子，无侧车网表警告。格式校验 0 错误、0 警告，布局 lint 100/100，ERC 保留 VIN/VOUT 两条 `W001`。PCB 仍是空存根。实际项目暂存于 `/tmp/schematic-eprj3-rlc.Eu5hnX/project`，与原 RC 夹具分开。没有打开 EDA 客户端或运行求解器；REF 标志不证明 SPICE 节点 0，`L0603` 也不是实际器件或生产封装验收。
