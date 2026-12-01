# T16：真实三组十轮 Token 对照

本目录记录 DSH `0.2.2-rc.5` 上同一路由、同一插件、三组各十轮真实会话的请求级脱敏投影。三组分别通过 profile 启动补丁固定 `off`/`auto`/`always`；不修改当前运行中的 GUI 或 profile 文件。

## 采集条件

- 路由：`dsh-opencode-go` / `deepseek-v4.1-flash` / reasoning `max`；主会话同一预设、同一权限。
- 每组使用新会话，按 `docs/TOKEN-BASELINE.md` 的十条纯文本消息顺序发送；没有附件或有意工具调用。
- 启动补丁（`dsh --patch <file> --profile web …`）：
  - idle：`activation: off`
  - auto：不加载补丁（默认 `auto`）
  - always：`activation: always`
- 每轮等待完成后再发下一条；三组均 10/10 轮完成，无错误、路由变化、压缩或重试。

## 结果

| 组       | 工具快照（host header）                  | 提示标记            | 输入 Token 合计 | 缓存读已知值之和 | 输出合计 |
| -------- | ---------------------------------------- | ------------------- | --------------: | ---------------: | -------: |
| idle/off | 无                                       | 无 schematic/Reader |         398,281 |          357,760 |      161 |
| auto     | `schematic_status`, `schematic_activate` | 无 schematic/Reader |         399,443 |          359,424 |      205 |
| always   | `schematic`, `schematic_status`          | schematic + Reader  |         402,436 |          361,472 |      265 |

auto 减 idle 的完整十轮输入／输出差为 +1,162／+44；always 减 idle 为 +4,155／+104。缓存列仅为各组**已知值**之和（idle 9/10、auto 10/10、always 9/10）；原归档核验中的 `+1,664`、`+3,712` 只是部分总和相减，不是十轮缓存差值。用[新版对照器](../../TOKEN-BASELINE.md#三组脱敏记录的对照检查)重算时，该两项为 `null`。保留原始记录不变。原始合计随会话历史增长，差值只作描述，不归因为工具 schema/prompt 的因果开销。

## 文件与复跑

- `markers.json`：工具/提示标记的脱敏投影。
- `../t16-idle/`、`../t16-auto/`、`../t16-always/`：三组 projection/observations/summary。
- `aggregate.mjs`：把三组 observations 合成 `observations.json`，只改白名单标记，不改 Token。
- `verify.mjs`：校验 10/10、工具/提示差异、Token 合计与差值；输出 `verify.json`。
- 复跑：`vp exec node docs/evidence/t16-three-arm/aggregate.mjs && vp exec node docs/evidence/t16-three-arm/verify.mjs`。

## 边界

- 工具来自 `request/header` 快照，不证明 provider 最终 wire 投影；提示标记来自持久化 `system/message`，skill/symbol 归因留 `null`。
- 只有一个路由、一个会话/组、十条固定消息；不覆盖其他模型、重试、压缩或用户配置。
- T16 按该三组样本升为限定 `PASS`；不把本目录外推到其他 provider/模型或成本门槛。
