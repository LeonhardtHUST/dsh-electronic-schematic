# 固定两页夹具：真实客户端原始 ENET 导出（2026-12-06 重建）

2026-12-01 的[两页夹具客户端读数](../eda-client-two-page/README.md)只把网表读进内存并留下了去标识副本，**没有把原始 `.enet` 落盘**。本目录补上这一环：重新生成同名夹具，用真实客户端导出原始文件并存档。

## 是什么

- 夹具：`dsh-flat-passive-fixture`，`RootSheet` + `BranchSheet` 两页、R1–R4 四个 `R0603`、8 个端子；
- 构建：`scripts/export-eprj3-flat-pages.mjs` 把 `bound-pages.wrapper.json` 投影成两页设计，再由 `lceda-connect 0.4.6` 的 `eprj3 build --schematic-only` 生成 `.eprj3` 文件夹工程；
- 打开：把工程目录放到 Windows 路径后，由客户端 V4.1.105 直接打开；CLI 通过 CDP 9222 选中该窗口；
- 导出：打开 `RootSheet` 后调用

```sh
lceda-connect cdp eval --port 9222 --match "dsh-flat-passive-fixture |" \
  --context api --allow-side-effects --api \
  "const f=await A.sch_ManufactureData.getNetlistFile('dsh-flat-passive-fixture');
   if(!f) return {ok:false};
   const t=await f.text();
   return {ok:true,name:f.name,size:f.size,text:t};"
```

返回的 `File` 就是客户端「文件 → 导出 → 网表」同一接口的产物；本目录的 `dsh-flat-passive-fixture.enet` 是其 UTF-8 文本字节。

## 实测数据

| 项         | 值                                                                 |
| ---------- | ------------------------------------------------------------------ |
| 客户端     | 嘉立创EDA(专业版) V4.1.105                                         |
| API        | `A.sch_ManufactureData.getNetlistFile(...)`                        |
| ENET 版本  | `2.0.0`                                                            |
| 字节数     | 7,678                                                              |
| SHA-256    | `07417d39a5547bc720897f5fbaa3bd8bcdf54268683646438d7b6d8cfe1f62e5` |
| 端子组核对 | `names_and_topology_match: true`，8 个端子、无缺失/多余            |

核对：

```sh
vp exec node scripts/verify-eprj3-bound-pages-enet.mjs \
  docs/evidence/eda-client-two-page-rebuild-2026-12-06/dsh-flat-passive-fixture.enet
```

输出见 [`verify.json`](verify.json)。

## 与 2026-12-01 证据的关系

- 这次是**新构建**：布局、时间戳和内部 UUID 与 2026-12-01 不同，因此 ENET 字节不同；历史摘要 `a5092378…` **没有被本次重建复现**。
- 但 8 个端子、四个网名（`NET_1`、`REF`、`NET_4`、`NET_2`）与[历史清单](../eda-client-two-page/manifest.json)一致；历史去标识副本仍只能做内容核对，不能冒充原件。
- 从本目录起，固定两页夹具**有了可复核的原始 ENET 字节**；[清单](manifest.json)记录构建、导出、核对与边界。

## 边界

- 这是合成夹具，不是用户工程；单实例绑定，不含层次复用、PCB 走线或 PCB DRC。
- 客户端内比较的是同一接口返回的 `File` 文本，未触发浏览器下载；归档的是本次导出的实际字节。
- 不放宽严格预设，不改变 IR、拓扑指纹或任何标准结论。
