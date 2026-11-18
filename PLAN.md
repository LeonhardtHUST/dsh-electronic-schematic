# dsh-electronic-schematic 实施计划

## 目标 type:goal

将 `spec/dsh-schematic-spec` v0.4 原型实现为可安装的 DeepSeek Harness bundle。运行时使用 ESM JavaScript，避免依赖用户机器上的 Python。Node 包安装、构建与测试统一通过 vite-plus (`vp`)。提交遵循 Angular convention，subject 必须包含汉字。

## 当前状态 type:state

- 原始规范已从用户提供的 ZIP 解压，保留 Python 原型、schema、registry、prompts 和测试作为参考。
- 已建立持久 goal、todo 和 Agent Teams 任务。实施前已保存 undo 快照。
- task-1 至 task-6 已完成；task-8 是重复任务记录，已标记完成且无文件变更；task-7 由 lead 收尾。
- `src/core/`、Host、Client 和有限 renderer 已落地。Host 使用 `/schematic` JSON 命令，Client 使用 main/sidebar slots，Reader 与原生 Spawn 遵守注册模型和 Session 路由策略。
- 规范中的 Strict 预设均为待标准逐符号审计的候选，不宣称认证。不会执行未经批准的 Python/TeX/ngspice 程序。

## 架构与边界 type:goal

1. `src/core/`：schema 验证、符号/电源策略、交叉点解释、拓扑、模型路由、受限 SPICE 导出。
2. Host 操作层：UI 与 agent tool 共用操作函数；每个作业固定配置和路由快照，返回明确错误。
3. Client：使用 DSH slot、locale 和主题变量，提供 IR 编辑、示例、校验、设置与导出操作。
4. 模型只使用 DSH 已注册路由，不维护 API key 或自建 provider registry。图片/OCR 都按不可信数据处理。
5. 读图与绘图预设独立；未知交叉点保留歧义。只有已确认且拓扑一致的 IR 可导出有限 R/C/L/V/I 网表。

## 任务依赖 type:progress

- 规范/API 核对 → Host 与 Client 实现，已完成。
- 工具链、核心、Host、Client、renderer 已完成并通过分离 scope 验收。
- 最终 `vp run test`：159/159 通过；`vp check`：49 个文件无格式、lint 错误或告警；`vp run verify:client`：IIFE bundle、ModuleLoader id、locale 和两个 slot 注册通过；renderer smoke 输出 SVG。
- Plugin Manager 已用 `https://registry.npmjs.org` 安装本地 bundle，结果 `application: applied`；`list_plugins` 显示 `include:dsh-electronic-schematic` active/enabled。Host service injection、Reader 非法 IR fail-closed 和 IR render_request 支持均在安装前修复。
- agent-browser 曾访问现有 URL，但需要 DSH web authentication；受控可见 Chrome 在本机提前退出，未取得可用 DOM/CDP 会话。因此安装和静态/自动化验证已完成，GUI视觉验收仍待用户在已认证页面确认。
- 下一步：用户在 DSH Web 中重载/新建会话，打开“电路原理图”侧栏并执行 `/schematic {"action":"status"}`；如需要撤销本轮插件状态，使用最近的手动快照。

## 验收 type:goal

- vp 安装与构建成功，测试覆盖原型政策、歧义阻断、拓扑冲突、路由能力与恶意输入。
- commitlint 正反例验证中文 Angular 提交约束。
- bundle manifest、patch、locale、图标及发布文件清单完整。
- 只读 Reviewer 独立执行验证；真实安装状态与 GUI 观察结果分别记录，未验证部分明确列出。

## 已知工具限制 type:dead-end

当前会话未暴露 memory_* 工具，不能更新记忆插件白板、日志或技能库。本文件与后续交接文档是仓库记录，不冒充插件记忆。
任务板列表接口要求 owner/unowned 不可同时出现，而工具 schema 将两字段一并提交，列表调用失败；逐项 get/claim/complete 可继续使用，任务记录保留。
