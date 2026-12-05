# 真实 EDA 客户端的单页网表读数

2026-12-01 在 Windows 宿主的**嘉立创EDA专业版 V4.1.105**（Electron 41.2.1、Chrome 146）里打开重建的测试工程 `dsh-passive-fixture`，通过 CDP 调用客户端自己的 `A.sch_Netlist.getNetlist()` 读到 ENET 结构（版本 `2.0.0`，7,658 字节）。

- 客户端报告：`Board1` → `Schematic1` → 页 `P1`，另有空 `PCB1`。
- 四组与预期一致（[清单](manifest.json)、[去标识网表](enet-sanitized.json)、[预期分组](groups.expected.json)）：
  `VIN` = R1.1/R2.1；`MID` = R1.2/L1.1；`VOUT` = L1.2/C1.1；`REF` = C1.2/R2.2。
- 复核命令：`vp exec node scripts/verify-client-netlist.mjs docs/evidence/eda-client-netlist/enet-sanitized.json docs/evidence/eda-client-netlist/groups.expected.json`（返回 `matches: true`；见[回归](../../../tests/host/client-netlist.test.js)）。核对器按给定网名比较已连接端子，不做来源认证。退出 `0` 表示匹配，`2` 表示分组不符，`1` 表示输入无效；两份输入各限 2 MiB，重复 JSON 键、重复器件位号及无法识别的多脚 ENET 记录拒绝，不把它们去重或略去后报通过。单脚注记和未连脚不参与已连接端子组。
- 档案一致性另查：`vp exec node scripts/verify-client-archive.mjs single-page`。对照固定夹具核四件的位号、器件类别、封装标识、双引脚与清单所列组。重算去标识副本和预期分组文件的 SHA-256 与单页清单相比；原始 ENET 只比记录中的摘要、长度和版本，不能从副本复算原件或验证封装几何。

客户端自身的原理图检查（`sch_Drc.check(false,false,true)`）对该工程返回 **0 条问题**；而侧车 ERC 报 2 条 `W001`（VIN/VOUT 无电源旗标）。两者规则集不同，不能互相替代，本记录也不判定谁更正确。

**边界**：单页读数；客户端 `getNetlistFile()` 导出的 `.enet` 与该读数逐字节相同（7,658 字节）。跨页合并、层次复用、PCB 布局与 PCB DRC 仍未覆盖。工程与组件内部 UUID 已从归档副本移除。
