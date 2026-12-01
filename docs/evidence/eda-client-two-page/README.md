# 真实客户端的两页整工程网表

2026-12-01 在 Windows 宿主用**嘉立创EDA专业版 V4.1.105**打开重建的两页绑定工程 `dsh-flat-passive-fixture`（`RootSheet` + `BranchSheet`），通过客户端 `A.sch_Netlist.getNetlist()` 读**整工程**网表（ENET 2.0.0，7,678 字节）。

| 网      | 成员       | 说明                                                    |
| ------- | ---------- | ------------------------------------------------------- |
| `NET_1` | R1.1、R3.1 | 根页 `BUS` 与子页 `IN` 显式绑定，**客户端合并为同一网** |
| `REF`   | R2.2、R4.2 | 根 `REF_A` 与子 `RET` 绑定为同一参考组                  |
| `NET_4` | R1.2、R2.1 | 根页局部 `GND`，**未**与子页合并                        |
| `NET_2` | R3.2、R4.1 | 子页局部 `GND`，**未**与根页合并                        |

这回答了此前只能靠侧车推测的问题：**客户端只合并显式绑定的跨页组，未绑定的同名局部网保持独立**。

- [去标识网表](enet-sanitized.json)、[预期分组](groups.expected.json)、[清单](manifest.json)
- 复核：`vp exec node scripts/verify-client-netlist.mjs docs/evidence/eda-client-two-page/enet-sanitized.json docs/evidence/eda-client-two-page/groups.expected.json`

客户端 `sch_ManufactureData.getNetlistFile()` 产出的 `.enet` 文件（`dsh-flat-passive-fixture.enet`）**与上面这份 API 读数逐字节相同**（7,678 字节，`a5092378…`）；导出件只含 4 个有位号的器件，没有无位号的端口/旗标组件。

**边界**：文件对象在客户端内读取，未触发浏览器下载落盘（归档的是去标识副本与摘要）；只有单个绑定子实例，未覆盖层次复用、PCB 布局与 DRC；内部 UUID 已移除。
