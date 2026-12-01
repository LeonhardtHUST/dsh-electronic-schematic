# 锁定 DSH 的安装与卸载验收

依据 [PRD §13.3 和 §15](../spec/delivery-v1.0/DSH-Schematic-PRD.md#133-必须运行的验证)。本页是操作规程，不是已执行的验收记录。当前安装版 DSH 为 `0.2.2-rc.5`（历史接口依据为 `0.2.2-rc.3`）。Windows 专用 profile 的安装/加载/工作台/卸载已在第 86 轮完成，见[第 86 轮 Windows 段](#第-86-轮-windows-宿主验收)；用户 web profile 的命令/模型路径仍未验收；第 82 轮已在隔离 web-template profile 完成一次冒烟，第 83 轮用干净 HEAD 归档完成 `--from` 安装/加载，见[第 82 轮隔离宿主冒烟记录](#第-82-轮隔离宿主冒烟记录)与[第 83 轮归档安装与加载](#第-83-轮归档安装与加载)。

候选包不再固定为某一历史归档：用仓库的一键脚本现场构建打包并安装（`vp run install:plugin -- --profile <名>`），记录脚本打印的归档路径、字节数与 SHA-256，并复算核对。第 72 轮归档摘要 `5ed29f48…` 只用于历史记录，本机已不可取得，不得当作当前候选包。第 83 轮从干净 HEAD `57935d4` 构建的候选归档为 229,294 字节、SHA-256 `18b0debc3aea514119c38544704ba16229daab34be2af088ee2be26588f163a2`、108 个普通条目；该摘要只对应本轮产物，重新打包后会变化，验收以脚本现场输出为准。包内文档是打包时的快照，不适用于新归档。

## 开始前

- 先确认验收平台、DSH 版本 `0.2.2-rc.5`、获授权的测试 profile 和专用新会话。安装、重启、移除分别确认本次操作范围；插件状态会影响整个 profile。优先使用专用验收 profile；若原有同名安装未获准替换，停止，不影响既有会话。操作前创建配置快照，确认覆盖本次测试 profile 的安装引用与配置，并记录恢复方式。卸载不等于还原所有配置，也不应删除用户 IR 或聊天。
- 取得候选包：在干净工作树运行 `vp run install:plugin -- --profile <名>`，脚本依次执行 `vp run verify:client`、`vp pm pack`、`dsh plugin add`，并核对 profile 清单、bundles、`--dump-config` 与已安装 Client 摘要；也可先独立打包归档，再用 `--from <tgz>` 安装（此时脚本不比对本地 Client 摘要，须自行核对来源与摘要）。对实际取得的文件复算 `sha256sum -- "$pkg"`（Linux）或 `Get-FileHash -LiteralPath $pkg -Algorithm SHA256`（PowerShell），与脚本输出不一致时停止。文件名及 `0.1.0` 不能区分历史候选包。脚本只覆盖构建、打包、安装与组合校验，不替代命令、面板与卸载验收。若验收入口只支持链接本地目录，须另记为目录安装，固定目录的源码与构建身份，并保留归档安装为未测；不能用可变工作树替代归档。隔离验证时显式传 `--dsh-home`，避免缺省值写入真实 DSH home；安装成功但校验失败时用 `dsh plugin --profile <名> remove dsh-electronic-schematic` 回退并保留失败输出。
- 只使用宿主支持的安装途径及其返回的条目标识；一键脚本内部也只调用官方 `dsh plugin` 与 `--dump-config`，不手写 profile 清单。无受支持入口、无权限、待批准构建脚本或缺少可用浏览器时，记录对应步骤未测；不通过 shell 手工装进 profile，不读凭据、个人会话或启动独立浏览器来获得页面访问。

## 仅准备候选归档（不安装）

```sh
out=$(mktemp -d)
vp run verify:client && vp pm pack --pack-destination "$out"
```

保存 `pack` 状态、归档字节数和 SHA-256；用 `tar -tzf` 检查真实清单，提取并复算 Client 摘要。两个 locale 的 `meta.detail` 指向包内 `docs/DETAIL.md`；运行时须有 Host、Client、图标、原型运行资产（schema、registry、prompts、examples）。`docs/evidence/`、验收答案、原型测试与后端执行示例不入包。使用仓库最小依赖解包测试不等于 DSH 安装；即使包内无答案，目录链接或 Reader 文件工具也可能读到工作区答案。`install:plugin --dry-run` 不产包，实跑安装脚本则会尝试修改目标 profile。

### 本轮精简归档检查点

从包含交点复核界面的暂存/工作区版本打包，非签名发布。打包器自动附带原型 README；精简归档普通条目从旧清单的 280 降为 73，实测 144,268 字节，SHA-256 `94c433e17accfbc8b90874addbb01d66886fdd1cc58210946a50095354fc13cd`。包内 Client 与本地同为 50,998 字节、SHA-256 `01983c82e5577e090132e308505f0a8c3903347d892701fd917101fa81d27263`。两个 locale 均指向存在的详情文档；确认无验收素材、历史执行脚本、原型测试和缓存。在临时目录解包后借用仓库依赖，实际导入 Host entry、调用 `examples`、`validate`、Default SVG，并读两份 Reader Prompt，均成功。此检查未安装包、未调用 DSH 命令或模型；之后修改了 Reader 附件入站逻辑并复打包：附件门禁检查点的本地未安装候选为 144,412 字节、73 项普通文件，SHA-256 `a990aa70f735702639ed54cb10100ff4d1edfded570b0353804e995a7498a907`；实际归档中 Reader、角色、复核源码、Client 及详情文档均与工作区逐字节一致。文件名/版本不能区分构建，安装前仍需复算。

## 安装与加载身份

1. 保存脱敏安装结果的 `application`、警告、包标识及操作时间。`restart-required` 不是已加载；替换已装包时须在授权后重启，确保载入新的 JavaScript 模块。`failed`、`overridden` 或仍待重启时，不继续声称已生效。使用一键脚本时，同时记录其 `action`（`installed`/`replaced`）、归档摘要与组合校验结果；`action=replaced` 同样需要重启。
2. 用获授权的宿主检查能力确认实际插件 Fiber 及其报告的 `packageDir`。若能只读检查该目录，对照下表计算摘要。文件摘要只能证明目录里的文件；仍需重启后观察实际行为。若宿主无法提供已加载目录或无法确认 Client 模块，记录该部分未验证，不从 profile 路径猜测。仅显示 `active`、同名版本或不变的 slot ID 不构成新包证据。第 82 轮修复后的 Client 为 45,618 字节；第 63、66、72 轮记录的 45,600 字节与旧摘要也只证明历史构建。新归档以本次实测 SHA-256 为准。
3. 在专用会话运行 `/schematic {"action":"status"}` 与 `/schematic {"action":"examples","options":{"name":"rc"}}`，分别记录成功 envelope、插件标识和返回的 RC 示例。任何探针若不会被宿主识别为本地命令、可能发给模型，则停止，不把命令文本作为普通聊天发送。命令状态或示例可用只证明操作存在，不能区分历史版本。

| 当前运行时文件             | SHA-256                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `index.js`                 | `40f8bb2b8f54320614dd6c38c9078d86485934b28d75159538bd62005321c6bd` |
| `src/core/topology.js`     | `b483efca6a523c3242633bfd31b548416e212d1bd2f5241115c1dc347c77a8bc` |
| `src/render/index.js`      | `3d24b628a76c2dbd6366acf211fb20f10e47b68e90ee3b63796b2684ea9edfb4` |
| `src/render/logic-gate.js` | `e697a50ec7ac64b31c13342d4b2e1b546169298654bd49ba5a09753d49be8492` |
| `dist/client.js`           | `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253` |

## 第 82 轮隔离宿主冒烟记录

2026-11-25 在 Linux/WSL2 的隔离 `DSH_HOME=/tmp/dsh-host-e2e.eh3hYA` 中，用 shipped web 模板创建 profile `host-e2e`（`--from-default-profile web`），以 `scripts/install-plugin.mjs --profile host-e2e --dsh-home <H>` 安装（`action=installed`、5/5 校验），并用 `DSH_HOME=<H> dsh --profile host-e2e --no-open --host 127.0.0.1 --port 3099`（DSH `0.2.2-rc.5`）启动。未接触用户 `/root/.dsh/profiles/web`，未重启用户实例。

该隔离 profile 已完成的宿主路径观察：

- 安装与 Client 激活：修复 `remote.commands` inject 后，插件 entry `enabled`，Client 无激活错误，侧栏出现 "Schematic workbench"。
- 工作台：面板可打开；示例 Refresh 显示 rc/ambiguous；Validate 返回 `valid: true`、`errors: []`、拓扑与 fingerprint、IR。
- 预设与严格门禁：rc 示例从 Host default 切到 `ieee-classic`，两次 Render SVG 均完成且拓扑指纹均为 `8a224f2f…`；切到 `gbt-strict` 后 Render SVG 返回 `Action failed`、`SYMBOL_UNVERIFIED`（无 bundled verified 图元），属预期 fail-closed。
- 交点与下载：ambiguous 示例 Validate 返回 `valid=true`、`safe_for_full_netlist=false`，Export netlist 以 `unresolved crossings: x1` 拒绝；以 `Disconnected` 确认 x1 成功后 revision 0→1（`fdcdf004…`→`a115e49f…`，history 记录 `crossing-confirmation`/`user-confirmation`），重新 Validate 仍为 `provisional`、netlist 仍拒绝；rc 元件 CSV 经工作台实际下载 288 字节（C1/R1/V1）。
- 状态与激活：工作台 Status 返回插件标识、`active=false`、`activation=auto`、profile 持久化、`config.valid=true` 与 `spawn/catalog/renderer` 能力；Activate 返回 `active=true`、`tools=["schematic"]`，Deactivate 返回 `active=false`。另以工作台 Save settings 将 activation 设为 `off`（`saved=true`、`persistence=profile`、`config.activation=off`），Validate 返回 `SCHEMATIC_DISABLED`；恢复 `auto` 后 Validate 恢复 `valid=true`。未验证模型步骤中的工具可见性。
- 聊天命令：`/schematic {"action":"status"}` 因隔离 profile 无模型配置、Send message disabled，命令未发出，仍算未测；工作台 Status 按钮已返回同一 status 操作的回执。
- 命令链（真实 Host Remote）：Generate validation report、Export component CSV（C1/R1/V1）、Run ERC checks（`certified=false`）、Prepare simulation request（`source_execution=not-executed`、`status=ready-for-authorized-runner`）、Export netlist（含 `.end`）、Render SVG（data URI 预览）均完成并返回回执；Execute backend render 返回 `SANDBOX_DENIED`，符合 fail-closed，不是真实后端执行。
- 卸载清理：`dsh plugin --profile host-e2e remove dsh-electronic-schematic` 后 profile 依赖为空、bundles 仅 base/web-app、插件目录消失、`--dump-config` 无插件；重启后无工作台与插件 entry、无相关 console 错误。

逐项缺陷、命令与结果见[第 82 轮检查点](CHECKPOINT-82.md)。该记录不替代用户专用 profile、Windows、`/schematic {"action":"status"}` 命令（本轮因无模型未发送）、真实模型/Token/角色、真实 CircuiTikZ/Schemdraw/ngspice、Reader 真图或严格符号的完整验收（`gbt-strict` 只验证了拒绝，无 verified 图元）；报告与 ERC 不是标准认证，仿真只是请求准备。

## 第 83 轮归档安装与加载

2026-11-25 从干净 HEAD `57935d4` 构建候选归档（229,294 字节、SHA-256 `18b0debc…`、108 个普通条目），在隔离 `DSH_HOME=/tmp/dsh-archive-e2e.binHPm` 的 web-template profile `archive-e2e` 中验证：

```sh
DSH_HOME=<H> dsh --profile archive-e2e --from-default-profile web --dump-config
vp exec node scripts/install-plugin.mjs --profile archive-e2e --dsh-home <H> \
  --from .dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz --json
DSH_HOME=<H> dsh --profile archive-e2e --no-open --host 127.0.0.1 --port 3099
DSH_HOME=<H> dsh plugin --profile archive-e2e remove dsh-electronic-schematic
```

- 安装结果 `action=installed`；5 项检查中 4 项 pass，`client_artifact=skip`（`--from` 按设计不比较本地 Client 哈希）；已安装 Client 独立复算 SHA-256 为 `10e5731b…`，与本地构建一致。
- 归档内容经核对：105 个可对照 Git 的文件与干净 HEAD 逐字节一致，`package.json` 仅打包重序列化，`LICENSE` 仅换行差异；详见[第 83 轮检查点](CHECKPOINT-83.md)。
- 启动 DSH `0.2.2-rc.5` 后页面 DOM 含 "Schematic workbench"，`__DSH_BOOT__.entries` 含 `dsh-electronic-schematic`；本轮未在页面执行命令或模型步骤。
- 卸载后 profile 依赖为空、bundles 仅 `@deepseek-ai/dsh-base`/`@deepseek-ai/dsh-web-app`；实例已停止。
- 逐项命令与限制见[第 83 轮检查点](CHECKPOINT-83.md)。该记录不替代用户 web profile、Windows、真实模型/后端或完整命令/面板验收；`--from` 不比较本地哈希，归档摘要会随重新打包变化。

## 第 84 轮用户专用 profile 冒烟（Linux）

在真实 DSH home 新建专用 profile `schematic-acceptance`（shipped web 模板），用安装脚本安装（5/5 校验，归档 417,916 字节 / SHA-256 `f39e7626…`），启动 3100 端口后页面 DOM 含 “Schematic workbench”、boot entries 含插件；随后官方 remove，依赖/bundles 清空，实例停止。该 profile 不是用户 `web` profile，未登录模型，未执行命令、面板交互、Reader 或 Windows 验收；只补强安装/加载/卸载路径。

## 第 86 轮 Windows 宿主验收

2026-11-26 通过 WSL2 interop 访问 Windows DSH Desktop 自带运行时（DSH `0.2.2-rc.5`、Electron `44.7.0`、Node `v24.21.0`）：

- 在 `C:\Users\<user>\.dsh` 创建专用 profile `schematic-acceptance`（shipped web 模板），未改用户 `desktop` profile。
- 从 tarball 安装 `dsh-electronic-schematic@0.1.0`（SHA-256 `4dd0a484…`），依赖 `file:D:/...tgz`；pnpm 解析 7 个依赖；Client 45,618 字节 / `10e5731b…`。
- 启动 Windows Web（`--host 172.18.224.1 --port 3201`）后，页面 DOM 含 `Schematic workbench`、`IR document`/`Ready`，boot entries 含插件；截图见[Windows 宿主证据](evidence/windows-host/README.md)。
- 卸载后依赖为空、bundles 仅 `@deepseek-ai/dsh-base`/`@deepseek-ai/dsh-web-app`；测试服务停止。

未测：专用 profile 无模型 provider，未发送 `/schematic` 命令/Validate/Reader/设置；未测 Desktop 窗口内面板；未在 Windows 执行真实后端或 ngspice。

## rc.5 临时 profile 归档复验

在新建 `DSH_HOME` 下初始化两个独立 web-template profile，用官方 `dsh plugin` 经[一键安装脚本](../scripts/install-plugin.mjs)安装归档，未启动 Web 服务、未改用户 profile 或读取凭据。`--from` 安装的工具内四项校验通过；脚本未比较本地构建的 Client，另手工逐字节比较归档与安装目录中的入口、补丁、配置/激活/Spawn Host 文件及 Client。未将组合树可见等同于已加载页面。

- `a376fd8` 归档（150,549 字节、SHA-256 `a40184a41a339458993f00d6d21ce13d99e65bd2d695941bb83e91cf3ff501f2`）安装后第一次从包入口应用完整 Config schema。未配置的 Reader 路由字段被填成空字符串，早先代码把两个全空路由投影成无效对象，默认 Reader 返回配置校验错误。
- 修复归档（150,666 字节、SHA-256 `04698f8c00b60f811483df04c223e4570b03a14d9a16bea90a937c4290822a0f`）仅忽略全空路由和空的默认 effort/preset 占位；半填路由、缺字段的显式路由或显式 effort 仍然拒绝。新 profile 中通过同一探针。
- 两个 profile 均用 `dsh plugin remove` 移除；包路径消失，各自的 `--dump-config` 与安装前逐字节一致。未运行 live HMR、页面卸载或用户配置恢复。

复验命令：`vp exec node scripts/probe-dsh-agent-loop.mjs --native-reader --installed-from <明确授权的临时-profile-绝对路径>`；先确认包来源及摘要。探针从显式 profile 的 `node_modules` 解析真实 Host 入口，挂载其 schema 和依赖声明到隔离 Context，走真实 Reader 命令和原生 Spawn，模型和目录服务仍为替身。不是完整 web-template 启动，不测试真实模型、工作台或人工确认。

上次[合成闭环归档复验](evidence/installed-synthetic-review/README.md)以 `e6d6dd9` 候选包完成正式安装、Host/Client 字节核对、实际原生 Reader 的同文档合成确认与重绘、取消和卸载；没有改用户 profile 或启动浏览器。

[本地对照图归档复验](evidence/installed-local-review/README.md)用已安装 Client 和 Host 回放 Remote 命令信封，14 项通过。更新的[结构化文本制图候选](evidence/installed-text-authoring/README.md)独立构建打包，在临时 profile 安装并复跑 16 项 Client 回放、文本原生命令/工具一致性及 Reader 的 11 对命令；确切候选源码快照另通过 1,121 项全量测试。两次均用官方卸载恢复原组合。此处是替身浏览器、内存传输和假适配器，不是已连接页面或真实模型；候选均非签名发布。

## rc.5 请求历史的释放边界

[假适配器实测](TOKEN-BASELINE.md#启用系统提示历史时的轮末边界)确认：已释放且请求头已恢复轻工具时，宿主投影仍可能保留旧工作台提示和延迟工具声明。现已在插件的提示组装与准入钩子中对重工具退出请求做一次性序列重建；三种工具更新能力的 rc.5 假适配器复验通过。[新候选归档](evidence/t16-three-arm/installed-request-series.json)在独立 WSL profile 经 rc.5 通过 5/5 安装检查，归档 80 个文件与安装目录一致，按官方卸载后组合逐字节恢复。安装版的 16 项 Client 回放、文本与 Reader 原生回放及三种请求历史能力复验均通过。未启动替代 Web 服务，也未更换现有 Web；旧会话历史、真实路由与缓存成本未测。

## rc.5 有界自动激活

`auto` 只在 `agent/inbox/claimed` 检查当前认领消息：限非委派 Session 中 DSH 标为 `source.kind=user` 的直接中英文请求，首个文本块不超过 2,048 字符。判定只读宿主 Session 头的 `origin`、`parentSession`、`delegationDepth`；`source.kind=user` 不是人的身份认证。没有扫描 Session 历史、打开图片、触发 Reader、调用模型或记录输入。输出偏好不参与判定；未匹配时仍可手动启用。

自动状态以实际 Agent/Session 对象及轮次识别，`turn/end` 后释放，取消、idle 和 dispose 也阻断后续使用；手动启用不随轮次释放。锁定版先解析工具、组装提示，才进入 `agent/pre-step`。因此首个步骤可见重工具，但执行前必须由下游接受的消息再次通过路由；若候选被剔除或改成非电路请求，禁止工具执行并清空后续组装，**不能收回已经冻结的那一次工具声明和提示**。自动状态不是授权，也不绕过宿主限制或执行门禁。

设置 `DSH_INSTALL_DIR` 为 rc.5 安装目录的绝对路径后，运行 `vp exec node scripts/probe-dsh-auto-activation.mjs`。使用实际 Cordis、工具和提示服务，结合合成 Agent/Session 事件验证普通聊天隐藏、直接请求首步放行、同轮保留、跨会话隔离、轮末释放及被移除消息对应的陈旧工具拒绝。该命令不启动实际 AgentLoop 或模型。

用同一锁定安装运行 `vp exec node scripts/probe-dsh-agent-loop.mjs`，另验证实际 AgentLoop、原生工具执行器和内存 Session。仅在隔离 Context 装载本探针所需服务及项目 Host `apply`，不加载生产 profile 或发布包。固定假适配器在直接请求之后发出一条已知的本地 `render` 调用，实际返回 Default RC SVG；下表来自适配器调用边界与 Session 终止事件，不是假造的工具清单。

| 输入轮次                   | 适配器请求次数 | `schematic` 重工具 / 当前提示 | 终态      |
| -------------------------- | -------------: | ----------------------------- | --------- |
| 普通聊天                   |              1 | 无 / 无                       | completed |
| 直接原理图请求，含工具续步 |              2 | 两步都有 / 两步都有           | completed |
| 下一轮普通聊天             |              1 | 无 / 无                       | completed |
| 下游拒绝的直接请求         |              0 | 未向适配器发送                | blocked   |
| 拒绝后的普通聊天           |              1 | 无 / 无                       | completed |

这只证明当前请求的重工具声明与提示段，不表示已删除前轮历史消息或工具结果。不测真实模型能否理解指令、provider wire、计费 Token、已安装工作台、真图或外部后端执行。

## P1：可选角色的原生 Spawn

`vp exec node scripts/probe-dsh-agent-loop.mjs --native-role` 在独立 Context 加载发行版 SubagentRuntime 与进程内 Spawn，并仅为本探针启用可选角色。父 Agent 的实际原生工具执行器派发 `topology_auditor`；子 Agent 在不同 Session 中收到 RC IR，不含父会话里的示踪文本。子作业以同路由的本地假适配器返回固定 JSON，父作业回执为 `parent_route`、`completed`、`provisional`、`notMerged`。

**实测的权限边界**：该子请求不见 `schematic` 重工具，但看得到挂在同一 Context 的无操作工具标记。这证实独立 Session 不等于工具隔离；没有调用标记，未挂载文件读写、凭据、命令执行或外部代理工具。此探针不证明生产 preset 的最小权限、正常 Reader 图片派发、真实模型、预算或取消。启用角色并不改变默认关闭策略。

同一探针还直接派发以 `Please draw this schematic.` 开头的合成 Spawn 任务。旧代码实测会暴露重工具及提示，因为 rc.5 为这类程序化请求标记 `source.kind=user`；新增 Session 元数据门禁后两者都未暴露，无操作全局标记仍可见。独立种子会话（普通 fork）及显式激活规则不受本门禁影响；该自动激活门禁本身不是所有程序化入口的身份识别、深度限制或最小权限。

### rc.5 原生子会话权限与逐请求上限探针

[隔离实验](evidence/native-spawn-policy/rc5-probe.json)额外启动一个原生 Spawn：预留子 ID，`agent/created` 按该 ID、父会话和深度确认目标，在 `child.ctx` 注册 `tools.restrict({ allow: [] })`。同一子会话的两次适配器请求均无工具声明；假适配器故意请求未声明的无操作标记，原生执行器返回错误，标记处理函数实际进入次数为 0。父会话在受限子会话运行期间仍可查到标记；另一个未受限原生子请求也有标记。`agentOptions.maxTokens: 128` 在两步均到达本地假适配器、未传给父请求。这只说明 **逐请求的 Host 参数传递**，不证明提供商执行上限、累计上限、重试费用或账单。

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-agent-loop.mjs --native-role --scoped-policy-probe
```

实验未改生产 Reader/角色权限，也没有挂载文件、命令或网络工具。不能用限定深度、前置提示或成功后的工具统计代替限制。

### `delivery: caller` 冷恢复反例

在 rc.5 的临时 JSONL 存储与原生会话查询上，用合法的纯文本回复重做范围限制实验。第一次运行，无工具声明且本地假适配器收到 `maxTokens: 128`。销毁该 Agent 实例并确认日志存在后，父 Agent 通过宿主 `sendMessage` 冷恢复同一子会话；实际获得新 Agent 实例，委派深度仍为 1，但全局无操作标记重新可见，`maxTokens` 不再传递。见[脱敏回执](evidence/native-spawn-policy/rc5-cold-resume.json)。故 `delivery: caller` 只改变交付方式，**不能当成一次性、不可恢复的会话**；临时注册和逐次启动参数不能保证持久的最小权限。试验中人为请求未声明工具的变体会被 rc.5 持久日志读取器拒绝，不用于干净冷恢复对照。

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-agent-loop.mjs --native-role --scoped-policy-probe --cold-resume-probe
```

### 命名受限 preset：冷恢复正对照

同一个探针改用原生 AgentPresetRegistry、Loader 和仅测试用的 preset。其 scoped 插件用 `tools.restrict({ allow: [] })` 隐藏工具，由 `agent/request` 每步请求不超过 128 个输出 Token，保留更低的既有限制。**不**靠 `agent/created` 重新安装临时策略，也没有给 Spawn 传 `agentOptions.maxTokens`。首次请求和冷恢复后的请求均无工具，原生工具查找也找不到标记；父会话不受影响。注销 preset 后尝试恢复得到 `NOT_RESUMABLE`，没有新 Agent 或适配器请求；以相同定义重新注册后，恢复成功且缺 preset 时的消息未进入上下文。[脱敏回执](evidence/native-spawn-policy/rc5-preset-resume.json)

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-agent-loop.mjs --native-role --scoped-policy-probe --preset-resume-probe
```

该实验使用临时原生日志和内存中的 preset 定义，不更改已安装插件或用户 profile。恢复按 preset **当前定义**而非历史代码执行。

### 同名 preset 替换时拒绝冷恢复

另在 preset 之外注册隔离 Host 创建门禁，检查目标子 Agent 实际绑定的活动模块，而非只检查 preset 名称。将原受限定义注销，再登记同 ID、空插件列表的可用定义：宿主确实进入创建门禁，随后 `sendMessage` 返回 `NOT_RESUMABLE`，未留下新 Agent、未派发适配器请求；重装原定义后仍能完成冷恢复，两个拒绝分支的消息均未入模。[脱敏回执](evidence/native-spawn-policy/rc5-preset-replacement.json)

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-agent-loop.mjs --native-role --scoped-policy-probe --preset-replacement-probe
```

这只验证**模块列表变化**的拒绝。检查发生在 preset 代码加载之后，不是代码沙箱，也不认证同一模块 URL 下的文件字节、配置或用户是否卸载门禁。此门禁只在探针挂载；生产接入仍需绑定受信定义及后端，并验证跨进程恢复、取消／故障、实际提供商执行与作业总预算。

Reader 和可选角色另向实际 Spawn 提交 `maxDepth: 1`，依赖宿主 `depthLimit` 能力。探针从实际深度为 1 的子 Session 执行 `/schematic` 拓扑审计，宿主拒绝再派发，返回 `SPAWN_DEPTH_LIMIT`，没有孙代适配器请求；根会话的 Reader 和拓扑审计照常。没有深度能力时不派发，也不换未经核验的执行路径。此限制只管本工作台的 Spawn，不能隔离其他已装工具或限制宿主自身的调用。

成功的 Reader/角色作业可附 `job.usage`：启动前按新分配的子 Session ID 和父会话身份监听原生 `assistant/message`，只累计宿主回报的 `outputTokens`，并同时返回观察与回报消息数。数据缺失或不可安全累计时不返回用量，不假报零。两种原生探针均把假适配器提供的 23 个输出 Token 接到对应作业；单测覆盖子会话交错、缺失及溢出。新增候选归档 SHA-256 `9c7b29ff993e6b3a9032222fe91aaac6204cb9226f53581deed774ec72f0ac4a`；临时 profile 安装后以包入口复验 Reader 回执，卸载恢复原组合。取消早于结果交付时不返回迟到的结果或用量；这不抹除由宿主已记录的调用。此回执不是全量用量或账单（不能覆盖未产生助手消息的请求，也不统计输入、缓存或价格），不代表实际模型消耗或总预算，不替代 T16。

## T17：发行版 Loader 重载期间的 Reader 作业

```sh
vp exec node scripts/probe-dsh-job-remount.mjs
vp exec node scripts/probe-dsh-job-remount.mjs --scratch-profile
```

将 `DSH_INSTALL_DIR` 指向锁定版绝对路径。探针在全新 Cordis Context 加载 DSH `0.2.2-rc.5` 的命令和附件基类、Cordis Loader `1.1.0`，用不落盘的 `cordis:` 入口和真实插件配置 schema 挂载项目 Host。目录、附件存储、Session 事件收集和 Spawn 为替身。无参数模式不挂载 Include 或 ConfigEditor。两种模式均不访问真实用户 profile、不调用模型。

- A 用两张合成图派发，来源 `main_session`，effort `high`，搁置假子作业的完成回执。
- 用实际 Loader 把同一入口改为 B；插件重新 `apply`。新 `settings` 命令读到限制 1 张及显式 `low`；在 B 下两图被插件拒绝且不派发；单图作业使用 `dsh_catalog`/`low` 并先完成。父模型和 effort 始终不变。
- A 延后完成，仍为 `main_session`/`high`，两个作业的 `configHash` 不同。再重载到停用配置，新 Reader 在派发前返回 `SCHEMATIC_DISABLED`。六对命令生命周期 ID 完整，两个子作业都是替身。

当前树在 rc.5 上复跑同一探针，得到相同结论（6 对命令、`remounted: true`、停用后新 Reader 在派发前拒绝），[脱敏回执](evidence/t17-remount.json)。仍是内存替身，不含真实模型、真实附件存储或浏览器。

`--scratch-profile` 用全新临时 profile 和 home，挂载发行版 root Include 和 ConfigEditor，通过真实 `/schematic save_settings` 保存 B 和停用状态。A 等待期间，越界上限先被拒绝，patch 字节和插件挂载次数均不变；随后 B 落盘并重载。移除根 Include 后，重新从磁盘挂载仍读到单图上限、`low` 和停用状态。实测十对命令配对；无参数原探针仍为六对。退出时清理仅本次创建并校验路径的临时目录。不启动 Web 服务或用户 profile，也不把重新挂载视为独立进程重启。

这仍不证明实际中止/保留原生子代理、真实模型请求或已连接页面的 T17。这里的“派发前拒绝”不撤销命令入口可能已经接收的附件。

## 工作台与新增行为

1. 在已连接、获授权的 DSH 页面确认「原理图工作台」侧栏与主面板都可访问。在面板选定本次专用会话后，从源码提交 `d093774` 取得[合成混合逻辑门 IR](../tests/fixtures/mixed-gates.ir.json)（安装包不含此夹具），记录所用文件的 SHA-256。导入后先校验，再选 Default 和 SVG 做预览。记录输出报告的 AND/OR `logic_shape: distinctive-shape`、A/B/Y 端子映射、`source_execution: not-executed` 及候选警告；检查面板无加载错误、标签可读，必要时人工下载预览 SVG 并保留原文件。该新增行为用于区分旧 Host；不能仅凭它确认 Client 字节或标准符合性。打开「高级」，在 AND/OR 位号选 `U1` 后选 IEC，重新预览应仅把 U1 改为矩形，报告 `symbol_override_scope: instance`，拓扑指纹不变。再选「继承」应恢复原样；重新导入同一 IR 后旧位号覆盖不保留。记录真实页面操作，不用本地事件回放代替。
2. 在夹具的单独副本中把电阻 `R1` 的 `power_unit_connections` 设为 `false`，仅运行校验。当前候选应返回 `data.valid: false`，错误定位包含 `R1.power_unit_connections`；第 66 轮及更早候选没有此检查。保留脱敏结果，然后恢复原夹具。不要用外层命令成功标记代替 `data.valid`，也不对该副本执行绘图后端或仿真。
3. 记录当前语言、主题、可见入口、成功或错误码及证据路径。若页面没有显示工作台或不能完成请求，记录实际失败；静态构建、截图及 Host mock 不能代替已连接页面。回执下载按钮只有在存在合格的执行结果时才出现；安装冒烟不运行后端，不判断该按钮已可用或保存成功。

## 卸载、恢复与归档

1. 仅在明确授权的测试 profile 中，用宿主支持的移除入口移除此候选 bundle，不把停用当作卸载；一键安装脚本不执行卸载。按宿主要求重启或刷新后，记录 bundle 条目及原插件 Fiber、工作台侧栏与主面板已移除。用宿主命令列表或获授权检查确认 `/schematic` 不再注册，不把未知斜杠命令发给模型；若可检查，也记录原工具和提示段注册已清除。
2. 核对专用会话的验收产物仍可取得、未影响其他插件与会话；保留失败或需重启结果。若测试前明确允许替换原插件，按授权范围使用宿主支持的恢复途径恢复原状态，并单独记录恢复结果。不得直接编辑或删除 profile 文件。
3. 每个平台独立留档：日期和时区、宿主与 OS 版本、输入归档摘要或固定目录身份、安装/重启结果、加载身份核对、命令与面板结果、卸载及恢复结果。对每项标记已实测、失败或未测，并附脱敏的输出或证据路径。第 82/83 轮在隔离 Linux web-template profile 完成冒烟；第 84 轮完成 Linux 真实 DSH home 专用 profile 安装/加载/卸载；第 86 轮完成 Windows 专用 profile 安装/加载/工作台/卸载。用户 profile 的命令/模型路径、Windows 命令/Desktop 窗口与 Windows 后端执行仍缺，不替代 T01/T18 的真实渲染或其他 PRD 退出条件。
