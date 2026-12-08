# 第 82 轮隔离宿主冒烟检查点

2026-11-25（北京时间）。这是第 82 轮检查点，未达到 [PRD 完成定义](../spec/delivery-v1.0/DSH-Schematic-PRD.md#15-开发-agent-交付清单与完成定义)。本轮首次把当前构建装进隔离的 web-template profile，在真实 DSH 页面完成安装、Client 激活、工作台、示例、校验、工作台命令链、内置 SVG 渲染、预设切换与严格预设拒绝、交点确认、CSV 下载与卸载清理，并修复两处只在真实宿主暴露的缺陷；验收计数不变。

## 本轮范围

- 起点：第 81 轮检查点提交 `103820a`（docs-only）。两处修复已在 `806ab48` 本地提交，未推送；本角色不执行 Git 操作。
- 隔离环境：`DSH_HOME=/tmp/dsh-host-e2e.eh3hYA`，profile `host-e2e` 由 shipped web 模板以 `--from-default-profile web` 创建。未接触用户 `/root/.dsh/profiles/web`，未重启用户实例。
- 平台：Linux/WSL2，DSH `0.2.2-rc.5`，隔离 Web 实例监听 `127.0.0.1:3099`；浏览器只操作该实例。
- 未执行：Windows、真实模型目录/Token/角色/Spawn、真实 CircuiTikZ/Schemdraw/ngspice、Reader 真图、严格符号核验与 P2。

## 环境与命令

```sh
H=/tmp/dsh-host-e2e.eh3hYA
# 用 CLI 的 --from-default-profile web 以 shipped web 模板创建/重建隔离 profile host-e2e（DSH_HOME=$H）
vp exec node scripts/install-plugin.mjs --profile host-e2e --dsh-home "$H"
DSH_HOME=$H dsh --profile host-e2e --no-open --host 127.0.0.1 --port 3099
DSH_HOME=$H dsh plugin --profile host-e2e remove dsh-electronic-schematic
```

| 步骤   | 结果                                                                                                                                                                                                                                                                                           |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 安装   | 脚本返回 `action=installed`、`verified=true`，5/5 组合校验通过（profile 清单、依赖、bundles、`--dump-config`、Client 摘要）；安装归档 `.dsh-install/dsh-electronic-schematic-0.1.0-7f3800b4b7e2.tgz`，221,623 字节，SHA-256 `7f3800b4b7e29b7ced2e158b26348ed7e2fd052664bf82b6383b66c9794e201e` |
| 启动   | `0.2.2-rc.5` Web 实例可用；Plugins 列出 Electronic schematic，`enabled`                                                                                                                                                                                                                        |
| Client | 重建后 `dist/client.js` 45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`；`vp run verify:client` 通过                                                                                                                                                   |
| 卸载   | `dependencies` 为空、bundles 仅剩 base/web-app、插件目录消失、`--dump-config` 无插件；重启后无工作台与插件 entry，见「卸载清理」                                                                                                                                                               |
| 回归   | `vp run test` 884/884；`vp run check` 130 个文件格式合格、98 个文件无 lint 错误或告警；`vp run verify:client` 通过                                                                                                                                                                             |

本轮 Client 摘要已变更：45,600 字节、SHA-256 `3b16a9d83362e9e0ed6f50e06fbd82c76777f81edd6f46d75226a4af26b3d085` 只对应第 80/81 轮历史构建；[第 80 轮](CHECKPOINT-80.md)、[第 81 轮](CHECKPOINT-81.md)检查点中的历史测量数字不改写。

## 两处缺陷与修复

### 1. Client 缺 `remote.commands` inject

- 现象：Plugins 页面显示插件 `enabled`，但 Client 激活失败，控制台报 `dsh-electronic-schematic: failed: Error: cannot get property "remote.commands" without inject`；侧栏没有工作台入口。
- 原因：Client 命令客户端读取 `ctx.remote.commands.execute(...)`（`src/client/command-client.js`），而插件只 inject 了 `slots`、`locale`、`remote`；Cordis 对未 inject 的服务属性访问直接报错。
- 修复：`src/client/plugin.js` 的 `inject` 增加 `'remote.commands'`；`scripts/verify-client-bundle.js` 与 `tests/client/module-loader.test.js` 同步注册契约断言。
- 复验：重启隔离实例后 Client 正常激活，侧栏出现 "Schematic workbench"，面板可打开；示例 Refresh 显示 rc/ambiguous。

### 2. `resolvePreset` 拒绝缺省 `element`

- 现象：选择 rc 示例后点 Validate，返回 `CORE_ERROR: $.element: expected JSON data`。
- 原因：工作台校验请求带 `includePreset`/`includePower` 等选项但不含可选 `element`；Host 在选项对象上留下 `element: undefined`。`resolvePreset` 把整个选项对象交给 `requireRecord`/`assertSafeData`，后者因 `undefined` 不是 JSON 数据而拒绝。
- 修复：`src/core/policies.js` 先取出 `element`，只对其余字段做 JSON 安全校验；`element === undefined` 时返回整图 profile，否则交给 `selectSymbol`。`tests/core/policies.test.js` 与 `tests/host/host.test.js` 增加回归断言（不新增测试用例数）。
- 复验：Validate 返回 `valid: true`、`errors: []`，带拓扑与 fingerprint、IR；Render SVG 返回 data URI 预览，回执含 `job.id`、`configHash`，页面状态 "Action completed"。

## 工作台命令链实测

同一隔离实例的 rc/ambiguous 示例上，工作台各操作经真实 Host Remote 执行，页面状态均为 "Action completed"（明确拒绝项除外）：

| 操作                                   | 结果                                                                                                                                                                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Generate validation report             | 返回 report，含 components、nets、`outputs.source_execution=not-executed`；不是标准认证                                                                                                                                                                            |
| Export component CSV                   | 3 行 CSV（C1/R1/V1），含端子映射                                                                                                                                                                                                                                   |
| Run ERC checks                         | `erc_version=dsh-schematic-erc/1.0`、`certified=false`、`valid=true`、`findings=[]`、`checked_context=engineering_schematic`；非认证 ERC                                                                                                                           |
| Prepare simulation request             | `source_execution=not-executed`、`status=ready-for-authorized-runner`、`netlist_sha256=0ceb5ea699440cb9d39544bf9a3ae790adc5a549b8c5ebef52f16981579589b9`；明确需受控 runner                                                                                        |
| Export netlist                         | SPICE 文本 V1/R1/C1 与 `.end`；回执含 `job.id`、`configHash`                                                                                                                                                                                                       |
| Render SVG                             | data URI SVG 预览；回执含 `job.id`、`configHash`                                                                                                                                                                                                                   |
| Execute backend render                 | `Action failed`、`SANDBOX_DENIED`（"backend execution requires a trusted runner and explicit authorization for this request"）；fail-closed，不是真实后端执行                                                                                                      |
| Validate                               | `valid=true`、`errors=[]`，返回拓扑与 fingerprint、IR                                                                                                                                                                                                              |
| Preset switch (default → ieee-classic) | 两次 Render SVG 均完成；拓扑指纹均为 `8a224f2f…`                                                                                                                                                                                                                   |
| Render SVG (gbt-strict)                | `Action failed`、`SYMBOL_UNVERIFIED`；无 bundled verified 图元，严格预设 fail-closed                                                                                                                                                                               |
| Confirm crossing (x1 → disconnected)   | `Action completed`；revision 0→1，newHash `a115e49f…`                                                                                                                                                                                                              |
| Download result (components.csv)       | 浏览器实际下载 288 字节，3 行数据 C1/R1/V1                                                                                                                                                                                                                         |
| Status                                 | `plugin=dsh-electronic-schematic`、`active=false`、`activation=auto`、`persistence=profile`、`config.valid=true`、`capabilities.spawn/catalog/renderer=true`；actions 列表含 status/activate/deactivate/validate/report/erc/netlist/render/reader/role/settings 等 |
| Activate / Deactivate                  | Activate 返回 `active=true`、`mode=auto`、`tools=["schematic"]`；Deactivate 返回 `active=false`、`mode=auto`                                                                                                                                                       |

这些结果只证明 UI→Host 操作层路径、内置 SVG 与仿真请求准备；不证明真实 CircuiTikZ/Schemdraw/ngspice、模型或 Reader。

## 补充：预设切换、交点确认与下载

以下为同一隔离 profile 的补充实测（rc/ambiguous 示例，DSH `0.2.2-rc.5`、Linux/WSL2；实例随后已卸载并停止）：

- 预设切换：rc 示例在工作台从 Host default 切到 `ieee-classic`，两次 Render SVG 均 "Action completed"，拓扑指纹均为 `8a224f2fe71843ac8fea9c3567c2a45d4cbd5dc26706fa4ea7cf6a54e9c1067d`。这是真实宿主上的 T13 补充证据（现场记录，无归档回执；T13 的 `PASS` 由 C4 规范化指纹回归与离线证据支撑）；T13 仍为限定 `PASS`。
- 严格预设：同一 rc 示例切到 `gbt-strict` 后 Render SVG 返回 `Action failed`、`SYMBOL_UNVERIFIED`，消息为 "Preset gbt-strict requires verified glyph implementations. No bundled glyphs have symbol-level verification; choose Default, IEEE Classic, Custom or Legacy for explicitly unverified output."。本轮没有任何逐图元核验实现，严格预设按预期 fail-closed，不宣称存在 verified 图元。
- 模糊交点：ambiguous 示例 Validate 返回 `valid=true`、`safe_for_full_netlist=false`；Export netlist 失败 `CORE_ERROR: unresolved crossings: x1`。
- 人工确认：先以 `x1`、备注和默认 `Connected` 提交 Confirm crossing，失败 `IR_INVALID`（`semantic nets conflict in w1, w2: NET_B, NET_C`，属预期拒绝）；改为 `Disconnected` 后成功：
  - revision 0→1，previousHash `fdcdf004e823d4691aecee93b52e2b9e4863f7583419b1b8d61c3f99d4ecf9e9`，newHash `a115e49f4a998fbfad10a36820964339ca55f03a24c30ce6c654f14bfe3c2c42`；
  - history action=`crossing-confirmation`、crossingId=`x1`、resolution=`disconnected`、evidence.kind=`user-confirmation`、note 为中文目视复核说明；
  - 重新 Validate：`valid=true`、`ambiguous_crossings=[]`、revision=1，`read_status` 仍为 `provisional`；该修订/散列为现场记录、无归档回执，T07 的 `PASS` 由 C4 合成/Reader 归档与离线回归支撑；
  - 再次 Export netlist 仍失败 `CORE_ERROR: image-to-netlist requires verified/author-confirmed connectivity`，证明单次确认不提升整图、不解锁网表（T07 仍 `BLOCKED`；T15 限定 `PASS` 范围不变）。
- 下载：rc 示例 Export component CSV 后点击 Download result，浏览器实际下载 `components.csv`（288 字节，3 行数据 C1/R1/V1，含端子映射 JSON 列）。这是工作台下载路径的真实宿主证据；T01/T18 仍因无真实后端而 `BLOCKED`。
- 状态与激活：工作台 Status 返回 `plugin=dsh-electronic-schematic`、`active=false`、`activation=auto`、`persistence=profile`、`config.valid=true`、`capabilities.spawn/catalog/renderer=true`，actions 列表完整；随后 Activate 返回 `active=true`、`mode=auto`、`tools=["schematic"]`，Deactivate 返回 `active=false`。另将 activation 设为 `off` 并 Save settings（`saved=true`、`persistence=profile`、`config.activation=off`），Validate 返回 `SCHEMATIC_DISABLED`；恢复 `auto` 并保存后 Validate 恢复 `valid=true`。这是 P0-4 激活/停用与 off 门禁在真实宿主的补充证据；仍无模型步骤，未验证工具在模型请求中的可见性。
- 聊天 `/schematic {"action":"status"}`：隔离 profile 无模型配置，聊天输入框的 Send message 在无模型选择时 disabled，命令未发出，仍算未测；命令链只经工作台 Host Remote 验证（工作台 Status 按钮已返回 status envelope，见上）。

## 卸载清理

执行 `DSH_HOME=<H> dsh plugin --profile host-e2e remove dsh-electronic-schematic` 后：

- profile `dependencies` 为空，`dsh.profile.bundles` 仅剩 `@deepseek-ai/dsh-base` 与 `@deepseek-ai/dsh-web-app`；
- profile `node_modules` 中插件目录消失，`--dump-config` 不再含插件条目；
- 重启同一隔离实例后页面不再显示工作台与插件 entry，控制台无相关错误。

复查隔离目录的当前 `package.json` 与 `node_modules` 状态与上述结果一致。

## 限制与未验证

- 结果只证明隔离 web-template profile、DSH `0.2.2-rc.5`、Linux/WSL2 下的安装/加载/面板/示例/Validate/工作台命令链（报告、元件 CSV、ERC、仿真请求、网表、内置 SVG Render、执行拒绝）/预设切换/交点确认/CSV 下载/卸载清理；不证明用户 `/root/.dsh/profiles/web`、Windows 或正在运行的用户实例。
- 未测：`/schematic {"action":"status"}` 聊天命令回执（隔离 profile 无模型配置，聊天 Send message 在无模型选择时 disabled，命令未发出）、真实模型目录/tools scope/角色/Spawn、真实 CircuiTikZ/Schemdraw/ngspice、Reader 真图、严格符号核验（本轮只验证 `gbt-strict` 拒绝，仍无 verified 图元）、真实 Token 与卸载/升级的完整矩阵。报告与 ERC 不是标准认证；仿真请求只是准备，未执行求解。
- 单次交点确认只更新该交点与审计 history，不提升整图 `read_status`，也不解锁网表；ambiguous 示例在确认前后都 fail-closed。
- 渲染仅是内置 SVG（data URI），没有执行机械后端；`render_execute` 仍默认 `SANDBOX_DENIED`。
- 安装归档摘要只对应本轮产物；重新打包或修改工作树后会变化，宿主验收以脚本现场输出为准。
- 两处修复已在 `806ab48` 本地提交，未推送；本角色未提交或推送。

## 验收计数

按[验收契约](../spec/delivery-v1.0/acceptance.yaml)与[证据表](ACCEPTANCE.md)，计数与第 80、81 轮相同：

| 当前记录               | 项目                                                       |
| ---------------------- | ---------------------------------------------------------- |
| 限定 `PASS`（6）       | T04、T05、T06、T13、T15、T17                               |
| `BLOCKED`（8）         | T01、T03、T07、T11、T12、T14、T16、T18                     |
| `NOT_IMPLEMENTED`（4） | T02、T08、T09、T10（已有部分本地预览或夹具，整体尚未完成） |

总体 DoD 未达到；隔离宿主冒烟与两处修复都不改变上述状态。

## 下一步

1. 用户专用 profile 与 Windows 复验：在获授权的真实 profile 和 Windows 上重复安装/加载/`/schematic` status/面板/卸载并留证；本轮的隔离冒烟只完成 Linux 侧前置。
2. 配置获授权的隔离绘图后端，按[真实 RLC 取证](RENDER-EXECUTION.md#真实-rlc-证据采集)先跑单后端并独立回读，再跑第二后端。
3. 按[真图 Reader 验收](READER-ACCEPTANCE.md)准备许可样本、标注与接收路由，实测 Reader、人工确认与 Default 重绘。
4. 按 [T16 采集规程](TOKEN-BASELINE.md)采集真实请求指标；按[受控仿真规程](SIMULATION-ACCEPTANCE.md)验证显式直流源 `op`。
5. 补齐逐图元标准核验与 [P2 独立验收](P2-ACCEPTANCE.md)；未取得证据前保留总体目标，不结项。
