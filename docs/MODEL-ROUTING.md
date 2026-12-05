# 子智能体模型路由名录

快照：本会话目标第 51 轮。范围：当前 DSH 会话可列出的子智能体模型，以及 `default` 档位、`normal` 风险的角色预检。此表不是运行时配置，也不代表其他会话的授权。

## 可显式选用的模型

| Provider / Model ID                   | 显示名称                 | 可选推理强度                                    |
| ------------------------------------- | ------------------------ | ----------------------------------------------- |
| `openai-codex/gpt-6.1-terra`          | GPT-6.1 Terra            | `low`、`medium`（默认）、`high`、`xhigh`、`max` |
| `openai-codex/gpt-6.2-sol`            | GPT-6.2 Sol              | `low`、`medium`（默认）、`high`、`xhigh`、`max` |
| `dsh-opencode-go/deepseek-v4.1-flash` | DeepSeek V4.1 Flash 1017 | `low`、`high`、`max`（查询未标注默认值）        |

来源：`list_subagent_models`，逐 provider / model 查询。列入模型目录不等于角色已绑定该模型，也不证明图片输入能力。

## 第 190 轮起：子智能体统一使用 Flash 并按复杂度分配强度

按用户要求停止使用 `openai-codex`，子智能体统一走 `dsh-opencode-go/deepseek-v4.1-flash`（目录支持 `low`、`high`、`max`）。按任务复杂度分配：单页定位、固定条目或小范围复核查用 `low`；跨文件语义、多个后端坐标、回执对照用 `high`；疑难反例、多后端交叉验证或高风险综合核对用 `max`。这是选型原则，不是对所有角色与强度的授权；每次仍按实际角色、风险、复杂度预检，预检不通过不绕路，也不改档位、持久绑定或 Reader 模型配置。此前第 180–189 轮的 GPT 委派记录保留为历史，失败或未返回报告的不计作独立证据。第 190 轮以 `dsh-opencode-go/deepseek-v4.1-flash/high` 复核 EDA 归档增量：11/11 与 3/3 测试通过，并指出四份端子表副本缺少跨源比对（已补 `scripts/bound-pages-consistency.test.mjs` 与 `c1d4c33`），另确认原始 `.enet` 未落盘属已披露边界。第 191 轮以 Flash `high` 复核严格预设：矩阵 64 个 strict 组合全部抛 `SYMBOL_UNVERIFIED`，未找到泄漏路径；指出 IR 内 `render_request` 可把操作者配置的严格档位降级，以及 `draw_text` 固定 `default`。两项已修并提交 `d0d780f`，另把严格门禁签名断言写入回归。对抗式交点复核（`max`）随后返回：自动路径对未决与同址矛盾全部失败关闭，但发现伪造 `user_confirmation` 的裸 IR 可进入导出，且报告丢失交点几何披露。前者已修并提交 `c1cceef`（导出须带修订状态且摘要一致），报告披露缺口已由 `4fa687a` 补齐；报告另记 735 项 core/render 复验通过。第 192 轮再以 Flash `high` 复核该来源证明的旁路：发现 `simulate`／`simulate_execute` 未加门禁，且 `validate` 能为任意伪造 IR 现发可被接受的状态。已分别由 `00ebb9d`（仿真入口）与 `c650713`（复核记录须由本进程 confirm_crossing 实际写入）修复；该复核指出的三个只读分析入口已由 `6fc5b05` 纳入同一门禁。第 198 轮 Flash `high` 复核历史链与 Reader 字段收紧：断链、重排、尾部截断与顶层自属交点字段均失败关闭；指出 `validate` 会回显未通过链校验的状态（已由 `a4ea4f0` 修），并确认前缀截断与条目内容改写因无签名基线不可判，文档已按此限定。：一次确认会登记 IR 内所有同形复核记录（可被预置记录洗白）、凭据可搬到另一文档、改判后旧判定仍可导出，且 Reader 载荷可跨类型冒充。已由 `4f72699` 收紧为按类型／`document_id`／拓扑指纹绑定、只登记本次写出的记录并撤销被取代的判定；`validate` 自签与跨进程复用仍被拒。报告另指出修订历史链未校验、schema 允许同形字段，属仍未修的边界。第 194 轮以 Flash `low` 复核重新确认路径的委派在返回报告前失败，未计证据；该路径由队长本地端到端回归（新插件实例代表重启后需重新确认）覆盖。第 193 轮以 Flash `low` 核对工作台流程：正常确认后同进程渲染可用，重开旧文档的旧确认会被拒绝且当前面板无法重新列出已确认交点；已补本地化错误文案并记录为已知可用性缺口。

## 第 180 轮起：GPT 子智能体按任务分配（已被第 190 轮取代）

按用户要求停止派发 Flash。重新查询 `openai-codex`，本会话目录返回 Terra 与 Sol 两款 GPT，均支持 `low`、`medium`（默认）、`high`、`xhigh`、`max`。单页定位、固定条目或小范围复核优先 Terra `low`／`medium`；跨文件语义、多个后端坐标与回执对照优先 Sol `high`；仅在需要处理复杂交互或疑难反例时考虑 `xhigh`／`max`。以上是选型原则，不是对所有角色与强度的授权。每次仍按实际角色、风险、复杂度预检，预检不通过不绕路。已实测当前 Quality／normal 的 reviewer override `openai-codex/gpt-6.1-terra/medium`、`openai-codex/gpt-6.2-sol/high` 可启动；未改档位、持久绑定或 Reader 模型配置。Terra 子会话报告没有 `office` 工具，未核对原页；Sol 独立复现两种后端只裁 `viewBox` 仍误发回执，所审为修正前快照。两条先于切换发起的 Flash 委派均结束且未返回报告，切换后未再派发。

第 181 轮 Terra/medium 以只读静态复核指出嵌套 viewport 和非绘图父层绕过旧根框校验；队长分别在两份固定 SVG 上重现并加回归。此次独立复核未渲染 PDF 或验证改后的实现。第 182 轮同一 GPT 路由独立指出 CircuiTikZ 的 CDATA 字体样式表在结构检查前被剥离，Schemdraw 又确实需要独立形状的内联样式；由队长分别在两份归档的副本复现读取器的接受行为并加回归。未执行 CSS 渲染。第 183 轮 Sol/medium 独立核对固定封装回读：三份本地对照 IR 原字节与 HEAD 一致，分组和精确网名是不同契约；指出只移网标到 `desc` 会误读。队长补反例并在仅叠加候选切片的已提交基线上复算。第 184 轮 Sol/medium 用已提交的运行时复核三份混合门清单、分组及网标；另复现特征形操作标题错写但分组不变，留作后续独立核对，不当作已修复。第 185–186 轮由队长补 `operations` 操作标题比对并本地回归，未再派发子智能体。

## Default 档位的历史角色快照

| 角色        | Provider / Model ID                   | 推理强度 | 预检 |
| ----------- | ------------------------------------- | -------- | ---- |
| `scout`     | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |
| `builder`   | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |
| `architect` | `openai-codex/gpt-6.2-sol`            | `high`   | 通过 |
| `reviewer`  | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |

来源：`team_routes`，逐角色查询当前档位和风险。实际派发前仍须重新预检，Host 会再次校验预算、授权和工具策略。本轮只查目录和路由，未派发。

已有运行证据：第 41 轮 `scout` 与 `reviewer` 的实际派发均获 `dsh-opencode-go/deepseek-v4.1-flash/high` 启动回执。启动回执不等于子任务完成，也不授权仓库写入、Git 操作或后端执行；这些操作各自受工具审查约束。

第 94、96、98 轮三项独立复核均有同一路由的启动回执，但结束通知只报告失败、未返回结论。第 99 轮 `default/normal` reviewer 预检仍返回该路由，说明派发前检查不是此次观测到的失败点；未取得实际模型请求或终止原因，不能归因于模型、插件、额度或权限。失败任务不计入独立证据；未改配置、权限或改用其他召唤路径。

## 第 100 轮：Quality 档位预检（未派发）

| 角色        | 当前 normal 路由或拒绝原因                                                            |
| ----------- | ------------------------------------------------------------------------------------- |
| `scout`     | `openai-codex/gpt-6.2-sol/medium`                                                     |
| `builder`   | `openai-codex/gpt-6.2-sol/xhigh`                                                      |
| `architect` | `TEAM_HOST_ROUTE_DENIED`：`openai-codex/gpt-6.2-astra` 不在本会话 Host 模型选择白名单 |
| `reviewer`  | `TEAM_HOST_ROUTE_DENIED`：`openai-codex/gpt-6.1-sol` 不在本会话 Host 模型选择白名单   |

这是当前角色绑定的授权预检，不说明模型供应商是否提供这些模型，也不否定历史 default/Flash 路由或证明它在新档位下仍有授权。未发起新任务或替代派发；需要独立复核时，须用 Host 允许的明确路由重新预检，或改用具备所需授权的会话。

第 101 轮按用户要求重新查询宿主目录，返回 `openai-codex/gpt-6.1-terra`、`openai-codex/gpt-6.2-sol` 与 `dsh-opencode-go/deepseek-v4.1-flash`；Quality 默认四项预检结果同上。`scout` 的单次 `dsh-opencode-go/deepseek-v4.1-flash/high` override 获准启动一项本地标准原件核对，但未返回结果。另按用户授权为新的多页回归复核预检并启用单次 reviewer override `openai-codex/gpt-6.2-sol/high`，实际收到静态审查结论。没有修改档位、持久路由或 Host 白名单；未把回归复核当作标准原件的独立核对。

第 109 轮，`reviewer` 的单次 `dsh-opencode-go/deepseek-v4.1-flash/high` override 预检通过并收到启动回执，但任务结束时没有返回结论。混合门端子归属变更由队长本地复现验证，不列为独立复核成果。第 113 轮同一授权路径并行启动线路原件与电容双后端的只读复核，两条任务均在返回结论前结束，未取得新增独立证据。第 122 轮无源样式契约的同路线单次复核亦启动但未返回报告。第 128 轮同路线并行的 RLC 标注回读和 S00583 双后端核对均在报告前失败；第 136 轮并行的 IEC 运放原页和实际后端笔画复核也只取得启动回执，均未返回报告。第 145 轮同路线并行的 SN74HC00N 归档与 S00021 双 T 原页复核均在报告前失败；第 152 轮的 S00567／S00571 电容与 S01414／S01415 线束入口复核同样未返回报告；第 160 轮并行的 GB/T 矩形门图样页码和 A00269／A00270 复核均未返回报告；第 165 轮的 S00016／S00017 原件和 R1 固定后端端点填充复核均未返回报告；第 169 轮的 S00583／S00585 与 S00205／S00206 原页委派同样未返回报告；第 177 轮并行的 S01793 原页与 ADS8681W 归档脚名复查也未返回报告。未确认失败发生在模型请求、宿主运行或后续处理，不据启动回执诊断原因；队长的原页核对与本地回归不列为独立复核。

本名录不替代原理图插件的 [Reader 路由设计](ARCHITECTURE.md#模型路由)：插件仍读取 DSH 的实时模型目录并核对模型能力与会话授权，不从本文读取候选模型。
