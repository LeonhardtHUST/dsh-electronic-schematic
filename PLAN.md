# dsh-electronic-schematic 长期实施计划

需求总纲：`spec/delivery-v1.0/DSH-Schematic-PRD.md`。本文件记录长期路线，不因某个阶段完成而关闭总体目标。

## 目标 type:goal

将 `spec/dsh-schematic-spec` v0.4 原型实现为可安装的 DeepSeek Harness bundle。运行时使用 ESM JavaScript，避免依赖用户机器上的 Python。Node 包安装、构建与测试统一通过 vite-plus (`vp`)。提交遵循 Angular convention，subject 必须包含汉字。

## 接续检查点：前序会话恢复 type:state

- 从 `c36c536` 的干净工作树接续。已读取原会话的持久化目标与末段事件日志；旧会话在 Windows 冒烟后转向 Docker 与标准核验，本会话重新建立长期目标、任务板和 Agent Team，仍按 P0/P1/P2 推进。
- [当前证据表](docs/ACCEPTANCE.md)逐行重数：18 项限定 `PASS`，非 19，不能以此代替 DoD。[功能矩阵](docs/FEATURE-MATRIX.md)和[交接](docs/DELIVERY-HANDOFF.md)为当前状态；以下早期轮次数据只表示当时范围。
- Linux/Windows 专用 profile 安装链、固定 RLC/运放双后端、真实 Reader 初次与后续样本、T16 历史三组各十轮、ngspice `op` 已有分层证据。[同一低清裁片的第二份真实 Reader 回执](docs/evidence/reader-photo-run2/NOTES.md)已按原临时 IR 本地重绘为四个单端子占位，保留两个未决交叉；已用发布包 Host 与工作台交互回放复得相同 SVG；独立人工复核与这份 IR 的已安装页面重绘仍未完成。Windows Desktop 命令、Host runner/逐次授权、P1/P2 后续仍开放。
- 用户提供的 GB/T 4728 第 1–13 分册已确认可访问；第 4、12、13 分册封面版本记录在[材料盘点](docs/SYMBOL-AUDIT.md)，0 个 `verified` 图元。Docker 两条既有路径当前均未连上 daemon，不影响离线推进。新增[固定 RLC 波形离线核验](docs/SIMULATION-ACCEPTANCE.md#固定-rlc-tranac-离线波形核验)，但未执行新的 `tran`/`ac`。

- 恢复验证：`vp exec node --test --test-concurrency=4 tests scripts` 897/897，含源包 MANIFEST 校验；`vp check` 与 `vp run verify:client` 通过。默认并发首跑有一项既有导出测试的子进程超时，限并发复跑通过；没有为此改超时或跳过测试。

## 交点复核接续 type:progress

- 第 206–207 轮把复核门禁集中到操作分派层，所有携带 IR 的动作统一校验凭据，避免将来新增动作漏加；补跨动作回归。
- 第 201–203 轮处理 GitHub `Plugin checks` 双平台失败：行尾统一 LF、文档链接跳过本地标准原件、安装测试路径按平台锚定；详见[CI 检查点](docs/CHECKPOINT-CI.md)。远端尚未同步，修复后的运行结果待复核。
- 第 196–199 轮继续按 Flash 复核收紧主机层：[复核凭据](docs/RENDER-EXECUTION.md#导出前的人工复核证明)按类型／document_id／拓扑指纹绑定并撤销被取代判定，修订历史链校验，`validate` 不再回显破损状态，Reader 拒绝不确定项携带交点专用字段；均为本地提交，未推送。
- 第 191–193 轮按用户新路由以 Flash 独立复核并修复主机层门禁：[严格预设](docs/RENDER-EXECUTION.md#预设优先级与严格档位)不再被 IR 请求降级，导出与只读分析入口要求本进程 `confirm_crossing` 实际签发的复核记录，伪造或 `validate` 现发的状态返回 `IR_CONFIRMATION_UNVERIFIED`；交点报告增列几何与证据来源。均为本地提交，未推送。
- [交点问题归属](docs/ACCEPTANCE.md#t07-交点问题归属离线)：核心与工作台拒用在两个交点间冲突的目标别名或已关闭问题。人工确认只更新唯一指向所选交点的复核问题，不改其他问题、观察或源坐标。

- 新版工作台在当前会话校验后列出待定交点与已记录的来源坐标/疑问，默认不选择连接状态；修改 IR、换会话或重校验后不能沿用旧草稿。以归档照片和 RLC、明确标记的合成确认分别本地回放，不把已有的真实 Reader IR 当成本轮真实模型调用。详见[回放与真图取证](docs/READER-ACCEPTANCE.md#本地复核回放与安装后取证)。
- 本地限并发回归 905/905；`vp check` 和 `vp run verify:client` 通过，Client 50,998 字节、SHA-256 `01983c82e5577e090132e308505f0a8c3903347d892701fd917101fa81d27263`（仅构建校验）。
- `3080` 的现有 DSH Web 在代理浏览器返回需要认证；未读取令牌、修改默认 profile 或新开替代实例。待在授权浏览器里载入候选版，先复验归档正反例，再用可独立核对的清晰母本/现场照完成同一次安装后闭环。T01–T18 计数与范围不变。

## 真图样本与观察层复测 type:progress

- 已制作[纸本母本及对照](docs/evidence/reader-review-fixture/README.md)：保持固定 RLC 的八端子三网络，在输入与输出导体之间加一个不连通的弧桥。Chromium 已核对弧顶和真正接点；还未打印、实拍、独立盲标或派发模型。
- [P2 Linux/WSL2 观察层](docs/P2-ACCEPTANCE.md#linuxwsl2-复测)已实测三档合成负载，未测真实多页、完整 IR 或端到端性能，不调整阶段状态。
- 当前 Web 仍要求浏览器认证；未改 profile。上一轮复核 UI 的变更已暂存，签名出错后未绕过 1Password。整体 Goal 继续。

## 候选归档与盲读边界 type:progress

- [精简候选归档](docs/HOST-ACCEPTANCE.md#本轮精简归档检查点)实测 73 项普通文件（原 280）；验收图片、参考答案、历史执行样例与原型测试不入包。解包后的实际 Host 操作层通过本地启动、示例、校验和重绘；未安装到 DSH。
- 已核对 [DSH rc.5 盲读边界](docs/READER-ACCEPTANCE.md#dsh-rc5-盲读的宿主边界)：禁用继承工具与最终请求零工具不是一回事，换目录也可能泄露原目录。[发行版 LLM service 探针](docs/READER-ACCEPTANCE.md#离线核查单次-llm-请求边界)已在无 profile 的根 Context 用假适配器验证了单次请求白名单与主体拒绝分支。Native Spawn 和工作台接线仍需专用 Host 验证；默认 Reader 路由与总体验收状态不变。

## Reader 附件来源加固 type:progress

- 查明 DSH rc.5 的命令附件会准入实际上传字节，但已有附件引用不会按会话做归属检查。Reader/角色改为[拒绝 JSON 中的持久附件引用](docs/READER-ACCEPTANCE.md#入站附件来源门禁)，非法混合批次不进入插件端准入或 Spawn；保留 DSH 命令上传与新编码图。测试仅使用合成引用，没有读取真实存储图片或给模型派发。Reader/角色/Client 命令专项 69/69；全套限并发复跑 905/909，四项既有 SPICE/SVG 回读 CLI 子进程达到 15 秒超时，单独限并发重跑 4/4 通过（未调整超时）。
- 已为该 Host 修改[复打包并核对](docs/HOST-ACCEPTANCE.md#本轮精简归档检查点)，新归档同为 73 项且未安装；真实宿主验收应按该版本核对实际加载字节。保留既有 T01–T18 证据范围、专用工作台与最小工具权限待办。

## 发行版命令边界与日志 type:progress

- [真实 rc.5 CommandRuntime/准入基类探针](docs/READER-ACCEPTANCE.md#发行版命令准入与日志验证)在进程内用合成字节、内存存储及假 Spawn 实测：上传可传至插件，持久 ID 拒绝，非法 Base64 不入库，准入途中取消不派发。7 次命令事件配对均保留；`recordInput: false` 只去除 `command/run.args`，结果和附件仍受宿主原有记录机制约束。
- 将暂存树检出到 WSL 原生 Linux 文件系统后，全套 909/909、Client 构建、`vp check` 及两个 rc.5 离线探针均通过；此前 `/mnt/d` 上沿用旧 CLI 的 15 秒超时，多项超时后结束该次运行，未改测试阈值。
- 未启动 Gateway、未安装、未发真实模型。发布候选需包含新日志配置；真实浏览器仍要求认证。假 Spawn 与真实附件存储、真实工作台、照片盲读必须分别取证。

## 通用电阻逐图元初核 type:progress

- 核对 GB/T 4728.4—2018 现行状态以及用户提供 PDF 中的 `S00555` 条目；[审计记录](docs/SYMBOL-AUDIT.md#s00555通用电阻内置-svg待核验)绑定具体内置 SVG 候选与固定夹具，新增矩形体、引线轴与端子回读测试。
- 对[历史实际双后端 SVG](docs/evidence/rlc-backends/README.md#通用电阻实际矢量几何)回读矩形、引线和锚点；宽高比和相对线宽均不同，不能把一种实现的审计迁移到另一种。只核对基本构型和产物读数，不等同于规范比例、授权或后端级审定。严格预设继续拒绝，T03/T13 与总体验收状态不变。标准原版文件未入仓。

## 低清照片开关候选重绘 type:progress

- 增加仅内置 SVG 的通用 SPST 候选：必须有明确开/闭位置及两个已观察端子，不接收封装、供电或仿真模型；不改变端子网表，不声称标准符合性，不推断联动。以[真实照片存档 IR](docs/evidence/reader-photo/README.md#归档-ir-的本地-default-重绘)本地回放，两个开关与四个端子网标可预览，X1/X2 仍待定。
- 历史产物已在 Chromium 核对。随后[在已认证工作台](docs/evidence/workbench-live-photo-archive/README.md)导入同一历史 IR，验证原修订和两处未决保留、实际下载的 SVG 与旧预览同摘要，且拒绝网表。原图选择工具未通过，未重新调用模型或提交决议。真实同纸本人工复核、两种机械源与严格符号仍各按其验收范围处理。

## 有限 AND/OR 双后端源码 type:progress

- [候选 AND/OR 源码](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)使用明确的三端子与已确认/原生数字 IR；CircuiTikZ 生成特征形与矩形门，Schemdraw 生成特征形并拒绝矩形，不静默换符。[固定清单与回读规程](docs/evidence/mixed-gates-source/README.md)冻结三份候选的源码摘要。[获授权执行](docs/evidence/mixed-gates-source/README.md#本轮获授权执行结果)：CircuiTikZ 特征形/矩形与 Schemdraw 0.23 特征形各生成实际 SVG，几何回读的六组端子、门形与体内标记全部匹配固定 IR；仍非 Host 受信 runner，标准图元仍 0 个 `verified`。
- 本轮只验证生成文本、引脚映射和拒绝路径，未执行生成代码。固定 P0/P1 的双后端实际编译及回读仍按既有证据范围，严格式、临时照片导出和 SPICE 门禁不变。

## 工作台有限逻辑门风格覆盖 type:progress

- [出图覆盖](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)通过同一 Host `render` / `render_execute` 传递；分类与 AND/OR 类型覆盖有固定候选并可撤销，结果列出实际体系与门形。按类型覆盖优先，不是按位号或符号变体。
- 工作台回放、实际 Host 操作与假 runner 测试覆盖拓扑不变、拒绝未映射门形、严格门禁与授权摘要和实际源码一致；不计为安装 UI 或真实外部后端证据。

## RLC 原始波形只读转换 type:progress

- [固定 tran/ac ASCII raw 转换](docs/SIMULATION-ACCEPTANCE.md#只读转换-ngspice-文本波形)绑定已有独立数值核验器，按列名而不是电压列序回读，拒绝越界、截断、多 plot、命令元数据和异常复频率。仅把实际提供的样本转为 JSON，不补值、不生成求解输入或运行求解器。
- 合成样本串联只证明格式与数值核验契约。真实 `tran`/`ac`、受信 Host runner、逐次授权仍待取证；T15 范围不变。

## P2 完整校验与导出性能基线 type:progress

- [完整 IR 性能基线](docs/P2-ACCEPTANCE.md#完整-ir-校验与导出基线)分开测带未决证据的生命周期检查与已确认语义的 SPICE 文本导出；在计时外回查端子组、输出字节以及临时图拒绝。
- [交点一致性基线](docs/P2-ACCEPTANCE.md#交点一致性性能基线离线)另测 2,048 对／4,096 个交点的观察层处理及画法提示，并在计时外验证末对冲突拒绝；第 173 轮留存字段一致性复测，四类同判定矛盾在三档均拒绝，旧样本不覆盖。第 174 轮在同进程交错 A/B 验证首条观察惰性记账可减少分配；两种合成负载中位数下降，并未证明尾时延普遍改善。不设性能门槛或外推真实后端。
- 一次校验中复用归一化拓扑、索引不确定性目标，保留可见证据、端子冲突、人工确认和原错误次序。不改 IR 契约，不执行仿真；P2 多页、EDA 与复杂模型仍须独立验收。

## P2 多页声明连接原型 type:progress

- [独立封套](docs/P2-ACCEPTANCE.md#显式多页绑定原型离线)使用一个根和结构化页实例路径；同名局部网不合并，只有显式全局组或相邻父子网绑定生效。固定三实例用手录 5 个端子组核对，重复分支与两个同名 GND 保持隔离。对照 GB/T 6988.1 §5.8／图 9 的[页格互引](docs/standards-audit/connection-lines.md#避交断线互引与网标)，合成两页夹具验证互指和同名网不取代显式端口绑定。
- 拒绝未确认页、重复/悬空链接、间接短接与多个独立显式参考地；不改变或迁移 v1，也不接入 Host/Reader、绘图或 SPICE。保留真实多页输入、EDA 回读与阶段验收。

## P2 固定无源单页 EDA 文件往返 type:progress

- [固定 R/C](docs/evidence/eprj3-passive/README.md)经受限适配器输出按器件显式指定封装的设计 JSON，锁定 `lceda-connect 0.4.2` 真实生成临时 `.eprj3`；独立回读确认六端子、三网络和 REF 标志。格式门无错误；记录两项缺电源标志的 ERC 警告，不为通过而改输入。
- 只验离线文件和固定二端子样本，不开编辑器、不复制厂商库、不做 PCB 布线或仿真。P2 真多页、客户端打开、版本扩展及之前的已安装工作台人工复核均保留待办。

## rc.5 直接意图与轮内自动激活 type:progress

- [发行版服务探针](docs/HOST-ACCEPTANCE.md#rc5-有界自动激活)验证 `auto` 从本轮直接用户文本首步展示重工具和提示，后续仅在本轮有效；手动启用保持旧行为。预路由不发送模型、读取附件或扫描历史。
- rc.5 工具/提示先冻结，随后 `pre-step` 核对输入。候选被下游移除，拒绝陈旧声明的执行并阻止下一步注入，但不能撤回此次冻结内容。实际 AgentLoop 已用本地假适配器完成直接请求、原生工具 Default RC SVG 与释放测试，并确认下游拒绝不发适配器请求。真模型/Token 与新版安装的照片闭环仍要分别取证。

## T17 发行版 Loader 重载证据 type:progress

- [T17 探针](docs/HOST-ACCEPTANCE.md#t17发行版-loader-重载期间的-reader-作业)使用锁定 rc.5 命令服务与实际内存 Loader，配置 B 生效后新单图作业先完成、双图拒绝；已派发 A 后完成且保留原 effort 和来源、不同配置摘要。停用后新 Reader 不派发。
- 在隔离临时 profile 与 home 通过真实 ConfigEditor 保存 B、再次停用并从磁盘重挂载读回。越界配置被拒绝且 patch 字节不变；目录/附件存储/子作业仍为替身。工作台保存、原生 Spawn 生命周期及真实模型仍待验收。

## P1 Reader 子会话最小权限（可选） type:progress

- 包内新增 [child-policy](src/policies/child-policy.js) 与 `./policies/child-policy` 导出；配置 `subagents.roles.reader.preset_id` 后，`runSpawn` 要求该 preset 已注册且子会话实际绑定，否则 `SPAWN_PRESET_UNAVAILABLE` 并释放子会话，不回退继承父工具权限。
- [rc.5 原生回执](docs/evidence/native-spawn-policy/rc5-child-preset.json)：真实 AgentLoop + 进程内 Spawn + 假适配器下子请求无工具、绑定正确；未注册 id 时无适配器请求。默认配置不启用；[安装后复验](docs/evidence/native-spawn-policy/installed-child-preset.json)确认当前树归档经官方安装后导出可解析、探针结果不变、卸载逐字节复原。[Reader 全流程回执](docs/evidence/native-spawn-policy/rc5-reader-preset.json)确认受限 preset 下图片派发与 11 对命令仍通过、仍无工具与全局 canary；真实模型与跨进程恢复未验证。

## P1 原生角色宿主探针 type:progress

- [可选拓扑审计](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)已由 rc.5 AgentLoop 和原生工具执行器派发到真实 Spawn，使用同路由假适配器；提案未自动合并。子 Session 不含父会话示踪文本，但实际看得到同一 Context 的全局工具。真实 Spawn 的程序化直接请求在旧版会误触发自动激活；已按宿主委派 Session 头阻止自动暴露，保留根会话、独立 fork 与显式激活。[原生范围限制探针](docs/HOST-ACCEPTANCE.md#rc5-原生子会话权限与逐请求上限探针)验证指定子会话的工具隐藏与执行拒绝、两步 `maxTokens` 传递，[冷恢复反例](docs/HOST-ACCEPTANCE.md#delivery-caller-冷恢复反例)证明仅靠首次 Agent 上的临时策略无法持续保护可续跑子会话，生产未接入；[受限 preset 正对照](docs/HOST-ACCEPTANCE.md#命名受限-preset冷恢复正对照)已在 rc.5 试验验证冷恢复仍限制工具及逐请求上限，注销后没有模型派发；[替换对照](docs/HOST-ACCEPTANCE.md#同名-preset-替换时拒绝冷恢复)证实独立宿主钩子可按活动模块列表拒绝同名空定义；未绑定生产代码字节或配置。尚须验证生产安装与回退行为，真实提供商执行与总预算仍未测。

## P0 原生 Reader 附件探针 type:progress

- [隔离探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)已串通 rc.5 真实 `/schematic`、临时本地附件库与原生 Spawn；验证合成 PNG 字节、固定临时 IR 的未决交点、净表拒绝、Default SVG 与人工修订字段拒绝。不调用真实模型，不将固定输出写作实际识读或人工复核。

## P2 多页声明绑定独立基线 type:progress

- [三档多页基线](docs/P2-ACCEPTANCE.md#多页声明绑定性能基线离线)实测至 16 实例、2,048 局部网、4,064 端子；CLI 和独立端子预期一致。超实例/局部网、显式短接及末页未决交点均拒绝。另补合成 CLI 回归：同时接受 4,096 个端子和 4,096 条观察，分别多一个端子、一条线迹或一个交点时不输出部分分组。另以八层合成 IR 核对路径上限、仅显式的端口绑定、改名和方向不变性，以及同名断链不补接；另逐组核对全局／父子声明各 512 条时的独立限额与 1,024 个端子组。去标识 EDA 档案另核器件身份、封装标识、固定页清单与导出名，并核对两页清单明载的导出器件计数；分组过关不代替这些检查。两页平面投影不再把合法来源页码误当成实例身份或单页限制；本地重放验证目标页与绑定不变。原 `.enet` 查看支持取证方另存的原字节摘要；摘要不符不解码、不比较端子。Windows-native 只读探测未发现会话，原件下载仍待验收。另保存[三档 CLI 独立进程墙钟](docs/P2-ACCEPTANCE.md#从文件启动-cli-的独立基线)，含解析及输出并锁定输入／输出摘要。没有接入真实客户端层次。没有改变 v1 IR 或推进 T01–T18，真实 EDA 客户端和端到端性能仍待验收。

## P2 固定无源工程版本复验 type:progress

- [新版 0.4.4](docs/evidence/eprj3-passive/README.md#044-独立复跑) 与旧版 0.4.2 均真实生成并复读固定 R/C 工程；独立核对六端子一致，格式无错误，仍有两条 ERC `W001`。两次 0.4.4 的选定工件摘要相同，跨版本摘要不同。保留真实客户端打开与原生导出网表核对。

## P1 单层委派限制 type:progress

- Reader 和可选角色使用宿主 `depthLimit` / `maxDepth: 1`。[rc.5 原生探针](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)验证根会话派发成功，实际子会话再次审计时收到 `SPAWN_DEPTH_LIMIT`、没有孙代模型请求。深度不是权限隔离或总量预算，真实模型预算仍待验收。

## P0 隔离安装与默认 Reader 修复 type:progress

- [实际安装和卸载](docs/HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)复现默认 Schema 空路由导致的 Reader 拒绝。修复后真实安装包的入口在隔离 Context 通过命令和原生 Spawn 复验；显式缺项仍拒绝。测试 profile 卸载后组合恢复，不启动浏览器或真实模型。

## P1 原生子作业输出 Token 回执 type:progress

- [原生事件回执](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)仅累计匹配子 Session 的宿主 `outputTokens`；找不到计数则省略，不作费用或预算推断。Reader 与审计探针各用 23 个合成输出 Token 验证，T16 真实模型三组对照仍待重测。

## P1 固定波形实验授权输入 type:progress

- [固定 RLC `tran`/`ac` 输入](docs/SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已冻结字节、显式激励、求解行和 ASCII 输出约定，离线核对与原 IR 拓扑一致。本机只检查 ngspice 版本和二进制摘要；[Linux 无害隔离预检](docs/SIMULATION-ACCEPTANCE.md#linux-隔离预检不执行求解器)实测只读输入、独立可写目录、env、PID/net 与限额。[本轮获授权执行](docs/evidence/rlc-ngspice-waveform/README.md)：`tran` 5,021 行、`ac` 3 行原始输出在 bubblewrap+prlimit 隔离下产生，经列名转换后均 `matches: true`；仍非 Host 受信 runner。

## 标准文献补齐与条目核对 type:progress

- 2026-12-01 用户补齐本地标准：GB/T 4728 第 1–13 部分、GB/T 6988 系列、IEC 60617:2025 快照、IEEE 91/315/991，复制到被 `.gitignore` 排除的 `docs/standards/`（34 MB，23 个 PDF，均含文本层；`git status` 不含这些文件）。
- 三个子代理（`deepseek-v4.1-flash`，GB/T 与 IEC 用 high、IEEE 用 low）产出[标准核对记录](docs/standards-audit/README.md)；队长抽取复核 8 条引文，结论一致。
- 直流电压源候选对照 GB/T 4728.2 / IEC 60617 **S00206「理想电压源」**（形状类别「圆、直线」，PDF 第 61 / IEC 第 194 页）。A00054 将补充说明指向 IEC 60375，本地参考不证明 `+`/`−` 的用法或位置。S01423 长短线属于另一条目；未实现的电池样式请求在三个入口均拒绝；固定内置候选回读除同轴直径外另核左右极性注记，不当作原图要求。双后端固定 RLC 归档补核四个标题中的数值和单位，不用网组匹配代替。历史双后端极性标位置可从固定 SVG 复算，CircuiTikZ 同侧与 Schemdraw 分置分别报告；CircuiTikZ 已更换为独立行坐标源码，实际新版产物待编译复核。第 139 轮修复历史工作台对 TeX 逐字节的旧断言（保留归档并只允许 V1 两条注记差异），全量离线回归 1400/1400；不算新版工作台或外部执行。无标准映射的通用候选不接受精确类型覆盖，同图分类选择仍作用于支持的图元。
- 2026-12-02 接手前序工作：从 [S00206 原图](docs/SYMBOL-AUDIT.md#理想电压源-s00206gbt-内置-svg)核对圆内同轴直径，与 S00205 电流源的横轴直径区分。只调整 GB/T 内置 SVG 候选，不改变 IR、端子网络或机械源码，不放行严格预设。线路标准化与逐后端核对继续；当前暂缓 Reader 实拍及 ego。
- [当前标准核对](docs/standards-audit/README.md)：S01566/S01567 原图为矩形，内标 `≥1`／`&`；S01566 在不致混淆时可用 `1`，A00348 不推荐特征形替代且不准用它组合复杂符号。GB/T 两图都在 PDF 54，AND 属性续至 55；Reader 指令保留有证据的反向角色，不从省略点猜脚数。A00270 的通用框说明不替候选门体签署比例。S00567 电容一般符号与 S00571／S00573 的极性／调节限定符分开记；内置 C1 的固定回读不只量板间距。S00555 对应 GB/T 矩形电阻，§4.4 不以含义相同代替比例要求；固定 R1 的内置回读分别锁定宽、高与引线，未作标准尺寸裁定；请求普通无源的未实现样式时，三个入口统一拒绝，不以家族默认图元替换。S00583 是半圆类（S00585 才含磁芯直线）；A00263 只允许改变半圆数。两份历史 SVG 分别读到曲线段间回退与相邻半圆，不对照成同一构型。S00200 是接地而非仿真节点 0。S01782 原图是内含小三角与 ∞ 的矩形，不能据形状类别认证三角外框。连接和交叉互连依据见[线路记录](docs/standards-audit/connection-lines.md)。
- [IEC S00206](docs/SYMBOL-AUDIT.md#理想电压源-s00206iec-非严格-svg)以本地 2025-06-03 快照补齐非严格 SVG 候选，报告区分参考版次与所选 2026 DB；不动严格预设或机械源码。
- [AND/OR 归档回读](docs/evidence/mixed-gates-source/README.md#本轮获授权执行结果)复算三份轮廓和端子分组；无效、重复或无可见端子的参考图例拒绝出具回执，矩形候选另核对 `&`／`≥1` 与对应门体。
- [线束入口](docs/standards-audit/connection-lines.md#线束入口的输入边界)：Reader 指令区分 S01415 的实体线束／图面合束与电气接点，S01414 的斜笔不作流向或极性依据；IEC 原页与 mock 分别核对条目和指令，合成 IR 验证保守路径；[端子圈与接点](docs/standards-audit/connection-lines.md#空心端子与实心接点)对照 S00017/S00016，填充不明不走裸 X 规则；固定 R1 两份机械归档为实填端点，内置为白填充圈，不从颜色推断多线连接；Reader mock 核对实填端子也需要交点线迹证据，孤立端点不生成交点；[非导电关系](docs/standards-audit/connection-lines.md#非导电关系不是电气网)补录光纤、无线限定连接和机械联动，避免把连续笔画、分支或通信网名当导电网络。对照 GB/T 6988.1 图 66–71，Reader 指令另区分器件分开表示与端子连接，不以重复位号合并网络。图片 Reader 入界要求确定结论有局部观测，不信任模型自报已核实画法；mock 覆盖拒绝与明确圆点正例。共享分析层还拒绝同一导线对与坐标的互斥几何、点／桥有无和端点触及状态，即使连接判定相同；中间未辨清的记录不覆盖已知观察。Reader 指令把同址争议写入一条观察和对应不确定性，区分图形事实未明与连接未明。它也拒绝直传图片 IR 里无归属证据的确定交点，保留结构化拓扑与明确复核证据的既有路径；暂不运行视觉模型。
- [RLC 双后端归档](docs/evidence/rlc-backends/README.md#spice-参考证据的复算规则)的参考分组由有效节点 0 图例决定，拒绝与另一份 SVG 混配的回读；另检查固定标题行序及位置，避免 C1／L1 因共用一对网标而交换身份。保留原回执。暂存的 11 文件本地签名提交 `95ff6fa`，共享定义过滤独立提交 `224d82f`；未推送。双后端标签回读新增 256 KiB 限额和严格 UTF-8，使用同一次读取的原字节计算摘要，历史产物与回执不变。[无源锚点关联](docs/evidence/rlc-backends/README.md#无源端子的几何与文字关联)给 CircuiTikZ 的归档平移量加回同一产物的原点再核横向和基线，拒绝全行等量错位；标签读取也拒绝 `VOUT` 后半段脱离原文字行；双后端固定回读拒绝父组显式遮藏。节点 0 图例也须在 `viewBox` 内，CircuiTikZ 逐段检查基线及横距；回读拒绝第二个 SVG viewport、非绘图父层及非正尺寸画布，不把嵌套坐标当根坐标；在剥离定义和 CDATA 前校验样式表，CircuiTikZ 只允许归档的字体表，Schemdraw 不允许样式表。旧回执不变；双后端读取器、共享校验和专项测试五文件已签名本地提交 `ca2e413`，未混入运放暂存内容。不替代线路追踪。
- 第 180 轮按用户要求[切换独立复核路由](docs/MODEL-ROUTING.md#第-180-轮起gpt-子智能体按任务分配已被第-190-轮取代)：停止派发 Flash；从实时目录按任务复杂度预检并使用 `openai-codex` GPT。原件检查仍受子会话工具限制。
- [S01782 运放输入角色与候选轮廓](docs/SYMBOL-AUDIT.md#运放-s01782输入角色与候选轮廓分开)：原图是矩形示例，不作为通用三角的认证依据；双后端归档回读只从节点 0 图例确定仿真参考。共享 SVG 预处理另经 RLC、运放和固定封装回放，完整排除嵌套定义中的不可见文字；运放回读另拒绝未支持的变换，并核对网标局部坐标及 Schemdraw 非反相标记的两笔交会，并限制回读 SVG 的字节量和编码。回执核验补查 U1 标签、供电显隐、节点 0 图例与分组是否自洽。不改变历史 SVG，也不视作通用 SVG 解析。
- [混合门归档回读](docs/evidence/mixed-gates-source/README.md)复现旧版把显式隐藏的网标算作可见。修订拒绝定义外的显隐与透明度声明，并使用共享预处理避免把 CDATA 的伪标签当作图形；三份历史归档和负例已离线复算；另拒绝 CircuiTikZ 网标下划线与前后文字脱开、嵌套 SVG、非绘图父层及非限定字体样式。回读切片已签名提交 `8e1e03d`。特征形操作标题现由 `operations` 与固定 IR 比对（交换两门标题时分组和网名仍通过，该项拒绝），不改变 T18 判定。
- [SN74HC00N 归档回读](docs/evidence/builtin-package-preview/README.md#独立回读)改用一次有界读取，过滤定义、未实例化的 `<symbol>`、注释与 CDATA 后提取文字；混合嵌套定义闭合错序时拒绝。两份历史回执完整复算相同；另逐口核对固定文字槽，拒绝错行、同位重复和缺供电标题。三种固定封装回读共用变换与可见性准入检查，不按原坐标接纳被父组移位或隐藏的网标，四份历史回执不变。另外以 `--check-names` 比对四份产物各固定槽位的实读网名，并固定相应 IR 原字节摘要；整体改名可保留分组，却不能通过此项。ADS8681W 归档还锁定 16 个编号功能标题与所处域行，错写功能名或交换整对文字也不通过；不从 S01793 的 AD573 示例外推封装。LM393P 固定归档另核两单元极性注记、`OC`、R1/R2 标题行和上拉值；不把候选字面注记当作 S01801 合规或输出电气测量。SN74HC00N 双归档还锁定门体、输出非圆与外引线的接点；不据此排除 S01467 的穿圆画法。三种固定回读均拒绝第二个 viewport、非绘图父层、越界文字锚点或样式表（含定义内）；固定封装十文件切片已签名提交 `a170d49`，在已提交基线上单独复算 27 项通过。文字坐标不证明物理连通或双图供电显隐不同。
- [SPICE 参考与物理接地](docs/SYMBOL-AUDIT.md#仿真参考不等同于接地)：节点 0 只保留文字图例，不推定 S00200 或保护/功能接地；端子网络与导出的仿真节点不变。IEC 快照的 S00202／S01408 均引用 S00200，但这不是并网许可；新 mock 与合成对照分开验证 Reader 指令和三种绘图入口的明确节点 0 声明。SPICE 导出及仿真准备还要求该参考实际被至少一个导出端子使用。SVG 与两个源码入口统一拒绝超长节点 0 图例，不修改网名。
- [S00583 通用线圈](docs/SYMBOL-AUDIT.md#通用线圈-s00583区分弧列与磁芯)复核半圆数可以变化、磁芯为另一构型；内置回归读取全部四弧和引线；冻结的双后端 SVG 各有可复算的矢量读数，保留 CircuiTikZ 中心线偏差，不外推断路或合规。
- [S00567 通用电容原图与逐后端读数](docs/SYMBOL-AUDIT.md#通用电容-s00567主体与逐后端读数)确认两片直线极板和分止于两侧的引线；回读历史 SVG；原页所示板长／板缝约 5:1，三个候选约 3:1 或 2.78:1，记录比例差异而不从点阵推断强制尺寸。不重跑机械后端，也不推及极性变体。电容／线圈的内置报告披露实际 GB/T 分册或 IEC 2025 快照，不给机械库套用条目号。
- [SPST 与开关分册原图对照](docs/SYMBOL-AUDIT.md#单刀开关已知位置不等于常态)：已知开合不推断常态；保留通用预览；开、闭两态的可复算几何绑定本位号的声明状态、触点环与引线，而非只量刀片抬升量。复看 IEC A00060 区分铰接小圆与固定触点圆，不套用为双环依据；内置几何审计补拒未实例化定义中的刀片与圆环，原 18 项候选基线不变。
- [S00205 通用电流源](docs/SYMBOL-AUDIT.md#理想电流源-s00205通用-svg)补齐横于端子轴的笔画，去除未绑定端子的旧箭头；方向约定及机械后端未审定。
- [线路标准核对](docs/standards-audit/connection-lines.md)区分四臂带点交叉、T 型接点与无连接跨越；S00021 式错开双 T 保留两个观察位置，不能把第一处证据借给第二处。复看第 13 页原图后，新增合成双形式对照：两个明确 T 与单个 S00022 式带点四臂生成相同 SPICE 文本；删去四臂连接点后仍拒绝未定的裸 X。同一线迹对与坐标的相反判定须作为一处未决观察，不生成拓扑；不同位置仍独立。离线画法提示按相同站点身份去重和排除矛盾读数；IEEE 991 图 17 补核区分 T 与四臂，缺几何不再计作 X 画法证据；也不借已确认画法作裸 X 判定。直接点桥证据和旧图例不改；T 的点桥直接冲突留待复核，不混同于仅有弧桥且端点看似触及。同一线对的相反确定判定在缺少任一定位时拒绝，不把省略坐标误当作两处。内置 SVG 交点图例按 T、X 区分，显式其他几何不再画 X；不重建布线、不改变连通性和机械源码边界；不相接的 T 无支持画法时明确返回 `RENDER_UNSUPPORTED`，不把限制误报为渲染故障。
- 锯齿电阻的误判已纠正：IEEE Std 315-1975 §2.1.1 的图并列给出锯齿与矩形两种形式（PDF 第 40 页），记录改为 `aligned-with-text`，画法不变。
- 历史修订：早期把仿真参考画成接地图形；现已撤回该候选，只留文字图例。运放等边三角（深度／底＝0.8660）和电感半圆（单弧高／跨＝0.5）仍是内置实现值。三者不能作为对应标准的放行证据。

## 标准合规的版权与复核准备 type:progress

- [版权与使用边界](docs/standards-audit/licence.md)：IEC 声明鼓励为识别/澄清符号含义而引用并要求注明来源、禁止复制或大量抽取；据此标准 PDF 保持本地忽略、不入包（`package.json` 的 `files` 已核不含），实现为独立绘制。
- [逐图元机器记录](docs/standards-audit/glyph-records.yaml)现为 17 条，均留技术复核备注及 `license: pending`；[几何读数](docs/standards-audit/geometry-audit.json)现为 18 项，均为内置 SVG 实现回归；LM393P 全显候选核对两单元输入符号、OC 注记及共享供电行的引线接点；ADS8681W 全显候选核对四域 16 个编号脚的圆心、引线与同列网标；接点读数分别核对带点 T 与带点 X 的实心点和两轴；IEEE 锯齿电阻另复算七段折线与两侧共轴引线；通用电流源新增圆内横向直径、引线接点和无箭头的可复算检查；[IEEE 991 原页复核](docs/standards-audit/ieee-logic-symbols.md#6-原页视觉补核与实施边界)限定分布 AND／OR、图 5／31 矩形示例和不同端子的否定圈，并用 §6.4.1.5 区分端子号留白与实际断线；不替代 IEEE 91、物理脚号资料或几何签署；SPST 的合成开、闭样件读数另核两个端子的引线外侧网标，不接受 SVG 属性与网标同时换侧；矩形 AND／OR 分别绑定 U1／U2 及对应门内标记，四种内置 AND／OR 变体都校验 A/B/Y 引线接到本门轮廓及端子圆心。内置读数拒绝新增 SVG `transform` 属性的图，避免用变换前坐标误判。全部读数通过 `builtin_geometry_checks` 绑定技术记录，不再把同条读数归给机械后端。两份记录都标 `runtime_release: false`，历史签署不覆盖后续实现和其他后端。
- [复核包](docs/SYMBOL-AUDIT.md#标准条目核对2026-12-01仍非运行时放行)：`scripts/export-glyph-review-pack.mjs --out <仓库外目录>` 输出四份 SVG 与供复核人填写的清单，候选引用要求条目号与实际参考版次都匹配；S00583 只对照主体半圆、候选引线另核，S00206 不借同页 S00205 笔画；不复制标准图片、拒绝写入仓库或非空目录。验包要求固定六项，不把附加项纳入可移交内容。复核包按条目携带该版原件的预期摘要；导出不打开 PDF。清单另有各固定 IR 的原字节摘要和实际内置选项，同一 IR 的两种门形可用 `--replay-local` 按本地固定配方复画核对，不使用待验包中的路径和选项；不代替完整实现摘要。移交时可另行保留导出的 manifest 摘要，复核包能检测 SVG 和随包摘要被一起替换。复核前可用 [14 份本地原件摘要](docs/standards-audit/reference-files.sha256)检查字节一致，不补作历史签署或许可证明。另检查[交付契约原字节](scripts/delivery-source-integrity.test.mjs)，锁定原清单及 46 个非缓存源文件；归档证据依摘要保留字节，不受 Git 自动换行转换。[实际安装归档范围复核](docs/standards-audit/licence.md#安装归档范围复核)检查原件与复核材料不进临时包，不代表许可或实际安装；新模式还能比对三个固定成员的当前字节，已过合成检查，真实新包仍待审批。路径范围回执绑定同一份压缩字节，并拒绝大小写别名、文件目录冲突、尾点及保留设备名；历史 `7935455b30af…` 的 86 成员范围复验通过，非当前构建验证。
- 同时修正过期摘要：接受表与图元审计中的旧产物/源码哈希已标注为历史，并给出当前值（几何调整导致差异）。

## 逐图元签署进度（2026-12-01）type:progress

- **17 条记录全部已写 reviewer**：子代理轮次 reviewer-3/4/6/7 覆盖 13 条；最后 4 条由 GUI 会话的 `gui-reviewer/DeepSeek-V4.1-Flash` 在第 8 轮指出缺陷、第 9 轮全部可签。
- 独立绘制、注明来源、不复制标准图是当前做法，并非发布许可。撤销按元件类型的运行时放行：17 条保留技术复核注释，`license: pending`、`runtime_release: false`，严格预设对未核验实现继续拒绝。
- 处置与轮次见 [audits 索引](docs/audits/README.md)。

## 记录驱动的严格门禁与安装后复验 type:progress

- [glyph-records.yaml](docs/standards-audit/glyph-records.yaml) 仅供报告引用。严格预设恢复 fail-closed；接下来需要独立受信的批准记录，绑定实际后端、标准版次、变体、实现摘要、复核与许可范围，不能用类型笔记代替。
- `render` 报告按元件类型给出 `audit_records`；记录文件纳入包清单。
- [安装后回执](docs/evidence/installed-audit-records.json)：归档 `3c090d5c…` 经官方安装 5/5，装好后记录可解析、报告仍引用记录、严格预设仍拒绝并指向该文件，卸载逐字节恢复。

## P1 AND/OR 位号级候选覆盖 type:progress

- [Host 与机械源码](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)接收精确位号覆盖，优先于类型和分类。相同类型的其他门不受影响，拓扑与 IR 不变，源码摘要更新后仍须获授权；严格格式及 Schemdraw 缺图元拒绝不变。工作台位号控件已用真实 Host 回放，编辑/替换 IR、校验回填及切换会话均清除位号覆盖。实际安装页面、符号变体及编译尚未验收。

## P0/P1 子作业取消结果门禁 type:progress

- [原生 Reader 探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)实测已派发子 Agent 收到取消并注销，父命令不返回 IR。Reader/角色共用 Spawn 门禁，取消早于交付时拒绝迟到结果与计数；已准入附件和宿主日志不回滚。

## P0 工作台复核草稿归属 type:progress

- [事件回放](docs/READER-ACCEPTANCE.md#本地复核回放与安装后取证)验证延迟的 Reader 回执与成功的 Host 修订均不能覆盖更新的本地草稿；会话变更清除待上传图像，拒收切换前的文件结果。`noDiagram` 单独提示并保留原内容。客户端门禁不撤销已派发 Host 调用，未替代真实照片闭环。

## P0 锁定版候选归档与同一 IR 合成闭环 type:progress

- [归档验收](docs/evidence/installed-synthetic-review/README.md)：从 `e6d6dd9` 临时构建，DSH rc.5 官方安装后核对 Host/Client 字节。原生 Spawn 假模型的同一 IR 经旧摘要拒绝、合成确认和 Default 重绘，保留来源及临时导出门禁。卸载后的组合与安装前字节相同。真实模型、独立照片复核及已连接工作台不在此结论内。

## P0 T16 日志复验准备 type:progress

- [脱敏投影规程](docs/TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)已修正 rc.5 空工具头和日志缺号处理；[三组对照检查](docs/TOKEN-BASELINE.md#三组脱敏记录的对照检查)用历史脱敏记录复算输入/输出差值，明确旧归档缓存读差因缺测不可得；缺轮、重试、路由变化或缺计数不会产生貌似完整的差值。[rc.5 离线投影探针](docs/TOKEN-BASELINE.md#rc5-离线适配器入口复验)覆盖 90 个普通轮及三组 auto 轮末释放，在本地假适配器入口逐次核对工具与提示。[历史提示对照](docs/TOKEN-BASELINE.md#启用系统提示历史时的轮末边界)识别出宿主已释放后适配器仍可能收到旧提示/声明；插件已接入一次性请求序列重建；rc.5 在三种工具更新能力下复验第一次轻量续轮重建一次、下一轮不重复。[新候选](docs/evidence/t16-three-arm/installed-request-series.json)经 WSL 临时 profile 官方安装 5/5、已安装 Host 和 Client 回放、卸载恢复；未更新实际 Web。当前树归档另经[安装版可见性复核](docs/evidence/t16-three-arm/installed-visibility.json)确认九组臂与轮末重建结论不变。未采集新版 Web 请求。此后用相同归档和已授权的 Go 路由，在[隔离 headless](docs/evidence/t16-rc5-isolated-go/README.md)补齐 Session Controller 后完成三组共 30 轮、Host 工具快照及原始 Token 对照；首采缺服务的 30 轮留作拒绝证据。不能外推到 Web 或最终 provider wire。
- [真实自然语言绘图冒烟](docs/evidence/rc5-live-text-go/README.md)补充隔离 Host 激活、预览、两种候选源码回执及停用证据；仅归档脱敏转录，外部后端未执行。

## P2 单页无源 RLC 离线回读 type:progress

- 适配器新增显式 `IND` / `L0603`，保留端子 1/2；未知封装、其他器件及多页仍拒绝。[固定样例](docs/evidence/eprj3-passive/README.md#044-单页无源-rlc-扩展)用 0.4.4 落盘并独立读取四网八端子及一个 REF，原 RC 归约回执保持一致。旧夹具临时目录清理后，[重建入口](docs/evidence/eprj3-passive/README.md#重建客户端专用测试工程)（2026-12-01 复跑仍与归档基线一致：9 引脚/16 线/4 网/1 REF，[回执](docs/evidence/eprj3-passive/rebuild-2026-12-01.json)）用 0.4.4 复产同摘要工程；目前 EDA CDP/bridge 都未连接。未打开客户端、未做复杂模型或仿真，不改变 T01–T18 判定。

## P2 显式绑定封套的两页平面导出 type:progress

- [P2 两页投影](docs/P2-ACCEPTANCE.md#显式绑定封套导出为两页平面工程)按端子组编码目标网、按实例重编号重复位号，用 0.4.4 两次实际落盘，逐页回读 8/8 端子。两个未绑定的 `GND` 不合并。已补[客户端原始 ENET 核验入口](docs/evidence/eprj3-passive/README.md#windows-客户端全工程网表验收)，以合成反例验证可检出丢页、断开和局部网短接。固定两页投影现有[真实客户端整工程读数及内存 File 比对](docs/evidence/eda-client-two-page/README.md)，并从绑定封套复算同一组端子。[归档组比较](docs/evidence/eda-client-netlist/README.md)拒绝重复键、重复位号与无法归属的多脚记录，同时保留两份历史读数的匹配。未验证客户端独立解析绑定、菜单下载或层次读取，不改变 T01–T18 判定。

## WSL 回归超时复验 type:progress

- [受控复跑](docs/ENVIRONMENT.md#wsl-原生依赖与-rlc-核验超时)：同一固定 RLC 回执校验，从跨挂载依赖到 WSL 原生依赖的三次中位数 5.23 秒 → 0.32 秒，回执一致；源码与依赖同在原生目录，保留所有时限，`vp check` 与全量 1,134 项通过。不是 DSH、绘图或仿真新验收。

## P0 Reader 回执歧义与本地解析边界 type:progress

- [原生 Reader 探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)实测重复 JSON 键不再取后值。Reader 要求单个完整对象，保留一层 JSON 围栏兼容；Reader 与可选角色限制回复块、解析字节数、JSON 深度和标记数。没有重新向模型发送图像，也没有设置生产 Token 预算。

## P0 本地图像对照 type:progress

- [工作台交点复核](docs/READER-ACCEPTANCE.md#reader--复核--重绘)可在待定点旁本地打开限额 PNG 并切换原始大小。事件回放确认不进入 IR/命令/Reader 附件，也不生成连接决议；旧读取得不到新草稿。实际页面、源坐标配准与真图独立复核仍未验收。

## P0 已安装 Client/Host 回放 type:progress

- [归档证据](docs/evidence/installed-local-review/README.md)：从暂存树构建的最新候选包在 DSH rc.5 临时 profile 正式安装，实际 Client 和 Host 用内存 Remote 回放 14 项通过，原生 Reader 探针独立复验 11 对命令。卸载恢复配置。1Password 签名重试仍失败，不改为无签名；真实工作台和照片闭环仍缺。

## P0 结构化文本制图 type:progress

- [离线显式文本入口](docs/TEXT-AUTHORING.md)只支持带单位、编号双端子、明确参考地的 R/L/C 与直流电压源。固定 RLC 文本生成同一 IR 的 SVG 预览、CircuiTikZ 与 Schemdraw 候选，两类源码未执行。DSH rc.5 原生命令和工具执行器已用 `draw_text` 回放同一请求，返回内容相同，普通轮次仍无重工具。工作台通过同一 Host 的本地回放验证预览、下载入口和非空 IR 的二次确认；[rc.5 已安装候选](docs/evidence/installed-text-authoring/README.md)复验 16 项 Client 回放、原生命令/工具一致性和 Reader 回归，卸载后原组合一致。[已认证页面](docs/evidence/workbench-live-text/README.md)实测固定 RLC 的 SVG 预览、TeX/Python 与 IR 下载和 Host 校验；非空稿取消和非法文本拒绝后稿件摘要不变。未验证运行包与候选归档摘要一致。自然语言与新后端产物仍未验收。

## 历史状态：截至第 84 轮 type:state

- v1.0 delivery ZIP 已按 `AGENT-HANDOFF.md` → `DSH-Schematic-PRD.md` → `acceptance.yaml` 阅读并原样放入 `spec/delivery-v1.0/`。源包 bytes 由 `.gitattributes` 保持；生成的 Python bytecode 忽略。
- 基线已提交：`a601fcc feat: 落地原理图插件首版与验证工具链`；后续检查点见本地 Git 历史，未推送。
- `src/core/`、Host、Client、有限 renderer、IR 生命周期、strict glyph gate、环境探测、CI、ERC、受控仿真请求、功能矩阵和T01–T18验收表已落地。
- 本地回归见下方任务进度；delivery manifest 源文件 46 项校验通过（排除 12 项 pycache）；Python 原型发现 52 项、50 项通过、2 项因缺少 jsonschema 出错。
- 环境：首版核实于 Windows，接口依据 DSH 0.2.2-rc.3；2026-11-25 在 Linux/WSL2 复验，当前安装 DSH 0.2.2-rc.5、Node 26.13.1、vp 1.6.0。第 81 轮探测时 Schemdraw/jsonschema/LaTeX/dvisvgm/ngspice 缺失；第 84 轮已在隔离环境安装 Schemdraw 0.23、TeX Live 2023/dvisvgm 3.2.1 与 ngspice-42，完成固定 RLC 双后端与 `op` 执行。真实后端证据仅覆盖固定 RLC，视觉模型闭环、用户 profile/Windows GUI 与远端 CI 仍未验收；第 82 轮已在隔离 web-template profile 的 DSH 页面观察工作台。
- Strict preset在无逐图元核验材料时返回SYMBOL_UNVERIFIED；不宣称标准认证。Reader/validate/render/netlist共用IR生命周期和不确定性门禁。

## 架构与边界 type:goal

1. `src/core/`：schema 验证、符号/电源策略、交叉点解释、拓扑、模型路由、受限 SPICE 导出。
2. Host 操作层：UI 与 agent tool 共用操作函数；每个作业固定配置和路由快照，返回明确错误。
3. Client：使用 DSH slot、locale 和主题变量，提供 IR 编辑、示例、校验、设置与导出操作。
4. 模型只使用 DSH 已注册路由，不维护 API key 或自建 provider registry。图片/OCR 都按不可信数据处理。
5. 读图与绘图预设独立；未知交叉点保留歧义。只有已确认且拓扑一致的 IR 可导出有限 R/C/L/V/I 网表。

## 任务依赖 type:progress

- P0-0：已复核环境、SDK、delivery manifest、CI 配置和实际安装归档清单。历史 Plugin Manager 只读观察到已启用的 active Fiber，不能确认加载的构建版本；第 82 轮已在隔离 web-template profile 完成当前构建的安装/Client 激活/工作台/示例/Validate/内置 SVG Render/卸载清理，用户 web profile 与 Windows 的命令、面板、卸载和远端 CI 仍待实测。见 [安装归档与宿主观察](docs/ENVIRONMENT.md#第-41-轮安装归档与宿主观察)与[第 82 轮检查点](docs/CHECKPOINT-82.md)。
- P0-1：IR v1 identity迁移、canonical/hash、拓扑fingerprint、输出修订审计、交点不确定性门禁、用户确认审计和strict未核验拒绝已完成；逐图元核验记录仍待补。
- 当前 `vp run test`：884/884（第 80 轮 851 项基线 + 安装脚本 33 项）；`vp check` 151 个文件格式合格、103 个文件无 lint 告警（新增第 84 轮检查点后）；`vp run verify:client` 通过，`dist/client.js` 45,618 字节，SHA-256 `10e5731b…`。第 82 轮已在隔离宿主装载验证 Client 激活、工作台面板与命令链（报告/CSV/ERC/仿真请求/网表/内置 SVG，执行请求返回 `SANDBOX_DENIED`）；第 84 轮在隔离环境直接执行固定 RLC 的 Schemdraw/CircuiTikZ 并取得真实 ngspice-42 `op`，T01/T18 升为限定 `PASS`。用户 web profile 与 Windows 未验证；`render_execute`/`simulate_execute` 未接入 Host 受信 runner，默认安全拒绝。Manifest 源校验、环境报告和回归命令写入 `docs/ENVIRONMENT.md`。
- P0-3基础：新增 `applyCrossingConfirmation`，要求新鲜revision/hash、用户确认note和独立证据，保留原始dot/bridge观测并记录审计history；工作台提交人工复核说明并保留修订历史，模型工具不能代为确认；已验证本地模拟读图、确认、重绘链路，真实页面与模型仍待验收。Reader 在向附件服务提交编码图片前检查数量和路由授权，派发前复查授权与停用；证据仅来自本地 Host 模拟。
- P0-2：删除未隔离的本地执行回退。`render_execute` 不向模型工具公开，与普通 `render` 共用渲染设置；仅在受信 runner 和宿主逐次授权均具备时执行。默认安装返回 `SANDBOX_DENIED`，预览与源码导出不受影响。源码与产物分别计算 SHA-256；第 84 轮已在隔离环境直接执行固定 RLC 的两种后端并独立回读实际 SVG（非 Host runner），T01/T18 升为限定 `PASS`。执行器不自称提供网络/文件/进程隔离，runner 隔离责任记录在 `docs/RENDER-EXECUTION.md`。
- P0-2/P0-3/P0-4仍在进行：已有固定 RLC 的真实 TeX/Schemdraw/ngspice 证据；其他器件、图片→IR→人工确认→重绘与真实十轮 Token 数据仍缺。新增 `report`、非认证 ERC 和 `simulate` 请求准备，仍不冒充真实执行；Reader 在 catalog/admission 等待后检测主路由变化，以 `READER_ROUTE_CHANGED` 拒绝未派发任务，T17 本地 Host 回归 26/26 通过。P0-4 Host mock 另覆盖 auto/explicit/always/off、会话隔离、提示词同步、停用和 Agent 销毁清理。
- P0-4：`auto`、`explicit`、`always`、`off` 共用有效激活状态；已覆盖同一实例切换到 `off` 后拒绝旧工具调用、保留设置恢复入口。`auto` 仍靠轻量工具启用，释放由命令、模型工具或 Agent 销毁触发；尚无消息预路由、自动释放与十轮真实 Token 数据。
- 本地 bundle 曾由 Plugin Manager 重新安装并显示 `enabled: true`、`fiberPhase: active`（安装前快照 `20261119-014711-86b5`）。第 82 轮在隔离 profile 复测 Client 激活、工作台、示例、校验、报告/CSV/ERC/仿真请求/网表/内置 SVG 渲染与卸载清理；用户 web profile 未复测，装载状态仍不等于模型、机械后端或 Windows E2E。
- P1-2：工作台和模型工具均可从已校验 IR 导出元件 CSV，保留信号与电源端子映射。[有限 ERC 回归](docs/ACCEPTANCE.md#有限-erc-与共享拓扑错误离线)验证无效引用与冲突不被误报为通过，合法未决仍告警。拓扑报告保留诊断分组，但声明与交点证据矛盾或端子网冲突时不再标记为可出完整网表。`simulate_execute` 默认拒绝；第 84 轮已在隔离环境用真实 `ngspice-42` 执行固定 RLC 的显式 `op`，回执与离线核对一致；Host 受信 runner、`tran`/`ac`、波形金标准与其他模型仍缺。已有 [RLC 工作点离线核验](docs/SIMULATION-ACCEPTANCE.md)。
- P1-3：角色保持默认关闭，任务参数不能改变角色权限；模型目录与图片准入等待结束后重新检查父路由及当前启用状态，派发前重读会话策略。成功回执记录授权来源，不改写 IR；尚未实测真实 Spawn、角色预设或预算。
- T10：[ADS8681W 夹具](tests/fixtures/ads8681w-domains.ir.json)覆盖 16 个编号端子、15 个网络及独立 VREF 显隐策略；已有七个供电、回流与基准角色的专用 ERC，内置 SVG 已分域绘制，仍待浏览器、机械后端和独立产物回读。仅用于 IR 回归，不是接线建议。
- T09：[LM393P 夹具](tests/fixtures/lm393p-pullups.ir.json)和回归验证芯片供电与外部上拉电源分离。内置 SVG 默认显示既有上拉电阻；模拟分析图可用带网名的说明替换已声明且接线匹配的电阻图形。机械后端、浏览器显示和实际产物回读仍待验收。
- T08：工程图与 SPICE 的供电检查会报告同脚跨表冲突，不让后表覆盖前表的坏网络。SN74HC00N 已有四单元内置 SVG，保留同一封装的 14 脚、11 网和一组共享供电；浏览器视觉检查、机械后端与独立产物回读仍待验收。
- T03：[混合来源夹具](tests/fixtures/mixed-gates.ir.json)验证概念级 AND/OR 在特征形与矩形候选间切换时保留源观察和端子网络；仍缺真实图片识读、浏览器验收及机械后端。
- T02：反相与同相运放夹具已有内置 SVG、CircuiTikZ 和 Schemdraw 源码。测试核对输入极性、输出与供电脚映射；隐藏供电脚不改 IR，工程图没有独立供电单元时拒绝隐藏。下一步是在获授权的隔离环境中执行源码，检查产物可读性并独立回读端子网络。
- T01：RLC 金标准覆盖 SPICE 网表回读、两种机械源码的逐元件端子标注。Chromium 已打开内置 SVG 并核对四个元件的左右端子与数值；第 84 轮在隔离环境实际执行 Schemdraw 0.23 与 CircuiTikZ（TeX Live 2023/dvisvgm 3.2.1），实际打开 SVG、核对极性/值/图例并从实际 SVG 独立回读端子分组，T01 升为限定 `PASS`。证据与命令见 `docs/CHECKPOINT-84.md` 与 `docs/evidence/rlc-backends/`。
- Schemdraw 源码已指定无窗口 SVG 输出及固定相对文件名 `diagram.svg`；第 84 轮已在隔离 venv 中实际执行并核对电源极性与参考地图例（提交 `b092906`）。Docker 客户端在 PATH，但本机 Linux engine 不可达，未启动或下载依赖。
- T01/T18：固定 RLC 离线命令已验证文件限额、双摘要及端子分组；另有[只读命令](docs/RENDER-EXECUTION.md#离线核对执行回执)核对执行回执中的源码和产物字节与落盘文件一致。第 84 轮已在隔离环境直接执行两种后端，从各自实际 SVG 独立提取端子分组和参考地，并用离线/联合核对比对回执与文件；T01/T18 升为限定 `PASS`（固定 RLC、非 Host runner）。T17 证据仍为本地 Host 模拟。总体 DoD 未达到，第 40 轮交接见 [交付交接](docs/DELIVERY-HANDOFF.md)。

## 第 40 轮中期评估 type:progress

- 基线 `771c5ea`：本地 346 项测试通过，包含 RLC 端子分组比较、Host 模拟读图与人工复核，以及受信执行边界。已有历史安装记录和内置 SVG 浏览器证据，但当前提交未做已安装 DSH 验收。
- 验收表有 6 项 `PASS`（均按表中证据范围）、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`。真实后端回读、视觉闭环与十轮 Token 对照是优先证据缺口；运放、共享供电、开集/开漏与 ADC 场景仍缺实现。P1/P2 范围不变。
- 目标已恢复，累计第 50 轮为下一检查点。优先取得当前 bundle 的安装、命令和面板证据，并完成至少一条获授权的 RLC 渲染与独立回读；随后补齐第二后端及其余验收。Docker daemon 复查仍不可达，未启动服务。已生成并核对固定 RLC 夹具的两份源码及摘要回执；下一步仍需取得隔离 runner 的执行授权。

## 第 50 轮交付检查点 type:progress

- 运行时代码基线 `64ee8ed`。自 `771c5ea` 新增 10 次本地提交：固定 RLC 双源码及离线回读、运放预览与双后端源码、供电冲突校验和 74HC00 夹具。本地回归由 346 项增至 563 项，本轮复跑全部通过。两个规范目录在此区间未变；交付 manifest 的 46 个受跟踪源文件校验通过，排除 12 个生成缓存。
- [第 50 轮归档](docs/ENVIRONMENT.md#第-50-轮当前运行时代码归档)已检查，未安装。验收仍为 6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`；[PRD 完成定义](spec/delivery-v1.0/DSH-Schematic-PRD.md#15-开发-agent-交付清单与完成定义)未达到，不能结项。P1/P2 范围保留。
- 恢复后的第一项实测：在获授权的锁定 DSH 中验证归档安装、命令、面板和卸载。并行准备受信 runner 与逐次授权，先执行 RLC 单后端并独立回读，再执行第二后端。之后按[交付交接](docs/DELIVERY-HANDOFF.md)推进真实视觉、Token 和受控仿真。

- T16 已有[十轮采集规程与离线汇总](docs/TOKEN-BASELINE.md)：idle/auto/always 各用空会话，记录实际请求的工具、提示段与用量；汇总区分每步首请求、重试和缺测。宿主能否提供所需请求级指标、真实对照数据均待确认。

## 第 60 轮交付检查点 type:progress

- 本地回归 675/675，RLC 专项 14/14，独立复核 67/67；Client 构建与注册及交付 manifest 的 46 个源条目通过。两种机械源码已生成显式参考地图例；未执行，仍须从各自的实际产物独立回读。
- 验收仍为 6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`。整体 DoD 未达到，保留原目标。用户已确认将累计续跑上限从 60 轮调至 80 轮；第 80 轮是下一证据检查点，不等同于验收完成。
- [第 72 轮候选包](docs/ENVIRONMENT.md#第-72-轮包含供电单元校验的候选归档)已包含第 71 轮供电单元映射校验，尚未安装。优先按[宿主验收规程](docs/HOST-ACCEPTANCE.md)在获授权的锁定 DSH 中验证候选包安装、加载身份、命令、工作台与卸载；配置受信 runner 并逐次授权后，按[真实 RLC 采集规程](docs/RENDER-EXECUTION.md#真实-rlc-证据采集)验证单后端，再验证第二后端。真实读图、Token、ngspice、原生角色、标准图元核验及 P2 范围仍保留。

## 第 80 轮交付检查点 type:progress

- [检查点记录](docs/CHECKPOINT-80.md)固定本地 851/851、Client 构建、规范校验及第 72 轮候选包身份。第 77 轮已核对归档全部 103 个文件，尚未在锁定 DSH 安装。真实后端、图像闭环和十轮 Token 仍缺实测。
- 验收计数不变：6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`。自动续跑达到 80 轮上限，总体目标未完成；下一步按[交付交接](docs/DELIVERY-HANDOFF.md)先取得测试 profile 的宿主验收授权。

## 第 81 轮恢复检查点 type:progress

- 第 80 轮检查点后自动续跑额度耗尽而中断。本轮从 `3bd8338`（docs-only 提交）与运行时源码 `4c829ff` 恢复，恢复时工作树干净；`spec/` 两目录与 `771c5ea` 无差异。
- 原依赖目录建于 Windows，含 Windows 原生绑定，在 Linux/WSL2 下无法运行测试；执行 `vp install --frozen-lockfile` 重装后恢复。复验：`vp run test` 884/884（第 80 轮 851 项基线 + 安装脚本 33 项，0 失败 0 跳过）、`vp run verify:client` 通过（`dist/client.js` 45,600 字节，SHA-256 `3b16a9d83362e9e0ed6f50e06fbd82c76777f81edd6f46d75226a4af26b3d085`）、`vp run check` 129 个文件格式合格且 98 个文件无 lint 告警、delivery manifest 46 项 PASS（排除 12 个生成缓存）。
- 新增 `scripts/install-plugin.mjs`（829 行）与 `scripts/install-plugin.test.mjs`（869 行，33 项测试）；`package.json` 增加 `install:plugin`，`.gitignore` 忽略 `.dsh-install/`。脚本经官方 `dsh plugin add` 完成构建、打包、安装与组合校验，内容哈希命名的归档使既有安装可被替换；`--profile` 必须显式指定，不从 `$DSH_PROFILE` 推断。
- 隔离 `DSH_HOME=/tmp/dsh-install-e2e.VTQqSJ/home`（profile `e2e`）实测：空 profile 为 `action=installed`、5/5 校验；覆盖安装为 `action=replaced`，换 `--from` 源后 spec 更新且 bundles 不重复；`--dry-run` 前后 profile 与归档哈希不变（安装与覆盖由执行者回执，本轮复核了清单、bundles、dump-config、Client 摘要与 dry-run）。归档 214,513 字节，SHA-256 `17e2e49a6c66a32c607929e0e9b319a98aeb4b978fede0685ea24f4a13745116`；该归档在随后的文档修改前生成，摘要会随工作树变化，宿主验收应以脚本现场产出的摘要为准。
- 版本漂移：实际安装为 `@deepseek-ai/dsh 0.2.2-rc.5`（`dsh --version` 与 `probe-environment`），文档此前的 rc.3 是历史核实依据。安装目录升级说明的 rc.3/rc.4 条目只涉及 DeepSeek 拒答错误码与搜索默认值，未见插件 Host/Client API 变更；这不等于 rc.5 已验收，装载、命令、面板与卸载仍未实测。
- 第 72 轮候选归档摘要 `5ed29f48…` 在本机已不可取得，不再作为当前候选包；需要时由 `install-plugin` 重新打包，摘要以实际产物和脚本输出为准。脚本 E2E 未安装到 `/root/.dsh/profiles/web`；复核期间一次误装已用官方命令回滚并核对清单哈希，见[第 81 轮检查点](docs/CHECKPOINT-81.md)。
- 验收计数不变：6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`；总体 DoD 未达到，保留总体目标不结项。下一阶段顺序：宿主安装验收 → 真实绘图后端 → Reader 真图 → 生命周期/Token → ngspice → 符号核验与 P2。详见[第 81 轮检查点](docs/CHECKPOINT-81.md)。

## 第 82 轮宿主冒烟检查点 type:progress

- [检查点记录](docs/CHECKPOINT-82.md)固定隔离 web-template profile 的安装/加载/面板/示例/校验/工作台命令链/预设切换与严格预设拒绝/交点确认/CSV 下载/内置 SVG Render/卸载清理与两处修复。隔离 `DSH_HOME=/tmp/dsh-host-e2e.eh3hYA`（profile `host-e2e`，由 shipped web 模板以 `--from-default-profile web` 创建），DSH `0.2.2-rc.5`、Linux/WSL2、`127.0.0.1:3099`；未接触用户 `/root/.dsh/profiles/web`。
- 安装脚本返回 `action=installed`、5/5 校验。真实宿主暴露并修复两处缺陷：Client 缺 `remote.commands` inject（修复后 Client 45,618 字节，SHA-256 `10e5731b…`；旧 45,600/`3b16a9d8…` 只对应第 80/81 轮构建）；`resolvePreset` 拒绝缺省 `element`（修复后 Validate `valid: true`）。工作台命令链实测：报告、元件 CSV、非认证 ERC、仿真请求（`ready-for-authorized-runner`，`netlist_sha256=0ceb5ea6…`）、网表、内置 SVG 渲染均完成；预设 default→ieee-classic 指纹不变（`8a224f2f…`），gbt-strict 返回 `SYMBOL_UNVERIFIED`；x1 disconnected 确认 revision 0→1（`fdcdf004…`→`a115e49f…`），确认后仍 provisional 且网表拒绝；CSV 实际下载 288 字节；Status/Activate/Deactivate 返回 `active` 与 `tools=["schematic"]`；activation=off 保存后 Validate 返回 `SCHEMATIC_DISABLED`，恢复 auto 后恢复 valid=true；Execute backend render 返回 `SANDBOX_DENIED`，符合 fail-closed。卸载后 profile 依赖为空、bundles 仅 base/web-app，重启无工作台或插件 entry。
- 补充实测：rc 示例预设 default→`ieee-classic` 的两次 Render SVG 拓扑指纹均为 `8a224f2f…`；切到 `gbt-strict` 后 Render SVG 返回 `Action failed`、`SYMBOL_UNVERIFIED`（无 bundled verified 图元）；ambiguous 示例 netlist fail-closed（`unresolved crossings: x1`）；人工确认 x1=`disconnected` 成功（revision 0→1，`fdcdf004…`→`a115e49f…`，history 记录 `user-confirmation` 与中文备注），重新 Validate 仍 `provisional`、netlist 仍拒绝；元件 CSV 实际下载 288 字节（C1/R1/V1）。T07 仍 `BLOCKED`，T13/T15 限定 `PASS` 范围不变（无 verified 图元），T01/T18 仍 `BLOCKED`。
- 回归：`vp run test` 884/884；`vp check` 130 个文件格式合格、98 个文件无 lint 告警；`vp run verify:client` 通过。限制：仅隔离 Linux web-template profile；用户 web profile、Windows、真实模型目录/Token/角色/Spawn、真实后端/Reader/ngspice、严格符号未验证；`/schematic {"action":"status"}` 聊天命令因隔离 profile 无模型、Send message disabled，未测；报告/ERC 非认证，仿真仅准备。
- 验收计数不变：6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`；总体 DoD 未达到，保留总体目标不结项。下一步：用户专用 profile + Windows 复验 → 真实绘图后端 → Reader 真图 → 生命周期/Token → ngspice → 符号核验与 P2。详见[第 82 轮检查点](docs/CHECKPOINT-82.md)。

## 第 83 轮候选归档检查点 type:progress

- 干净 HEAD `57935d466b5c1edf33b150e4aa0fec8c61342659`（docs），构建时工作树干净。`vp run verify:client` 通过（`dist/client.js` 45,618 字节、SHA-256 `10e5731b…`）；`vp pm pack` 产物为 `.dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz`，229,294 字节、SHA-256 `18b0debc3aea514119c38544704ba16229daab34be2af088ee2be26588f163a2`、108 个普通条目；包内 `package.json` 保留 `dsh.bundle`/`dsh.client`，未见 `node_modules` 或 Git 条目。
- 隔离 `DSH_HOME=/tmp/dsh-archive-e2e.binHPm`（profile `archive-e2e`，由 shipped web 模板创建）用 `--from` 安装：`action=installed`，5 项检查中 `profile_manifest`/`dependency`/`bundle`/`dump_config` pass、`client_artifact=skip`（`--from` 按设计不比较本地哈希）；已安装 Client 复算为 45,618 字节、`10e5731b…`，与本地一致。
- 启动 DSH `0.2.2-rc.5` 后页面 DOM 含 "Schematic workbench"，`__DSH_BOOT__.entries` 含 `dsh-electronic-schematic`；卸载后 profile 依赖为空、bundles 仅 base/web-app，隔离实例已停止。
- 限制：仅隔离 Linux/rc.5；用户 web profile、Windows、真实模型/Token/角色、真实后端/Reader 未验证；`--from` 不比较本地哈希，归档摘要随重新构建或打包变化。`vp check` 131 个文件格式合格、98 个文件无 lint 告警。T 计数不变（6/8/4），总体目标不关闭。详见[第 83 轮检查点](docs/CHECKPOINT-83.md)。

- T02 补充（不改状态）：反相/同相运放夹具经 Schemdraw 与 CircuiTikZ 实际执行并打开 SVG；极性、反馈、供电显隐可见，show/hide 拓扑指纹不变；仍缺独立端子回读，T02 仍 `NOT_IMPLEMENTED`。见[运放部分证据](docs/evidence/opamp-backends/README.md)。

## 第 84 轮双后端与 ngspice 检查点 type:progress

- [检查点记录](docs/CHECKPOINT-84.md)固定证据提交 `65185fe` 与两处修复 `b092906`/`ba96c68`。固定 RLC 在隔离环境直接执行：Schemdraw `0.23`（Python 3.14.7）生成 5,262 字节 SVG（`0cda9561…`）；TeX Live 2023/pdfTeX + `dvisvgm 3.2.1` 生成 23,019 字节 SVG（`a831818a…`）。两份 SVG 均可在 Chromium 打开，+（VIN）/−（GND）极性与参考地图例可见；从实际 SVG 圆点/文本坐标独立回读得到同一 3 组端子（VIN/GND/VOUT，GND 参考地）。
- 真实 ngspice-42：准备网表 `schematic.cir` 137 字节（`319c5c04…`），原始输出 `ngspice.out` 3,870 字节（`2987415c…`），回执 `simulation.json` 594 字节（`9809aa7c…`）；`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`，`verify.json` 为 `matches: true`。
- T01/T18 升为限定 `PASS`：仅固定 RLC、隔离直接执行（非 Host `render_execute` 受信 runner）；T02 升为限定 `PASS`：反相/同相运放双后端实际执行、实际 SVG 打开、独立回读 9 端子/6 网络、show/hide 指纹相同且 hide 保留供电映射；T08/T09/T10 升为内置 SVG 限定 `PASS`（机械后端不支持特殊器件）；T15 保持限定 `PASS`，新增真实 `op`，不含 `tran`/`ac`、波形金标准或 Host 授权。当前计数 **12 项限定 `PASS`、6 项 `BLOCKED`、0 项 `NOT_IMPLEMENTED`**。
- 宿主补充：在真实 DSH home 的专用 profile `schematic-acceptance` 完成安装（5/5、归档 417,916 B / `f39e7626…`）、页面工作台/boot entry 与官方卸载清理；未登录模型、未做命令/面板交互，Windows 未测。
- T08/T09/T10 升为限定 `PASS`：三个特殊器件的内置 SVG 已在 Chromium 打开并截图；从实际 SVG 独立回读分别匹配固定 IR（14/12/16 端子），show/hide 指纹不变；ADS8681W engineering 上下文隐藏供电正确拒绝。机械后端仍不支持这些器件，不在该限定范围内。
- 回归：`vp run test` 884/884；`vp check` 151 个文件格式合格、103 个文件无 lint 告警（新增本检查点后）；`dist/client.js` 45,618 字节、`10e5731b…`。未接入 Host 受信 runner；其他器件、Reader/Token/严格符号与 P2 未验证；总体目标不关闭。

## 恢复后的任务分解 type:progress

以下是长期 goal 在仓库内的执行映射：每项按依赖的授权与环境拆分，勾选只表示该项本身完成，不改变 [T01–T18](docs/ACCEPTANCE.md) 的验收状态，也不新增 `PASS`。

### 交付与环境

- [x] 在获授权的专用测试 profile 用 `vp run install:plugin -- --profile <名>` 安装当前构建并重启，核对加载身份与包目录摘要（第 82 轮已在隔离 web-template profile 完成安装、重启与 Client 激活；仅限隔离 profile，用户 web profile 与 Windows 未测；对应 T01、T18 的宿主前置证据，当时未改变其状态，第 84 轮后为限定 `PASS`）
- [x] 在隔离 profile 验证工作台面板、示例（Refresh 显示 rc/ambiguous）、Validate、内置 SVG Render、预设切换与严格预设拒绝、交点确认、CSV 下载与工作台命令链（报告/元件 CSV/ERC/仿真请求/网表），保留页面状态与回执（第 82 轮完成；仅限隔离 profile，见[检查点](docs/CHECKPOINT-82.md)）
- [ ] 在专用会话验证 `/schematic {"action":"status"}` 聊天命令回执并保留脱敏输出（第 82 轮因隔离 profile 无模型配置、Send message disabled，未能发送；依赖：已连接页面与可用模型；对应 T01、T18 宿主证据）
- [x] 按[宿主验收规程](docs/HOST-ACCEPTANCE.md)卸载并恢复，记录 bundle、Fiber、命令与工具清理结果（第 82 轮已在隔离 profile 完成卸载清理；用户 profile 与 Windows 未测；无直接 T 编号，属 P0-4 卸载/升级项）
- [x] 在 Windows DSH Desktop 自带的 rc.5 运行时上创建专用 profile，从 tarball 安装/加载工作台/卸载；记录 Client 哈希、boot entry 与页面截图（[证据](docs/evidence/windows-host/README.md)；无直接 T 编号）。Windows 命令/模型与后端执行仍未测。
- [ ] 在 Linux 远端 CI 触发同一套安装、测试与 Client 校验并留档（依赖：推送或触发授权；无直接 T 编号）

### 真实绘图后端

- [x] 在隔离环境安装 Schemdraw 0.23 与 TeX Live 2023 + dvisvgm 3.2.1，记录实际版本（第 84 轮完成；对应 T01、T02、T18）
- [x] 在隔离环境直接执行固定 RLC 单后端（Schemdraw），保存源码、产物、工具版本与执行回执（第 84 轮完成；非 Host 受信 runner；对应 T01、T18）
- [x] 从实际 SVG 独立回读端子组与参考地，用联合核对命令比对回执与落盘字节（第 84 轮完成；仅固定 RLC；对应 T01、T18）
- [x] 对第二后端（CircuiTikZ）重复执行与独立回读（第 84 轮完成；固定 RLC；非 Host 受信 runner；对应 T02、T18）
- [ ] 接入 Host 受信 runner 并取得逐次授权，验证 `render_execute` 真实宿主路径（依赖：Host runner 与授权；对应 T01、T18 的宿主前置证据）
- [ ] 运放、逻辑门、LM393P、ADS8681W、74HC00 的机械后端与浏览器视觉验收（依赖：真实后端与已连接浏览器；对应 T02、T03、T08、T09、T10）

### Reader 真图

- [x] 在 DSH rc.5 通过已授权路由提交固定 RLC PNG，归档真实 `provisional` IR 并从原回执本地 Default 重绘；核对端子、门禁和 Chromium 打开，保留未决项（[证据](docs/evidence/reader-rlc/README.md)，不改变 T 状态）。
- [ ] 固定许可样本、独立标注与已注册 vision 路由，记录实际接收提供商（对应 T03、T07、T11、T12、T14）。[自有纸本夹具](docs/evidence/reader-review-fixture/README.md)已补等版式裸 X 对照与不提示预期数量的空表；仍需同纸本实拍、独立盲标及授权派发。
- [x] 完成合成混合图 → 真实 Reader → 逐器件候选 → Default/IEC 覆盖重绘；首次 `PORT_*` 失败和成功回执均保留（[证据](docs/evidence/reader-mixed/README.md)；对应 T03，限定）。人工确认与安装后重绘仍未完成。
- [x] 完成真实 PD 照片裁片 → Reader → 两个 ambiguous 交叉 → 网表拒绝（[证据](docs/evidence/reader-photo/README.md)；对应 T07，限定）。人工确认与安装后 Default 重绘仍未完成。
- [x] 实测非电路图片（T11，空 IR、不虚构；限定 PASS）与恶意文字（T14，指令未执行；限定 PASS）的 Reader 行为，并保留工具审计。
- [x] 实测无 image 能力路由的 fail-closed 行为：真实目录 `dsh-opencode-go/deepseek-v4-pro` 仅 text，Reader 在派发前返回 `ROUTE_ERROR`，未创建子代理（[证据](docs/evidence/reader-unsupported-model/README.md)；对应 T12）。
- [x] 另行复验恶意图内文字下的 Reader 最小工具权限（配置受限 preset 后 Reader 零工具声明、图片派发与 11 对命令不变，见[回执](docs/evidence/native-spawn-policy/rc5-reader-preset.json)；真实模型对该样本的行为仍未重跑，其他变体未覆盖）。

### 生命周期与 Token

- [x] 在真实宿主用三组各十轮会话观察 off/auto/always 的工作台工具与提示可见性：off 无、auto 轻量、always 重型；Token 合计与原始差值已记录（[证据](docs/evidence/t16-three-arm/README.md)；对应 T16，限定）。
- [x] 从真实 DSH rc.5 测试会话日志投影首轮脱敏用量与工具快照，新增 CLI 与回归；单轮 auto 试跑，不改变 T16（[证据](docs/evidence/t16-smoke/README.md)、[检查点](docs/CHECKPOINT-85.md)）。
- [x] 按[采集规程](docs/TOKEN-BASELINE.md)用 `--patch` 启动三实例采集 idle/auto/always 各十轮并离线汇总（[证据](docs/evidence/t16-three-arm/README.md)；对应 T16，限定）。
- [ ] 实测原生角色**真实模型**预设、预算与重试统计（受限 preset 的工具与绑定已有 [rc.5 回执](docs/evidence/native-spawn-policy/rc5-role-preset.json)；真实模型用量与重试仍缺）

### 仿真

- [x] 安装 ngspice-42 并记录版本（第 84 轮完成，隔离环境；对应 T15）
- [x] 受控 `op` 执行固定 RLC，保存输入、原始输出与回执，核对金标准数值（第 84 轮完成；本地 runner，非 Host 受信 runner；对应 T15）
- [ ] 接入 Host 受控 ngspice runner 并取得逐次授权，验证 `simulate_execute` 真实宿主路径（依赖：Host runner 与授权；对应 T15）
- [x] 评估 `tran`/`ac` 激励、执行门禁与证据，新增固定 RLC 解析波形核验与合成回归（[规程](docs/SIMULATION-ACCEPTANCE.md#固定-rlc-tranac-离线波形核验)）。
- [x] 在单次明确授权后以固定夹具执行 `tran`/`ac`，保存原始输出与独立核验，并从两份归档 raw 逐项复算样本与解析判定；离线复算不新增求解或 Host 执行证据；[第 164 轮全量工作树检查点](docs/DELIVERY-HANDOFF.md#当前工作树检查点)记录 1419 项 Node 与 22 项 Python 回归，不外推至安装或签署（[波形证据](docs/evidence/rlc-ngspice-waveform/README.md)）。第 161 轮新增只读 CLI 一次校验冻结输入、raw、样本、解析基准和两处记录的数值回执，拒绝一致改写 raw 与样本但偏离解析基准的副本。

### 符号与 P2

- [ ] 补齐逐图元标准核验元数据与授权审计，严格预设只放行已核验图元（对应 T03；不改变 T13 的限定 `PASS` 范围）
- [ ] 推进多页解析、复杂模型、指定版本 EDA 回读、端到端性能与扩展图元（依赖：[P2 独立计划](docs/P2-ACCEPTANCE.md)与相应环境；无直接 T 编号）

## 第 230 轮 CI 与打包检查点 type:progress

- GitHub Actions 的 `Plugin checks` 在 ubuntu-latest 与 windows-latest 上通过（[运行 47599701818](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47599701818)）：Node 全量测试、`vp check`、Client 打包自检、5 个 Python 证据回归、安装 dry-run 冒烟、打包范围冒烟与环境探针。
- 此前失败逐项修复：CRLF 检出、POSIX 路径假设、`.dsh-install` 本地链接、安装计划断言的平台差异、Windows `vp` shim 解析；修复记录见 [CI 检查点](docs/CHECKPOINT-CI.md)。
- 运放回读五文件的长期暂存补丁已提交 `5b0c6fd` 并通过双平台 CI；工作树与远端一致。
- 仍不把 CI 通过当作安装后工作台、真实 Reader、后端执行或发布许可的证据。

## 第 260 轮证据与安装检查点 type:progress

- **隔离安装**：当前候选装进临时 `DSH_HOME`，五项检查全过（458,540 字节、`65a523c8…`），回执见 [安装证据](docs/evidence/installed-current-2026-12-06/README.md)；不触碰真实 profile，不是工作台加载。
- **原始 ENET**：重建单页／两页夹具并在客户端导出原始文件（`9692dbd3…` / `07417d39…`），四网／八端子核对通过；历史构建摘要未逐字节复现，已记录。
- **当前双后端**：CircuitikZ 当前源码在 bwrap 隔离编译，`+` 左／`−` 右、三组端子一致且两次编译字节相同；Schemdraw 当前输出与旧归档逐字节相同（[证据](docs/evidence/rlc-current-2026-12-06/README.md)）。
- **独立复核修复**：按 Flash `high` 的证据审计补齐第二次编译产物与日志、摘要绑定极性读取器，测试改为真实回算；CI 双平台通过。
- 仍非 Host 受信 runner，也不构成安装后工作台、Reader 或标准放行证据。

## 第 270 轮复现检查点 type:progress

- **当前 RLC 双后端**：CircuitikZ 极性修正后两次编译字节一致；Schemdraw 输出与归档逐字节相同（[证据](docs/evidence/rlc-current-2026-12-06/README.md)）。
- **运放双后端**：两夹具 × show/hide 共八个归档 SVG 在 bwrap 隔离中全部逐字节复现（[记录](docs/evidence/opamp-backends/repro-2026-12-06.json)）。
- **混合门**：三份冻结源码重新编译/执行，三份归档 SVG 全部逐字节复现（[记录](docs/evidence/mixed-gates-source/repro-2026-12-06.json)）。
- **SPICE 工作点**：当前网表与归档逐字节相同，ngspice-42 `.op` 值复现（[复跑](docs/evidence/rlc-ngspice/repro-2026-12-06.json)）。
- 以上均为 bwrap 隔离执行，不是 Host 受信 runner；不改变 T01–T18 的限定判定。

## 第 283 轮客户端网表扩展 type:progress

- 真实客户端 V4.1.105 的原始 ENET 现覆盖四套夹具：单页 RLC（7,658 B `9692dbd3…`）、两页绑定（7,678 B `07417d39…`）、单页 RC（6,022 B `cf647512…`）、平板双页（7,530 B `122b8420…`）。
- 侧车按页网表与客户端分组的交叉核对：平板双页的 `BUS` 跨页并集、RC 三网均一致；回归锁定。
- 这些仍是合成夹具、平板/投影，不含真实层次、复用、PCB DRC 或端到端性能；不是 Host runner 或许可证据。

## 第 284 轮可选本机执行 type:progress

- 工作台 Host 设置新增「允许后端执行」开关，默认关闭，并显示任意代码执行风险提示；设置经 profile 持久化。
- 开启后插件侧运行固定命令：LaTeX+dvisvgm、Schemdraw、ngspice；bubblewrap 禁网、临时目录、超时与产物上限；bwrap 缺失时失败关闭。
- 固定 RLC 实测：CircuitikZ SVG 23,020 B `bcde4450…`；`op` 得 `v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`（[证据](docs/evidence/plugin-local-runner-2026-12-06/README.md)）。
- 这是操作者级开关，不是 Host 受信 runner，也没有逐次授权；严格预设与许可门禁不变。

- 2026-12-07 在用户授权的 `agent.ts` 实例安装当前包并重启；ego 实际看到 Host settings 复选框与风险提示（[截图](docs/evidence/installed-execution-2026-12-06/host-settings-warning.png)）。实例无会话，未切换开关或执行后端。

## 第 309 轮独立 runner 与一次性授权 type:progress

- 新增独立 runner（`src/runner/**`、`scripts/schematic-runner.mjs`）：Unix socket NDJSON，固定命令，HMAC 一次性 grant，nonce 重放拒绝，签名回执。
- 插件新增 `confirm_execution`（用户动作，模型工具不可见），`render_execute`/`simulate_execute` 必须携带 grant；无 grant、过期、篡改、hash/topology 不符、runner 不可用均失败关闭，不回退 bwrap/直接执行。
- 客户端改为两步确认：显示 backend、源码摘要、拓扑指纹、过期时间；取消不发渲染。
- 固定 RLC 端到端：render 23,020 B `bcde4450…`，simulate `ngspice-42`；证据 [runner-remote](docs/evidence/runner-remote-2026-12-07/README.md)。
- 仍是运维部署的独立 runner，不是 DSH 原生 Host 受信 runner。

## 验收 type:goal

- vp 安装与构建成功，测试覆盖原型政策、歧义阻断、拓扑冲突、路由能力与恶意输入。
- commitlint 正反例验证中文 Angular 提交约束。
- bundle manifest、patch、locale、图标及发布文件清单完整。
- 只读 Reviewer 独立执行验证；真实安装状态与 GUI 观察结果分别记录，未验证部分明确列出。

## 已知工具限制 type:dead-end

当前会话未暴露 memory_* 工具，不能更新记忆插件白板、日志或技能库。本文件与后续交接文档是仓库记录，不冒充插件记忆。
任务板曾因同时提交 `owner` 和 `unowned` 拒绝查询；当前分开筛选已验证可用。
