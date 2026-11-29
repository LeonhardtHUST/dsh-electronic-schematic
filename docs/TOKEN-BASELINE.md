# T16：十轮普通会话的 Token 对照

本规程用于采集 [PRD §9 和 §13](../spec/delivery-v1.0/DSH-Schematic-PRD.md) 要求的真实证据。DSH rc.5 的 settled `assistant/message.data.usage` 与 `request/header` 已能投影出请求级用量和工具快照；[三组各十轮真实采集](evidence/t16-three-arm/README.md)已完成，T16 为限定 `PASS`。最终 provider wire 投影与 skill/symbol 归因仍未观察。

## 对照条件

在获授权的 DSH 验收环境确认已加载候选包，记录包摘要、宿主版本、已注册的 provider/model ID、推理强度、Agent 预设及生效配置。宿主版本以现场 `dsh --version` 为准：早期接口依据为 `0.2.2-rc.3`，历史实测使用 `0.2.2-rc.5`，最新插件归档尚未重新做真实三组对照。使用专用测试会话，不读取既有私人会话。三组各开一个空会话；同一路由、预设、其他插件、记忆和工具权限条件不变。模式切换使用宿主设置，不直接改 profile。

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
```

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

## 判定

- 对照三组各十轮的真实请求。逐请求确认 auto 无重型工具和提示内容，并用 always 验证观测方法确能看到重型工具和模式提示；一旦 auto 自发激活即保留反例，不按预期清理样本。
- 分别汇总各步骤首请求和含重试的全部实际请求，注明 provider 是否把推理 Token 计入输出；只有操控条件可比时，才给出 auto/always 相对 idle 的差值。对照会话的历史回复可能不同，后续轮次的总输入差值不能归因为工具 schema 或提示词。分项不可测时明确注明，不推算为零；套件测试数、JSON 字节数、团队累计用量与静态工具定义均不能替代请求证据。
- 标出重复、缺失及不可比的轮次。任何一组不足十轮、无法核对 auto 的重型内容可见性，或无法提供 PRD 要求的 Token 对照时，T16 不升级为 `PASS`。第一轮有效实测后再冻结性能数值目标；不预填数值门槛。
