# 平板双页夹具：真实客户端整工程 ENET（2026-12-06）

第四套客户端网表夹具：`dsh-flat-two-sheet-fixture`（SourceSheet：R1、C1；LoadSheet：R2、L1）。

- 构建：`lceda-connect 0.4.6 eprj3 build`，输入 `docs/evidence/eprj3-passive/flat-two-sheet.design.json`，DRC 100/100（placed-only）、netcheck 8 脚通过；
- 打开：Windows 路径下的 `.eprj3` 文件夹工程，客户端 V4.1.105 打开 `SourceSheet` 后调用 `getNetlistFile()`；
- 导出：**7,530 字节**，SHA-256 `122b8420…`；
- 分组：`BUS={R1.1,C1.1,R2.1,L1.1}`、`REF_A={R1.2,C1.2}`、`RETURN_B={R2.2,L1.2}`，全部 `matches: true`。

```sh
vp exec node scripts/verify-client-netlist.mjs \
  docs/evidence/eda-client-flat-two-sheet-2026-12-06/dsh-flat-two-sheet-fixture.enet \
  docs/evidence/eda-client-flat-two-sheet-2026-12-06/groups.expected.json
```

观察：整工程导出会把跨页同名 `BUS` 合并，`REF_A`/`RETURN_B` 保持命名组。侧车按页网表（[sidecar-groups.json](sidecar-groups.json)）的并集与整工程分组一致，[回归](../../../tests/host/flat-two-sheet-sidecar.test.js)锁定该对应关系。这是**平板双页**夹具，不测试层次/复用或跨页绑定。

边界：合成夹具；不含真实层次、布线或完整 DRC；不是 Host runner 或许可结论。
