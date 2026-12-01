# 真实工作台：历史照片 IR 的未决分支

在已认证的 DSH 工作台中，使用此前为文本制图新开的空白测试会话。此次没有发起 Reader 或其他模型请求；导入的是[历史真实低清照片的原始临时 IR](../reader-photo/reader.ir.json)，不是重新识图或完整照片验收。该 IR 的 SHA-256 为 `dd040c60bfef1e7dd21b53ad00c98cdd7a1b05f70084f99487c0b31152fc6b54`，来源与原图许可见[历史取证](../reader-photo/README.md)。

1. **Import JSON → Validate**：真实 Host 返回 `valid: true`、`safe_for_full_netlist: false`、`ambiguous_crossings: [X1, X2]`，编辑器保留 `provisional`，生成修订号 `0`。选择 `X1` 可见复核区，确认按钮仍禁用。
2. 尝试从浏览器的 **Open local comparison image** 选择归档原裁片，工具拒绝了选择操作。页面未出现本地对照图；未绕过工具、未点击 Reader，也未作出连接决议。因此本次不计作真实图片对照成功或独立人工复核。
3. **Render**：Default 内置 SVG 成功解码（760×673）。从实际 SVG 核查 `SW1` 分别连接 `N-SW1-JAW` / `N-SW1-PIVOT`，`SW2` 同样保留各自两端；SVG 显式标出 `X1: ambiguous`、`X2: ambiguous`。报告 `source_execution: not-executed`，拓扑指纹 `0b4defdcdf704c66e4e5beea3408484c7f8e4cf6ca0dc91bf9e139375acf4312`。
4. **Download SVG preview** 得到 [4,245 字节的成图](downloaded-preview.svg)，与[归档离线预览](../reader-photo/preview.svg)逐字节一致，SHA-256 `78d217c977143736fafea417a9a66969c96febe26c5e882548c6284d10e7f19d`。未出现候选机械源下载。
5. **Export netlist** 返回 `CORE_ERROR: unresolved crossings: X1, X2`，页面无下载项；编辑器仍为修订 `0`，两点保持未决。

此记录证明历史真实照片结果能在真实 Web/Host 中校验、以待定状态重绘并拒绝断言式网表。**同会话真实派发 Reader → 查看原图 → 人工判定与修订 → 重绘仍未验收**；低清裁片也不应用于无证据确认。
