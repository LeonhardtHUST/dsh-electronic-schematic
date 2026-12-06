# 固定单页夹具：真实客户端原始 ENET 导出（2026-12-06 重建）

2026-12-01 的[单页客户端读数](../eda-client-netlist/README.md)同样只把网表读进内存并留下了去标识副本，**没有把原始 `.enet` 落盘**。本目录用重建夹具补上这一环。

## 是什么

- 夹具：`dsh-passive-fixture`，单页 `P1`、R1/L1/C1/R2、8 个端子、四个网（`VIN`/`MID`/`VOUT`/`REF`）；
- 构建：`scripts/export-eprj3-design.mjs` 由 `rlc-passive.ir.json` + `rlc-passive.footprints.json` 生成设计，再由 `lceda-connect 0.4.6` 的 `eprj3 build --schematic-only` 落盘为 `.eprj3` 文件夹工程；
- 打开：工程目录放到 Windows 路径后由客户端 V4.1.105 打开；CLI 经 CDP 选中窗口并打开 `P1`；
- 导出：

```sh
lceda-connect cdp eval --port 9222 --match "dsh-passive-fixture |" \
  --context api --allow-side-effects --api \
  "const f=await A.sch_ManufactureData.getNetlistFile('dsh-passive-fixture');
   if(!f) return {ok:false};
   const t=await f.text();
   return {ok:true,name:f.name,size:f.size,text:t};"
```

## 实测数据

| 项        | 值                                                                 |
| --------- | ------------------------------------------------------------------ |
| 客户端    | 嘉立创EDA(专业版) V4.1.105                                         |
| ENET 版本 | `2.0.0`                                                            |
| 字节数    | 7,658                                                              |
| SHA-256   | `9692dbd3d6f6efdf8cca9a466dc1c4728266d6cca31231f6a4596f95a4ae76be` |
| 分组核对  | `matches: true`，四网八端子                                        |

```sh
vp exec node scripts/verify-client-netlist.mjs \
  docs/evidence/eda-client-netlist-rebuild-2026-12-06/dsh-passive-fixture.enet \
  docs/evidence/eda-client-netlist/groups.expected.json
```

输出见 [`verify.json`](verify.json)。

## 与 2026-12-01 证据的关系

- 新构建的布局、时间戳与内部 UUID 不同，ENET 字节因此不同；历史摘要 `252e78e2…` **未被逐字节复现**。
- 四网八端子与[历史清单](../eda-client-netlist/manifest.json)一致；历史去标识副本仍只能做内容核对。
- 从本目录起，固定单页夹具也有了可复核的原始 ENET 字节；构建与导出细节见 [`manifest.json`](manifest.json)。

## 边界

- 合成夹具，不是用户工程；单页，不含层次、PCB 走线或 DRC。
- 归档的是本次客户端接口返回的实际文本字节；未触发浏览器下载。
- 不放宽严格预设，不改变 IR、拓扑或标准结论。
