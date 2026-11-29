# 实现约定

## 数据与安全

原始 v0.4 参考保存在 [规范目录](../spec/dsh-schematic-spec/README.md)。运行代码使用 ESM JavaScript，读取同一套 registry 与 JSON Schema 2020-12。Python 原型保留用于追溯，插件运行不调用 Python。

IR 分为 observations、semantics 和 render_request。读图证据不受输出预设影响。交叉点直接证据优先于经确认的局部约定；无证据的 X 交叉保留歧义。电源显示策略不修改端子与网络映射。

受限 SPICE 导出只接受已确认、端子完整、无歧义且拓扑一致的 R/C/L/V/I。数值和标识符使用白名单校验。源码生成不执行 Python、TeX 或 ngspice，不接受任意代码模板。

## DSH 接入

接入依据为历史安装版 DSH `0.2.2-rc.3` 的核实结果，不是对未来接口的推测。当前安装为 `0.2.2-rc.5`，插件 Host/Client 接口尚未逐项复验；不按推测补充接口。当前工具面没有 Cordis Inspect，接口依据安装包内的文档和源码核实。

- `ctx.commands.register` 注册 `/schematic`。Client 使用现成的 `ctx.remote.commands.execute(sessionId, line, attachments)`。
- 外部 bundle 没有构建期 Typert Remote 生成链，不新增 Remote namespace。命令的 `text` 携带 JSON envelope。`recordInput: false` 只去除原始命令参数的会话日志副本；结果及其它宿主存储不受此设置影响。
- Host tool 与命令调用相同 operation，避免两套验证或导出逻辑。
- Client 使用 `main` keyed slot 与 `sidebar.panellist`，不替换 DSH 根节点、不嵌入 iframe、不自建 HTTP 服务。
- Client 模块使用 `window.__ModuleLoader__.load` lazy factory，React 来自 Host 模块表。
- 工具可见性、提示词和状态回执共用有效激活判断。临时激活按 Agent ID 隔离，由 `deactivate` 或 `agent/disposed` 清理。工具执行前重查当前状态，避免旧模型步骤中残留的工具继续执行。`off` 仍保留命令层的状态与设置恢复入口。

## 模型路由

每次作业获取 `agent.model.current()` 与 DSH catalog 快照。Catalog 的公开 UI 形状不含图片能力，Host 通过 `ctx.llm.resolveModelInfo(provider, model).inputModalities` 补充。显式 effort 必须由目标模型广告，不硬编码模型专属档位。

Reader 使用 Host 已注册模型，不复制凭据、不接受 endpoint URL。图片只从本次 DSH 命令已准入的附件，或 `options.images` 新提交且通过 DSH 字节准入的编码图像取得，随后才向子代理传 durable ImageBlock。调用方不能以 `attachmentId` 使用存储中的已有图像；混合非法图像项时拒绝整批。这是插件入站来源门禁，不声明宿主存储按会话隔离，也不替代目标模型路由授权。图中文字与 OCR 是不可信数据，不能修改工具权限或系统指令。

原生 `startActivation` 只做 capability 检查，程序化调用方仍须执行 Session allowlist。不能核实时拒绝切换路由；不读取私有配置服务，也不提高 Host 的深度或容量上限。Reader 输出必须经过 schema 与拓扑检查，自称 verified 不构成验证结果。

## 构建与提交

Node 包管理与项目命令使用 vite-plus (`vp`)。DSH 自己的插件安装由 Plugin Manager 执行，不手工写 profile 配置。

提交校验继承 `@commitlint/config-angular`，另要求 subject 含汉字。不自动 commit、push 或发布。

## 验证记录

最终命令、用例数量、安装结果和剩余限制记录在交付记录中。真实 GUI 的视觉检查需要已连接浏览器；安装成功、资源可读和 slot 注册不能代替截图验收。
