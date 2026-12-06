# 真实客户端的两页整工程网表

2026-12-01 在 Windows 宿主用**嘉立创EDA专业版 V4.1.105**打开重建的两页绑定工程 `dsh-flat-passive-fixture`（`RootSheet` + `BranchSheet`），通过客户端 `A.sch_Netlist.getNetlist()` 读**整工程**网表（ENET 2.0.0，7,678 字节）。

| 网      | 成员       | 说明                                                      |
| ------- | ---------- | --------------------------------------------------------- |
| `NET_1` | R1.1、R3.1 | 根页 `BUS` 与子页 `IN` 绑定后，在投影中预编码为同一目标网 |
| `REF`   | R2.2、R4.2 | 根 `REF_A` 与子 `RET` 绑定为同一参考组                    |
| `NET_4` | R1.2、R2.1 | 根页局部 `GND`，**未**与子页合并                          |
| `NET_2` | R3.2、R4.1 | 子页局部 `GND`，**未**与根页合并                          |

**客户端读出的端子组与平面投影一致。** 投影器打开工程前已把绑定组分配为相同的目标网名，把两页原本同名的 `GND` 分别分配为 `NET_4`、`NET_2`。这不是客户端独立解析 IR 绑定或天然隔离同名网的证据。

[回归](../../../tests/host/client-netlist.test.js)从绑定封套与封装夹具重算位号和八个端子映射，并与去标识客户端读数逐项比较；另外核对两份清单中记录的原件摘要及字节数，不声称从去标识副本重现原件摘要。另运行 `vp exec node scripts/verify-client-archive.mjs bound-two-page` 核对四个 `RES`／`R0603` 及清单组，与独立端子分组分别报告。历史两页清单没保存去标识副本与预期文件的摘要，该项报告 `null`；命令输出两个当前摘要，但不倒签历史。

- [去标识网表](enet-sanitized.json)、[预期分组](groups.expected.json)、[清单](manifest.json)
- 复核：`vp exec node scripts/verify-client-netlist.mjs docs/evidence/eda-client-two-page/enet-sanitized.json docs/evidence/eda-client-two-page/groups.expected.json`
- 四份端子表（`verify-eprj3-bound-pages-enet.mjs` 常量、`groups.expected.json`、`manifest.json` 的 `observed`、`eprj3-passive/bound-pages.readback.json` 两页并集）由 `vp exec node --test scripts/bound-pages-consistency.test.mjs` 跨源核对；任一副本改名或改脚会在该检查处变红，不再只靠人工复制保持一致。

客户端 `sch_ManufactureData.getNetlistFile()` 产出的 `.enet` 文件（`dsh-flat-passive-fixture.enet`）**与上面这份 API 读数逐字节相同**（7,678 字节，`a5092378…`）；导出件只含 4 个有位号的器件，没有无位号的端口/旗标组件。2026-12-06 的重建已把同类原始 ENET 落盘并核对 8 端子，见[原始导出证据](../eda-client-two-page-rebuild-2026-12-06/README.md)；那是新构建，字节与历史 `a5092378…` 不同。

[清单](manifest.json)记录客户端原理图检查 `sch_Drc.check(false, false, true)` 返回 0 条。这是固定工程的原理图检查，不是 PCB DRC，也不是侧车 ERC 的结论。

**边界**：文件对象在客户端内读取，未触发浏览器下载落盘（归档的是去标识副本与摘要）；只有单个绑定子实例，未覆盖层次复用、PCB 布局与 PCB DRC；内部 UUID 已移除。
