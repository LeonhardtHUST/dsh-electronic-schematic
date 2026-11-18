# dsh-electronic-schematic 长期实施计划

需求总纲：`spec/delivery-v1.0/DSH-Schematic-PRD.md`。本文件记录长期路线，不因某个阶段完成而关闭总体目标。

## 目标 type:goal

将 `spec/dsh-schematic-spec` v0.4 原型实现为可安装的 DeepSeek Harness bundle。运行时使用 ESM JavaScript，避免依赖用户机器上的 Python。Node 包安装、构建与测试统一通过 vite-plus (`vp`)。提交遵循 Angular convention，subject 必须包含汉字。

## 当前状态 type:state

- v1.0 delivery ZIP 已按 `AGENT-HANDOFF.md` → `DSH-Schematic-PRD.md` → `acceptance.yaml` 阅读并原样放入 `spec/delivery-v1.0/`。源包 bytes 由 `.gitattributes` 保持；生成的 Python bytecode 忽略。
- 基线已提交：`a601fcc feat: 落地原理图插件首版与验证工具链`；当前分支已累计至 `f5e3b99 docs: 记录仿真错误码与哈希证据`，未推送。
- `src/core/`、Host、Client、有限 renderer、IR 生命周期、strict glyph gate、环境探测、CI、ERC、受控仿真请求、功能矩阵和T01–T18验收表已落地。
- 当前本地回归：200/200 Node tests、check/build/client contract通过；delivery manifest源文件46项校验通过（12项pycache排除）；Python原型发现52项、50通过、2项因jsonschema缺失错误，不宣称68通过。
- 环境：DSH 0.2.2-rc.3、Node 26.13.1、vp 1.6.0；Schemdraw/jsonschema/LaTeX/dvisvgm/ngspice缺失。真实后端执行、视觉模型闭环、GUI DOM和Linux远端CI仍未验收。
- Strict preset在无逐图元核验材料时返回SYMBOL_UNVERIFIED；不宣称标准认证。Reader/validate/render/netlist共用IR生命周期和不确定性门禁。

## 架构与边界 type:goal

1. `src/core/`：schema 验证、符号/电源策略、交叉点解释、拓扑、模型路由、受限 SPICE 导出。
2. Host 操作层：UI 与 agent tool 共用操作函数；每个作业固定配置和路由快照，返回明确错误。
3. Client：使用 DSH slot、locale 和主题变量，提供 IR 编辑、示例、校验、设置与导出操作。
4. 模型只使用 DSH 已注册路由，不维护 API key 或自建 provider registry。图片/OCR 都按不可信数据处理。
5. 读图与绘图预设独立；未知交叉点保留歧义。只有已确认且拓扑一致的 IR 可导出有限 R/C/L/V/I 网表。

## 任务依赖 type:progress

- P0-0：环境/SDK探测、delivery manifest复核、vp CI配置和基线提交已完成；真实目标Host smoke与远端CI仍待运行。
- P0-1：IR v1 identity迁移、canonical/hash、拓扑fingerprint、输出修订审计、交点不确定性门禁、用户确认审计和strict未核验拒绝已完成；逐图元核验记录仍待补。
- 当前 `vp run test`：203/203；`vp check`无错误/告警；`vp run verify:client`通过；构建约40.1 kB IIFE。Manifest源校验、环境报告和回归命令写入 `docs/ENVIRONMENT.md`。
- P0-3基础：新增 `applyCrossingConfirmation`，要求新鲜revision/hash、用户确认note和独立证据，保留原始dot/bridge观测并记录审计history；Client已提供人工复核字段和确认按钮，但真实图片仍未接入。
- P0-2 新增受控后端执行器契约：只允许固定 backend，shell:false，唯一临时目录，超时策略、64 KiB捕获、1 MiB源码上限、固定输出名、清理和SHA-256；显式 `render_execute` 命令/工具/UI按钮接入该契约，默认render仍不执行。真实依赖缺失仍按BLOCKED记录。
- P0-2/P0-3/P0-4仍在进行：当前只有有限SVG与机械源码生成，源码未执行；无真实TeX/Schemdraw/ngspice、图片→IR→人工确认→重绘或真实十轮Token数据。新增 `report`、非认证ERC和 `simulate` 请求准备，仍不冒充真实执行；Reader 在 catalog/admission 等待后检测主路由变化，以 `READER_ROUTE_CHANGED` 拒绝未派发任务，T17 本地 Host 回归 26/26 通过。
- Plugin Manager上一轮本地安装结果为`application: applied`，但本轮源码更新尚未重新安装；真实DOM验收仍需要已认证DSH页面，不能用历史安装记录替代。T17 当前证据仍是本地 Host 模拟，不等同真实 DSH 模型/网络 E2E。
- 下一步：提交本轮已验证增量，保持工作区干净；之后先选择一个隔离、许可明确的真实renderer capability，再接入受控执行器并更新T01/T18证据。T17本地Host回归已通过，但真实DSH模型/网络E2E仍缺；总体goal继续保持active。

## 验收 type:goal

- vp 安装与构建成功，测试覆盖原型政策、歧义阻断、拓扑冲突、路由能力与恶意输入。
- commitlint 正反例验证中文 Angular 提交约束。
- bundle manifest、patch、locale、图标及发布文件清单完整。
- 只读 Reviewer 独立执行验证；真实安装状态与 GUI 观察结果分别记录，未验证部分明确列出。

## 已知工具限制 type:dead-end

当前会话未暴露 memory_* 工具，不能更新记忆插件白板、日志或技能库。本文件与后续交接文档是仓库记录，不冒充插件记忆。
任务板列表接口要求 owner/unowned 不可同时出现，而工具 schema 将两字段一并提交，列表调用失败；逐项 get/claim/complete 可继续使用，任务记录保留。
