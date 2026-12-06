# 固定 RC 夹具：真实客户端原始 ENET 导出（2026-12-06）

第三个客户端网表夹具：`dsh-rc-fixture`（R1、R2、C1，单页 P1）。

- 构建：`scripts/export-eprj3-design.mjs` 由 `passive.ir.json` + `footprints.json` 生成，`lceda-connect 0.4.6 eprj3 build --schematic-only` 落盘；
- 打开：`.eprj3` 文件夹工程放入 Windows 路径后由客户端 V4.1.105 打开，`getNetlistFile('dsh-rc-fixture')` 导出；
- 大小：**6,022 字节**，SHA-256 `cf647512…`；四组核对 `matches: true`。

```sh
vp exec node scripts/verify-client-netlist.mjs \
  docs/evidence/eda-client-netlist-rc-2026-12-06/dsh-rc-fixture.enet \
  docs/evidence/eda-client-netlist-rc-2026-12-06/groups.expected.json
```

侧车按页网表（[sidecar-groups.json](sidecar-groups.json)）与客户端导出分组一致，[回归](../../../tests/host/rc-sidecar.test.js)锁定该对应关系。

边界：合成夹具、单页；不含层次、布线或 DRC；不是 Host runner 或许可结论。
