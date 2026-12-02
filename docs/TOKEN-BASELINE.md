# T16：十轮普通会话的 Token 对照

本规程用于采集 [PRD §9 和 §13](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 要求的真实证据。DSH rc.5 的 settled `assistant/message.data.usage` 与 `request/header` 已能投影出请求级用量和工具快照；[三组各十轮真实采集](evidence/t16-three-arm/README.md)已完成，T16 为限定 `PASS`。最终 provider wire 投影与 skill/symbol 归因仍未观察。

## 当前 Web 实例的新版采集边界

当前 `web` profile 的候选工作台已经完成真实 Reader 派发。T16 需要另外三个空会话，Reader 子作业的聚合输出量不能代替它。`0.2.2-rc.5` 的 Web `session.create` 不接受路由字段；模型选择器即使在空白会话、未发送首条消息，也会写当前 profile 的默认模型。工作台 `activation` 同样不是会话级。迁移后看到新建会话默认路由为 GPT，未切换默认值、未发送测试提示。须获准单独建立三臂环境并由部署方接入同一已注册路由，或获准在专用测试窗口临时改变当前 profile 的默认模型及激活档位并验证还原。后者须在每臂开始前与结束后核对已生效配置，并记录是否重载及对常驻会话的影响；在此之前不声明与原隔离规程等价。

## 新版隔离 headless 实测

用户要求停止 ego 后，改用独立 `DSH_HOME` 和授权的 OpenCode Go 路由。stock headless 虽能推理，但缺少工作台所需的 Session Controller：首采 30 轮的工具快照全空，阳性对照未通过，未出差值。补齐官方依赖后，从三个新会话各跑十轮：Host 核对 30 条规定文本与目标路由，三臂工具均符合预期；真实用量及首采失败见[独立归档](evidence/t16-rc5-isolated-go/README.md)。每轮在 headless 恢复同一会话，不代表常驻 Web 行为；现有 Web 未发送新版 T16 消息，最终 provider wire 与分项归因继续缺测。

## 对照条件

在获授权的 DSH 验收环境确认已加载候选包，记录包摘要、宿主版本、已注册的 provider/model ID、推理强度、Agent 预设及生效配置。宿主版本以现场 `dsh --version` 为准：早期接口依据为 `0.2.2-rc.3`，历史实测使用 `0.2.2-rc.5`，当前 Web 所装归档已用同 SHA-256 的包在隔离 headless 复验，Web 前端自身尚未做新版三组对照。使用专用测试会话，不读取既有私人会话。三组各开一个空会话；同一路由、预设、其他插件、记忆和工具权限条件不变。模式切换使用宿主设置，不直接改 profile。

| 组别      | 配置                                              | 预期（运行前假设）                                                                                |
| --------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| idle 对照 | 已安装工作台，`activation=off`                    | 无工作台模型工具或提示段；这不是卸载对照                                                          |
| auto      | `enabled=true`，`activation=auto`，从未激活的会话 | 可以有 `schematic_status`、`schematic_activate`；没有重型 `schematic`、Reader Prompt 或符号库注入 |
| always    | `enabled=true`，`activation=always`               | 重型 `schematic` 和模式提示可见，用来确认采集能观察到启用差异；不要求常驻完整 Reader Prompt       |

按下列顺序在每组发送同样的十条消息，每条回复结束才发送下一条。禁止有意调用工具或添加附件；如果自然发生意外激活或调用，记录该轮及后续变化，不筛掉不利结果。若路由、上下文压缩或采集条件变化，标记不可直接比较并保留缺失原因；修正测量条件后另起一组。

1. 请仅用一个词回复：春天。
2. 请将「明天见」改写得更礼貌，只给一句话。
3. 请将 `bright morning` 翻译成中文，只给译文。
4. 请给出「安静」的一个近义词。
5. 请按字母顺序排列：pear、apple、plum，只输出结果。
6. 请用一句话说出雨伞的用途。
7. 请将「这本书很好看」改为疑问句。
8. 请给「山间散步」拟一个四字小标题。
9. 请把「先洗手，再吃饭」改成两条简短的编号事项。
10. 请仅回复「测试结束」。

## 每个实际模型请求的记录

同一轮可能有多个模型步骤。按 `mode, turn, step, attempt` 为每次真实请求留一条记录；重试单独编号，不从记录中删除。没有批准的宿主请求观测能力时停止采集，不额外开启请求正文日志来弥补。只保留脱敏的可见性布尔值、插件工具名和计数，不记录原始请求、提示词文本、凭据或会话标识。

| 字段                                                                                                 | 记录方法                                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `mode, turn, step, attempt, outcome`                                                                 | `idle/auto/always`、轮次 1–10、请求序号；注明重试、错误、工具调用、压缩或路由变更                                                    |
| `schematic_tools`                                                                                    | 从该请求实际提交给模型的工具集合中记工作台工具名；无法观察填 `null`，不要用静态注册清单替代                                          |
| `schematic_prompt_present, reader_prompt_present, schematic_skill_present, symbol_inventory_present` | 基于该次请求已组装的内容，分别记本插件段落、Reader、重型 skill 与符号表的布尔值或 `null`                                             |
| `input_tokens, cached_input_tokens, output_tokens`                                                   | 按 provider 实际回执记录；缓存及总输入是否包含关系以该路由口径为准，不能把缓存读量加到总输入上                                       |
| `schematic_tool_schema_tokens, schematic_prompt_tokens`                                              | 只有宿主提供可验证的分项计数，或可在本地对实际组装段落使用同一路由确认的 tokenizer 复算时才填写，并注明测量或复算方法；否则填 `null` |
| `measurement_source, missing_reason`                                                                 | 使用下文的来源和缺测枚举；详细取证说明另存。`null` 表示未测，`0` 表示观测为零                                                        |

## 从锁定 DSH 会话日志投影脱敏记录

从授权测试会话的 zstd 压缩日志生成汇总输入：

```sh
vp exec node scripts/project-dsh-token-log.mjs auto <session.v4.jsonl.zstd>
vp exec node scripts/project-dsh-token-log.mjs auto <session.v4.jsonl.zstd> --observations-only
vp exec node scripts/project-dsh-token-log.mjs auto <session.v4.jsonl.zstd> --expect-route dsh-opencode-go deepseek-v4.1-flash max
vp exec node scripts/project-dsh-token-log.mjs auto <session.v4.jsonl.zstd> --check-t16-web
```

新版采集用 `--expect-route` 对每个 settled attempt 单独记录 `expected_route_match`（`true` 一致、`false` 不一致、`null` 未见请求头），不在报告输出实际路由或覆盖异常请求；若不预期任何推理档，最后一项用 `-`。即使十轮始终走同一错误路由、没有 `route_changed`，也不得纳入目标路由的三臂对照。该字段核对 Host 请求头，不证明 provider 最终 wire；未启用本选项时保留原输出形状。

当前 Web 复采用 `--check-t16-web`，同时核对上述目标路由和宿主持久化的普通用户输入。每轮只接受一次、首步首请求前的规定纯文本（第三轮不发送 Markdown 反引号）；其他文字、附件、补发按不匹配记录，未观察到用户输入为 `null`。轮外用户输入单列计数；运行时上下文不会冒充普通用户输入。输出只保留匹配状态，不含原始消息。十轮均一致且轮外计数为零才可作为目标文本对照；这仍不是 provider wire 检查。

脚本只接受未 seeded、非 delegated、以换行结尾且事件序号连续的 v4 日志；按 `turn/step` 内 settled attempt 顺序编号，失败/中断记为 `error`，工具调用、压缩与路由变化分别标记。它读取 `assistant/message.data.usage`，缺省时读取该事件内最后一个原始 `usage` chunk；DSH 的 `inputTokens` 是未缓存输入，脚本用 `totalTokens - outputTokens` 得到聚合提示输入，缓存读写单列，不重复计入。只输出白名单字段，不保留提示、schema、会话 ID、附件；遇到截断、重试缺口或用量矛盾时只返回固定错误码。

rc.5 的 `request/header` 在工具集合为空时省略 `tools`；投影在宿主快照中记 `[]`，尚无头部事件则记 `null`，未变更时沿用最近一次快照。事件序号必须从 0 连续，缺失任何中间事件即拒绝，包括丢失的头部变更。`request/header` 是宿主快照，不是 provider 最终收到的工具投影；无法从日志证明未派发前的失败。三种激活模式仍是 profile 级配置，必须为每组使用隔离 `DSH_HOME` 和启动时 `--patch` 固定 `off`/`auto`/`always`，不能在同一运行中的 Host 切换或重启当前 GUI。脚本的 `schematic_*` 可见性字段保持 `null`，直到有经批准的最终请求观察；不要用静态注册表或 token meter 估算替代。

## 离线汇总脱敏记录

从仓库根目录运行：

```powershell
vp exec node scripts/summarize-token-baseline.mjs observations.json
```

输入是 UTF-8 无 BOM JSON，最多 1 MiB，顶层仅有 `schema_version: "schematic-token-observations/1.0"` 和 `requests`（最多 1024 条）。每条记录必须包含上表列出的全部字段，不接受正文、凭据或会话标识等额外字段。取值约束：

- `mode` 为 `idle`、`auto` 或 `always`；`turn` 为 1–10，`step` 和 `attempt` 为 1–1024。四字段组合必须唯一，同一组 `mode/turn/step` 的 `attempt` 从 1 连续编号。
- `outcome` 为 `ok`、`error`、`tool`、`compacted` 或 `route-changed`。任选一项作为该行的主要结果；涉及多个变化时在受信的外部验收记录中说明，不要另造请求行。
- `schematic_tools` 为 `null` 或无重复的工作台工具子集：`schematic_status`、`schematic_activate`、`schematic_deactivate`、`schematic`。四个可见性字段为布尔值或 `null`。工具列表 `[]` 表示已观察且未出现工作台工具，`null` 表示未观察。
- 五项 Token 计数均为 0–1,000,000,000 的整数或 `null`。`measurement_source` 为 `host-observation`、`provider-usage`、`tokenizer-recount` 或 `mixed`。有缺测值时，`missing_reason` 为 `not-observed`、`provider-omitted`、`not-attributable` 或 `multiple`；没有缺测时填 `null`。

输出 `scope: supplied-observations-only`，按模式列出已有请求的轮次、缺轮、可见性和结果计数；分别汇总每个步骤的首请求（`attempt: 1`）与包含重试的所有请求。每项 Token 分别给出 `known`、`missing` 和 `sum`，没有任何已知计数时 `sum` 为 `null`；若有缺测，非空 `sum` 只是已知值之和。缺轮只表示没有提供该轮记录，不保证其他轮的数据齐全。脚本只读给定文件，不访问宿主或模型，不计算跨模式差值，不认证样本来源，也不输出验收结论。不合法输入退出码为 `1`，仅报告固定错误码。

## 新版 Web 三组日志直接对照

```sh
vp exec node scripts/compare-web-token-logs.mjs <off-session.zstd> <auto-session.zstd> <always-session.zstd>
```

只对三份授权专用会话的 settled 日志运行。脚本先核对不同会话、相同记录目录与 preset、目标路由、十条规定文本、每轮单步成功及三组 Host 工具快照，再计算用量原始差值。条件不符则保留各组脱敏诊断、差值留空（退出 2）；格式不可信只返回错误码（退出 1）。缓存缺测依旧不补零。`host_system_log_markers` 仅统计持久化的 `system/message` 事件中两段固定标记的命中；相同提示可跨轮复用而不产生新事件，替换旧提示也可产生多个事件。因此计数不是逐请求可见性，零不代表提示从未送达，也不作为差值门禁。报告不输出路径、会话 ID、正文或工具定义；它不证明实际配置、完整提示历史或最终 provider wire，也不单独判定 T16 通过。

## 三组脱敏记录的对照检查

```sh
vp exec node scripts/compare-token-baseline.mjs docs/evidence/t16-three-arm/observations.json
```

对照器只读合并好的脱敏观测，不连接 Host 或模型。按组列出缺轮、非基准轮（重试、多步、失败、工具调用、压缩、路由变化对应的记录）及各可见性标记的 `observed`（符合该组预期）、`unexpected` 或 `unobserved`。例如 skill 或符号库存未观察时不会计为缺席。若一对组均满足每轮恰好一次成功请求，且相关字段都来自用量回执或混合取证，则给出该项首轮和十轮原始差值；缺一个计数不会填零或用部分总和。既有[历史脱敏样本](evidence/t16-three-arm/observations.json)重算十轮输入／输出差值：auto 相对 idle 为 `+1162 / +44`，always 为 `+4155 / +104`，与旧记录一致。idle 与 always 各缺一条缓存读计数，不能计算完整的十轮缓存差；历史报告的缓存差仅是各组已知值之和相减，不是完整对照。

结果只检查输入形状与记录值，不能确认路由在三组间一致、标记可信或最终 provider 载荷与记录一致；原始差值不做因果归因。工具不输出通过判定，不会把旧归档升级为新版实测。

## rc.5 离线适配器入口复验

[原生探针](../scripts/probe-dsh-token-visibility.mjs)在每组新建内存 Session 和 Cordis Context，不读取用户配置、会话日志或凭据。它使用 rc.5 实际 AgentLoop、工具注册、系统提示及 LLM 投影，只在**本地假适配器入口**读取最终送达该适配器的工具声明、延迟声明和固定提示标记；无网络请求、用量回执或 tokenizer。配置 `off`/`auto`/`always` 各十轮，并覆盖三种工具更新能力（不声明能力、`in-history`、`addition-only`），合计 90 个普通轮；[脱敏结果](evidence/t16-three-arm/rc5-offline-visibility.json)连续运行两次一致。探针校验宿主实际解析的工具更新能力，不启用模型的系统提示历史更新能力。

- `off` 无工作台声明；`auto` 仅 `schematic_activate` / `schematic_status`；`always` 有 `schematic`、`schematic_status` 和工作台提示，作为正对照。三档均未发现固定 Reader 系统提示标记。
- 额外观察每种工具更新能力下的 auto 直接任务和紧接的普通轮：直接任务可见重工具和提示；普通轮恢复两个轻工具，不含重工具或提示，随后命令回读 `active=false`。仅覆盖该内存组合与样例；不保证真实路由、其他系统提示历史模式或任意长会话没有旧内容。
- 输出只保留声明名、固定标记与次数，所有 Token 和 skill/symbol 归因仍为 `null`。这是 provider-neutral 投影后的入参，不是 OpenCode Go 等真正适配器发出的 wire，不能与历史真实 Token 账单相混，也不扩大 T16 的判定范围。

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-token-visibility.mjs
```

### 启用系统提示历史时的轮末边界

在同一离线探针中开启 `systemPromptUpdate: in-history`，并保留一段非空普通系统提示，以免把「撤回整段系统提示」误当作普通回合的行为。无直接绘图任务史时，各组十轮仍符合上面的可见性预期；但 auto 经一次绘图任务后，宿主 `active=false`、请求头仅有两项轻工具、最新系统消息没有工作台标记，**不意味着假适配器收到的历史也没有重内容**。

| 工具更新能力    | 普通续轮仍含历史工作台提示 | 适配器入口仍有重工具声明                        |
| --------------- | -------------------------- | ----------------------------------------------- |
| 无（立即投影）  | 否                         | 否                                              |
| `in-history`    | 是                         | 是，声明延迟，且历史中有 `schematic` 的移除记录 |
| `addition-only` | 是                         | 否                                              |

[修复前的对照回执](evidence/t16-three-arm/rc5-system-history.json)记录该差异。[前期单次重建实验](evidence/t16-three-arm/rc5-system-history-rebase.json)仅在探针设置 `startsRequestSeries: true`，可移除这些历史项。

现已在[插件源码](../src/host/request-series.js)接入一次性重建。提示组装时观察工作台自有工具定义是否在已解析集合中，按同一轮信号匹配最终准入决定；该工具首次离开已观察会话的请求时标记新序列，等宿主记录新序列头才清除标记。未观察、拒绝、取消或他会话不冒充有效转换。状态仅在本进程、本次插件加载内有效，不扫描历史或改写聊天日志，不能清除历史聊天里已经出现的工具结果或普通文本。选择重建而不是过滤适配器正文，可能影响缓存命中；还没有实际缓存数字。

[修复后的原生回执](evidence/t16-three-arm/rc5-system-history-fixed.json)用真实 Host 插件代码、rc.5 内存运行时及本地假适配器连续复跑两次，三种工具更新能力均在首个轻量续轮重建一次，随后一轮没有再次重建；两轮均无旧工作台提示与重声明。[新候选包](evidence/t16-three-arm/installed-request-series.json)也通过 rc.5 官方 CLI 的隔离安装；从安装路径加载实际入口和配置 schema 的[回放](evidence/t16-three-arm/rc5-system-history-installed.json)复现相同结果。没有更换运行中的 Web 组件，也未发送真实请求；真实路由、长会话、重新加载后的旧记录及配置更改仍须分别验证。不改变旧版 T16 的限定判定。

安装版复核：把同一探针指向隔离 profile 的实际安装包（当前树归档 `6cfec26b…`，官方 CLI 5/5 安装、卸载后组合逐字节恢复），九组臂与三次轮末重建结论不变，两次运行一致（[回执](evidence/t16-three-arm/installed-visibility.json)）。仍为假适配器，无真实服务商请求或费用。

```sh
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-token-visibility.mjs --system-history
# Only use the explicitly authorized isolated test profile, after checking the archive digest.
DSH_INSTALL_DIR=/absolute/path/to/installed/dsh vp exec node scripts/probe-dsh-token-visibility.mjs --system-history --installed-from "$PROFILE"
```

## 判定

- 对照三组各十轮的真实请求。逐请求确认 auto 无重型工具和提示内容，并用 always 验证观测方法确能看到重型工具和模式提示；一旦 auto 自发激活即保留反例，不按预期清理样本。
- 分别汇总各步骤首请求和含重试的全部实际请求，注明 provider 是否把推理 Token 计入输出；只有操控条件可比时，才给出 auto/always 相对 idle 的差值。对照会话的历史回复可能不同，后续轮次的总输入差值不能归因为工具 schema 或提示词。分项不可测时明确注明，不推算为零；套件测试数、JSON 字节数、团队累计用量与静态工具定义均不能替代请求证据。
- 标出重复、缺失及不可比的轮次。任何一组不足十轮、无法核对 auto 的重型内容可见性，或无法提供 PRD 要求的 Token 对照时，T16 不升级为 `PASS`。第一轮有效实测后再冻结性能数值目标；不预填数值门槛。
