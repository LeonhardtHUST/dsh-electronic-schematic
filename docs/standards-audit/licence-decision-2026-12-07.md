# 图形许可决定（2026-12-07）

项目所有者确认：

- 标准原文、切片、扫描件**不进入仓库，也不进入工作区交付包**；`docs/standards/` 由 `.gitignore` 排除，仓库内无其跟踪文件。
- 插件中的图形是项目按标准**自行绘制的产出**，不复制标准页面本身；许可不再作为运行时放行的阻塞。
- 与标准原页的对照工作全部在 GitHub 之外进行；文档可以**引用**标准（如“GB/T 4728.4 第 8 页 S00567 规定……”），但不得把标准源文件、扫描件或实质性原文/切片放进仓库或交付包。引用与复制的边界按论文引用处理：可以 quote，不能 copy-n-paste。
- **技术签署仍待完成**：逐图元原页对照与签署由独立审核 agent/指定签署人完成；在签署前，严格预设继续 `SYMBOL_UNVERIFIED`，记录 `runtime_release: false`。

本决定记录在 `glyph-records.yaml` 的 `license_default` 与逐条 `license` 字段（`owner-confirmed-original-drawings-20261207`）。历史审计文档中的 `license: pending` 仅代表当时状态，不再作为当前阻塞。
