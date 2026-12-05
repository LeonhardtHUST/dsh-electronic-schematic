# dsh-electronic-schematic

DeepSeek Harness 电路原理图插件，基于随附的 v0.4 双向 IR 规范。工作台用于编辑 IR、核对交叉点与连通性、选择输出符号及电源显示方式，并生成有限范围的网表和绘图源码。

## 开发

需要 Node.js 22.18+ 和 [vite-plus](https://viteplus.dev/guide/)。所有 Node 包管理和项目命令都通过 `vp`：

```sh
vp install
vp run test
vp run build
vp check
```

运行时代码为 ESM JavaScript，不调用 Python。原始 Python 原型及其测试保存在 [spec](spec/dsh-schematic-spec/README.md)，用于核对行为。

## 安装到 DSH

先在仓库执行 `vp install`，随后任选一种方式：

- **插件页面**：在 DSH 的“插件”页面添加本地项目目录。目录中的 [bundle patch](cordis.patch.yml) 注册 Host 插件，Client 构建产物由 DSH 模块加载器加载。
- **一键脚本**：运行 `vp run install:plugin -- --profile <名>`（等价于 `vp exec node scripts/install-plugin.mjs --profile <名>`）。脚本依次执行 `vp run verify:client`（构建并校验 Client）、`vp pm pack`（归档写入 `.dsh-install/`）、`dsh plugin --profile <名> add <tgz>`，然后读取 profile 清单与 `dsh --profile <名> --dump-config`，并比对已安装 `dist/client.js` 与本地构建的 SHA-256。目标 profile 已有同名安装时自动替换（`action=replaced`），不要求先卸载。

`--profile` 必须显式指定；脚本不会从 `$DSH_PROFILE` 推断目标，以免在 DSH 工具环境中误装到当前生产 profile。常用选项：`--dsh-home`、`--dsh`、`--from <tgz>`（安装现有归档，跳过构建与打包，因此不比对 Client 摘要）、`--skip-build`、`--artifacts`、`--dry-run`（只打印计划与 profile 状态，不构建、不打包、不写 profile）、`--json`、`--no-verify`。归档以内容哈希命名；普通失败退出码为 `1`，用法错误为 `2`。脚本只调用官方 `dsh plugin` 与 `--dump-config`，不手工编辑 profile 配置。profile 的依赖规格会记录归档的 `file:` 路径，因此移动仓库或清理 `.dsh-install/` 后需重新运行脚本；需要固定位置时用 `--artifacts` 指定。

隔离或机器验证时请同时显式传 `--dsh-home <mktemp 目录>`：`--dsh-home` 缺省为 `$DSH_HOME` 或 `~/.dsh`，在 DSH 工具环境中就是真实 profile 根。经 `vp run` 调用时 stdout 会先出现 vp banner；需要严格单行 JSON 时用 `vp exec node scripts/install-plugin.mjs ... --json`，或只解析最后一行。安装成功但后续校验失败时脚本不会自动回滚，请用 `dsh plugin --profile <名> remove dsh-electronic-schematic` 移除并保留失败输出，再用 `--dry-run` 或 `--from` 复核。

只准备候选包时，在仓库根目录运行 `vp run verify:client`，再运行 `vp pm pack --pack-destination <已存在的输出目录>`。此路径不会安装插件；`install:plugin --dry-run` 不会生成归档。归档保留运行时的 schema、注册表、提示和示例，以及插件详情，不带验收图、模型回执、独立参考答案或历史执行样例。验收资料在源码仓库，目录链接安装不受打包清单保护；两种安装都不能把打包清单当作 Reader 文件权限。

安装成功不等于已加载：替换包后须在获准的宿主重启并核对新 Client。DSH `0.2.2-rc.5` 已有 [Linux 工作台冒烟](docs/CHECKPOINT-82.md)和 [Windows 专用 profile 的安装/卸载](docs/CHECKPOINT-86.md)证据，当前候选包的真实工作台与完整 Reader 闭环仍待实测，见[仓库验收规程](docs/HOST-ACCEPTANCE.md)。不要手工编辑 profile 或另起 Vite Web 服务器。

## 工作方式

- 工作台通过 DSH 的 main/sidebar slots 提供入口，UI 与 agent tools 调用同一 Host 操作层。
- 命令格式为 `/schematic <JSON>`，例如 `/schematic {"action":"status"}`。操作响应以 JSON envelope 返回；失败包含原因。
- IR 验证使用 JSON Schema 2020-12；拓扑检查独立处理导线、端子、带作用域的网络标签与交叉点。
- 输出预设与读图识别独立。电源显示只控制呈现，不移除语义 IR 中的供电连接。
- Reader 仅使用 DSH 已注册模型和原生子代理，作业固定模型、effort 与配置快照。Reader 和可选角色只接受一层原生委派，宿主不支持深度限制时不派发。图片/OCR 不可信，Reader 返回结果仍需验证。
- 可选的子会话最小权限：在 Host 配置里把 `subagents.roles.reader.preset_id`（角色同理）指向一个只挂载 `dsh-electronic-schematic/policies/child-policy` 的 Agent Preset 后，Reader/角色子会话不能调用任何工具。插件会核对 preset 已注册且子会话实际绑定，任一不符即以 `SPAWN_PRESET_UNAVAILABLE` 拒绝并释放子会话，不回退到继承父工具；未配置时行为与以前一致。
- `auto` 默认只向模型提供状态和激活入口。非委派会话收到「请绘制这张电路原理图」或 “Please draw this schematic” 等直接请求时，首个模型步骤可见重工具，轮次结束即释放。匹配不到时可手动启用；`explicit` 只靠面板或 `/schematic {"action":"activate"}` 启用。手动启用可用 `deactivate` 释放；`always` 始终启用；`off` 隐藏模型工具并拒绝新工作请求，保留设置恢复入口。

## 导出边界

工作台的「导出元件 CSV」和 `components_csv` 命令／工具操作均从当前 IR 导出 `components.csv`。信号端子、电源端子和独立供电子单元映射分别保存在 JSON 列中。元件表不确认连通性，也不解除 SPICE 导出门禁。打开不可信来源的 CSV 时，建议按文本导入各列。

SPICE 只支持具有明确 `spice_value`、有序端子 `1`/`2` 的 R/C/L/V/I。存在歧义、未确认连接、缺失端子、冲突网络、未观察到的引脚或不支持的器件时拒绝导出。网表没有自动补充模型、激励或分析指令。

绘图后端只生成其明确支持的符号和连通性。无法支持的器件或策略必须报错，不自动替换成看似相近的标准符号。生成的 Python、TeX 和 SPICE 都不会自动执行。源码编译及仿真需要另行配置相应环境并人工检查。

“GB/T Strict”“IEC Standard”等预设为待逐符号审计的候选。此插件不包含认证符号库，也不宣称符合任何完整标准。

## 安全与证据边界

- **严格预设失败关闭**：`gbt-strict`、`iec-standard` 等严格档位在存在未核验图元时返回 `SYMBOL_UNVERIFIED`，不会降级输出。单次调用可显式选择非严格预设，但 IR 内的 `render_request` 不能把操作者配置的严格档位换成非严格档位。
- **人工复核需凭据**：只有工作台的 `confirm_crossing` 在当前 Host 进程写出的复核记录才能授权导出与分析；自报的 `user_confirmation`／`resolution_status`、`validate` 现发的修订状态、跨文档搬运或被改判取代的旧记录都返回 `IR_CONFIRMATION_UNVERIFIED`。门禁位于操作分派层，对所有携带 IR 的动作生效。
- **证据按字节绑定**：归档 SVG、求解器输入输出与标准原件摘要都以 SHA-256 绑定原始字节；文本文件统一以 LF 检出，避免跨平台换行改变摘要。
- **不自动执行**：生成的 TeX／Python／SPICE 不会自动运行，仿真与机械后端执行需要单独的受信 runner 与授权。

## 提交规范

已配置 `@commitlint/config-angular`，并要求 subject 含汉字：

```text
feat(core): 增加交叉点证据校验
fix(reader): 拒绝未授权的模型路由
```

纯英文 subject 或不符合 Angular 类型的提交应被拒绝。安装依赖后由仓库级 commit-msg hook 校验；CI 也可使用 `vp run commitlint -- --from <base> --to HEAD`。项目不会自动 commit 或 push。

## 设计与进度

- [实施计划](PLAN.md)
- [实现约定与 DSH 接口](docs/ARCHITECTURE.md)
- [子智能体模型路由名录](docs/MODEL-ROUTING.md)
- [项目开发约束](AGENTS.md)
- [原始规范](spec/dsh-schematic-spec/README.md)

本节链接指向源码仓库；安装归档只保留运行资产和插件详情。

最终验证命令、安装结果和未验证范围以交付记录为准。没有已连接浏览器时，不能用构建成功代替 GUI 视觉验收。
