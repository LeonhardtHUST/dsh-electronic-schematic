# 固定无源单页：嘉立创 EDA 专业版文件夹工程离线回读

使用 `lceda-connect 0.4.2` 在 WSL2 为[合成 IR](passive.ir.json)和[显式封装选择](footprints.json)构建了一个 V4 `.eprj3` 文件夹工程。先在新临时目录试跑，再在此前不存在的目标下真实落盘。随后由独立侧车读取原理图图元，重建网络；审计者仅对比已落盘产物的读取结果与输入 IR，不用生成器的中间网络作为预期。

| 网名 | 实际端子   | 标志计数 |
| ---- | ---------- | -------: |
| VIN  | R1.1、R2.1 |        0 |
| VOUT | C1.1、R1.2 |        0 |
| REF  | C1.2、R2.2 |        1 |

实测三组六端子均匹配，无额外或悬空端子；`pinCount=7` 包括单独的 REF 标志端点。`spice_ground: true` 映射为 `powers.REF="down"`，回读看见连接在 REF 的标志，**不证明目标模拟器将它当作 SPICE 节点 0**。格式校验 0 错误、0 警告；构建电气检查另报两个 `W001`：VIN/VOUT 没有电源标志。它们在输入里不是电源标志，不为消除警告而添加。构建包含 12 段线，仍生成一个无焊盘、无网络的 PCB 存根，不是可生产的 PCB。

## 手动离线复跑

本例锁定 `lceda-connect 0.4.2`，不要把同名 PATH 中的其他版本混为已测版本。以下 `CLI` 须指向锁定版本的 CLI JavaScript 文件，`scratch` 为新建的独立临时目录；不使用 `--force` 或 `--gen`。命令不接触当前 EDA 或 DSH 工程。

```sh
vp exec node scripts/export-eprj3-design.mjs docs/evidence/eprj3-passive/passive.ir.json docs/evidence/eprj3-passive/footprints.json > "$scratch/design.json"
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --dry-run --schematic-only
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --schematic-only
vp exec node "$CLI" eprj3 validate "$scratch/project" --json > "$scratch/validate.json"
vp exec node "$CLI" eprj3 netlist "$scratch/project" --json > "$scratch/netlist.json"
vp exec node docs/evidence/eprj3-passive/verify.mjs "$scratch"
```

[记录](readback.json)保存归约的真实回读、校验统计和实际项目文件摘要。只归档自有夹具与回读，不复制 EDA 侧车内置库。哈希绑定本次证据，不替代读回检查、版本或来源人工核对。本次未打开编辑器、未复读目标客户端自身导出的网表，也未核验字体、编辑性、真实封装、布局/布线或仿真。
