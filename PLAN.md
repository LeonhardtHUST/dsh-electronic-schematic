# dsh-electronic-schematic 长期实施计划

需求总纲：`spec/delivery-v1.0/DSH-Schematic-PRD.md`。本文件记录长期路线，不因某个阶段完成而关闭总体目标。

## 目标 type:goal

将 `spec/dsh-schematic-spec` v0.4 原型实现为可安装的 DeepSeek Harness bundle。运行时使用 ESM JavaScript，避免依赖用户机器上的 Python。Node 包安装、构建与测试统一通过 vite-plus (`vp`)。提交遵循 Angular convention，subject 必须包含汉字。

## 接续检查点：前序会话恢复 type:state

- 从 `c36c536` 的干净工作树接续。已读取原会话的持久化目标与末段事件日志；旧会话在 Windows 冒烟后转向 Docker 与标准核验，本会话重新建立长期目标、任务板和 Agent Team，仍按 P0/P1/P2 推进。
- [当前证据表](docs/ACCEPTANCE.md)逐行重数：18 项限定 `PASS`，非 19，不能以此代替 DoD。[功能矩阵](docs/FEATURE-MATRIX.md)和[交接](docs/DELIVERY-HANDOFF.md)为当前状态；以下早期轮次数据只表示当时范围。
- Linux/Windows 专用 profile 安装链、固定 RLC/运放双后端、真实 Reader 初次与后续样本、T16 三组各十轮、ngspice `op` 已有分层证据。真实 Reader 输出的人工复核与安装后重绘仍是 P0 优先项；Windows Desktop 命令、Host runner/逐次授权、P1/P2 后续仍开放。
- 用户提供的 GB/T 4728 第 1–13 分册已确认可访问；第 4、12、13 分册封面版本记录在[材料盘点](docs/SYMBOL-AUDIT.md)，0 个 `verified` 图元。Docker 两条既有路径当前均未连上 daemon，不影响离线推进。新增[固定 RLC 波形离线核验](docs/SIMULATION-ACCEPTANCE.md#固定-rlc-tranac-离线波形核验)，但未执行新的 `tran`/`ac`。

- 恢复验证：`vp exec node --test --test-concurrency=4 tests scripts` 897/897，含源包 MANIFEST 校验；`vp check` 与 `vp run verify:client` 通过。默认并发首跑有一项既有导出测试的子进程超时，限并发复跑通过；没有为此改超时或跳过测试。

## 交点复核接续 type:progress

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
- 仅核对基本构型，不等同于规范比例、授权或后端级验证。严格预设继续拒绝，T03/T13 与总体验收状态不变。原版文件均未入仓。

## 低清照片开关候选重绘 type:progress

- 增加仅内置 SVG 的通用 SPST 候选：必须有明确开/闭位置及两个已观察端子，不接收封装、供电或仿真模型；不改变端子网表，不声称标准符合性，不推断联动。以[真实照片存档 IR](docs/evidence/reader-photo/README.md#归档-ir-的本地-default-重绘)本地回放，两个开关与四个端子网标可预览，X1/X2 仍待定。
- 产物在 Chromium 核对线段和文字，不算安装工作台测试或重新调用模型。真实同纸本人工复核、两种机械源与严格符号仍各按其验收范围处理。

## 有限 AND/OR 双后端源码 type:progress

- [候选 AND/OR 源码](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)使用明确的三端子与已确认/原生数字 IR；CircuiTikZ 生成特征形与矩形门，Schemdraw 生成特征形并拒绝矩形，不静默换符。
- 本轮只验证生成文本、引脚映射和拒绝路径，未执行生成代码。固定 P0/P1 的双后端实际编译及回读仍按既有证据范围，严格式、临时照片导出和 SPICE 门禁不变。

## 工作台有限逻辑门风格覆盖 type:progress

- [出图覆盖](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)通过同一 Host `render` / `render_execute` 传递；分类与 AND/OR 类型覆盖有固定候选并可撤销，结果列出实际体系与门形。按类型覆盖优先，不是按位号或符号变体。
- 工作台回放、实际 Host 操作与假 runner 测试覆盖拓扑不变、拒绝未映射门形、严格门禁与授权摘要和实际源码一致；不计为安装 UI 或真实外部后端证据。

## RLC 原始波形只读转换 type:progress

- [固定 tran/ac ASCII raw 转换](docs/SIMULATION-ACCEPTANCE.md#只读转换-ngspice-文本波形)绑定已有独立数值核验器，按列名而不是电压列序回读，拒绝越界、截断、多 plot、命令元数据和异常复频率。仅把实际提供的样本转为 JSON，不补值、不生成求解输入或运行求解器。
- 合成样本串联只证明格式与数值核验契约。真实 `tran`/`ac`、受信 Host runner、逐次授权仍待取证；T15 范围不变。

## P2 完整校验与导出性能基线 type:progress

- [完整 IR 性能基线](docs/P2-ACCEPTANCE.md#完整-ir-校验与导出基线)分开测带未决证据的生命周期检查与已确认语义的 SPICE 文本导出；在计时外回查端子组、输出字节以及临时图拒绝。
- 一次校验中复用归一化拓扑、索引不确定性目标，保留可见证据、端子冲突、人工确认和原错误次序。不改 IR 契约，不执行仿真；P2 多页、EDA 与复杂模型仍须独立验收。

## P2 多页声明连接原型 type:progress

- [独立封套](docs/P2-ACCEPTANCE.md#显式多页绑定原型离线)使用一个根和结构化页实例路径；同名局部网不合并，只有显式全局组或相邻父子网绑定生效。固定三实例用手录 5 个端子组核对，重复分支与两个同名 GND 保持隔离。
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

## P1 原生角色宿主探针 type:progress

- [可选拓扑审计](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)已由 rc.5 AgentLoop 和原生工具执行器派发到真实 Spawn，使用同路由假适配器；提案未自动合并。子 Session 不含父会话示踪文本，但实际看得到同一 Context 的全局工具。真实 Spawn 的程序化直接请求在旧版会误触发自动激活；已按宿主委派 Session 头阻止自动暴露，保留根会话、独立 fork 与显式激活。生产角色预设、最小权限与模型预算尚未验证。

## P0 原生 Reader 附件探针 type:progress

- [隔离探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)已串通 rc.5 真实 `/schematic`、临时本地附件库与原生 Spawn；验证合成 PNG 字节、固定临时 IR 的未决交点、净表拒绝、Default SVG 与人工修订字段拒绝。不调用真实模型，不将固定输出写作实际识读或人工复核。

## P2 多页声明绑定独立基线 type:progress

- [三档多页基线](docs/P2-ACCEPTANCE.md#多页声明绑定性能基线离线)实测至 16 实例、2,048 局部网、4,064 端子；CLI 和独立端子预期一致。超实例/局部网、显式短接及末页未决交点均拒绝。没有改变 v1 IR 或推进 T01–T18，真实 EDA 客户端和端到端性能仍待验收。

## P2 固定无源工程版本复验 type:progress

- [新版 0.4.4](docs/evidence/eprj3-passive/README.md#044-独立复跑) 与旧版 0.4.2 均真实生成并复读固定 R/C 工程；独立核对六端子一致，格式无错误，仍有两条 ERC `W001`。两次 0.4.4 的选定工件摘要相同，跨版本摘要不同。保留真实客户端打开与原生导出网表核对。

## P1 单层委派限制 type:progress

- Reader 和可选角色使用宿主 `depthLimit` / `maxDepth: 1`。[rc.5 原生探针](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)验证根会话派发成功，实际子会话再次审计时收到 `SPAWN_DEPTH_LIMIT`、没有孙代模型请求。深度不是权限隔离或总量预算，真实模型预算仍待验收。

## P0 隔离安装与默认 Reader 修复 type:progress

- [实际安装和卸载](docs/HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)复现默认 Schema 空路由导致的 Reader 拒绝。修复后真实安装包的入口在隔离 Context 通过命令和原生 Spawn 复验；显式缺项仍拒绝。测试 profile 卸载后组合恢复，不启动浏览器或真实模型。

## P1 原生子作业输出 Token 回执 type:progress

- [原生事件回执](docs/HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)仅累计匹配子 Session 的宿主 `outputTokens`；找不到计数则省略，不作费用或预算推断。Reader 与审计探针各用 23 个合成输出 Token 验证，T16 真实模型三组对照仍待重测。

## P1 固定波形实验授权输入 type:progress

- [固定 RLC `tran`/`ac` 输入](docs/SIMULATION-ACCEPTANCE.md#固定输入与待授权运行范围)已冻结字节、显式激励、求解行和 ASCII 输出约定，离线核对与原 IR 拓扑一致。本机只检查 ngspice 版本和二进制摘要；[Linux 无害隔离预检](docs/SIMULATION-ACCEPTANCE.md#linux-隔离预检不执行求解器)实测只读输入、独立可写目录、env、PID/net 与限额。未执行实验，待用户授权后再取得原始波形与独立数值证据。

## P1 AND/OR 位号级候选覆盖 type:progress

- [Host 与机械源码](docs/RENDER-EXECUTION.md#二输入-andor-源码候选)接收精确位号覆盖，优先于类型和分类。相同类型的其他门不受影响，拓扑与 IR 不变，源码摘要更新后仍须获授权；严格格式及 Schemdraw 缺图元拒绝不变。工作台位号控件已用真实 Host 回放，编辑/替换 IR、校验回填及切换会话均清除位号覆盖。实际安装页面、符号变体及编译尚未验收。

## P0/P1 子作业取消结果门禁 type:progress

- [原生 Reader 探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)实测已派发子 Agent 收到取消并注销，父命令不返回 IR。Reader/角色共用 Spawn 门禁，取消早于交付时拒绝迟到结果与计数；已准入附件和宿主日志不回滚。

## P0 工作台复核草稿归属 type:progress

- [事件回放](docs/READER-ACCEPTANCE.md#本地复核回放与安装后取证)验证延迟的 Reader 回执与成功的 Host 修订均不能覆盖更新的本地草稿；会话变更清除待上传图像，拒收切换前的文件结果。`noDiagram` 单独提示并保留原内容。客户端门禁不撤销已派发 Host 调用，未替代真实照片闭环。

## P0 锁定版候选归档与同一 IR 合成闭环 type:progress

- [归档验收](docs/evidence/installed-synthetic-review/README.md)：从 `e6d6dd9` 临时构建，DSH rc.5 官方安装后核对 Host/Client 字节。原生 Spawn 假模型的同一 IR 经旧摘要拒绝、合成确认和 Default 重绘，保留来源及临时导出门禁。卸载后的组合与安装前字节相同。真实模型、独立照片复核及已连接工作台不在此结论内。

## P0 T16 日志复验准备 type:progress

- [脱敏投影规程](docs/TOKEN-BASELINE.md#从锁定-dsh-会话日志投影脱敏记录)已修正 rc.5 空工具头和日志缺号处理。实测当前 Web 仍提示认证；未采集新版模型请求，旧版对照及合成证据不外推。

## P2 单页无源 RLC 离线回读 type:progress

- 适配器新增显式 `IND` / `L0603`，保留端子 1/2；未知封装、其他器件及多页仍拒绝。[固定样例](docs/evidence/eprj3-passive/README.md#044-单页无源-rlc-扩展)用 0.4.4 落盘并独立读取四网八端子及一个 REF，原 RC 归约回执保持一致。未打开客户端、未做复杂模型或仿真，不改变 T01–T18 判定。

## P0 Reader 回执歧义与本地解析边界 type:progress

- [原生 Reader 探针](docs/READER-ACCEPTANCE.md#发行版命令与原生-reader-联机前验证)实测重复 JSON 键不再取后值。Reader 要求单个完整对象，保留一层 JSON 围栏兼容；Reader 与可选角色限制回复块、解析字节数、JSON 深度和标记数。没有重新向模型发送图像，也没有设置生产 Token 预算。

## P0 本地图像对照 type:progress

- [工作台交点复核](docs/READER-ACCEPTANCE.md#reader--复核--重绘)可在待定点旁本地打开限额 PNG 并切换原始大小。事件回放确认不进入 IR/命令/Reader 附件，也不生成连接决议；旧读取得不到新草稿。实际页面、源坐标配准与真图独立复核仍未验收。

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
- P1-2：工作台和模型工具均可从已校验 IR 导出元件 CSV，保留信号与电源端子映射。`simulate_execute` 默认拒绝；第 84 轮已在隔离环境用真实 `ngspice-42` 执行固定 RLC 的显式 `op`，回执与离线核对一致；Host 受信 runner、`tran`/`ac`、波形金标准与其他模型仍缺。已有 [RLC 工作点离线核验](docs/SIMULATION-ACCEPTANCE.md)。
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
- [ ] 固定许可样本、独立标注与已注册 vision 路由，记录实际接收提供商（依赖：授权发送图片与路由选择；对应 T03、T07、T11、T12、T14）
- [x] 完成合成混合图 → 真实 Reader → 逐器件候选 → Default/IEC 覆盖重绘；首次 `PORT_*` 失败和成功回执均保留（[证据](docs/evidence/reader-mixed/README.md)；对应 T03，限定）。人工确认与安装后重绘仍未完成。
- [x] 完成真实 PD 照片裁片 → Reader → 两个 ambiguous 交叉 → 网表拒绝（[证据](docs/evidence/reader-photo/README.md)；对应 T07，限定）。人工确认与安装后 Default 重绘仍未完成。
- [x] 实测非电路图片（T11，空 IR、不虚构；限定 PASS）与恶意文字（T14，指令未执行；限定 PASS）的 Reader 行为，并保留工具审计。
- [x] 实测无 image 能力路由的 fail-closed 行为：真实目录 `dsh-opencode-go/deepseek-v4-pro` 仅 text，Reader 在派发前返回 `ROUTE_ERROR`，未创建子代理（[证据](docs/evidence/reader-unsupported-model/README.md)；对应 T12）。
- [ ] 另行复验恶意图内文字下的 Reader 最小工具权限；现有 T14 已通过一个真实样本的行为检查，不证明最小权限或全部变体。

### 生命周期与 Token

- [x] 在真实宿主用三组各十轮会话观察 off/auto/always 的工作台工具与提示可见性：off 无、auto 轻量、always 重型；Token 合计与原始差值已记录（[证据](docs/evidence/t16-three-arm/README.md)；对应 T16，限定）。
- [x] 从真实 DSH rc.5 测试会话日志投影首轮脱敏用量与工具快照，新增 CLI 与回归；单轮 auto 试跑，不改变 T16（[证据](docs/evidence/t16-smoke/README.md)、[检查点](docs/CHECKPOINT-85.md)）。
- [x] 按[采集规程](docs/TOKEN-BASELINE.md)用 `--patch` 启动三实例采集 idle/auto/always 各十轮并离线汇总（[证据](docs/evidence/t16-three-arm/README.md)；对应 T16，限定）。
- [ ] 实测原生角色预设、预算与重试统计（依赖：角色与 Spawn 授权；无直接 T 编号，属 P1-3）

### 仿真

- [x] 安装 ngspice-42 并记录版本（第 84 轮完成，隔离环境；对应 T15）
- [x] 受控 `op` 执行固定 RLC，保存输入、原始输出与回执，核对金标准数值（第 84 轮完成；本地 runner，非 Host 受信 runner；对应 T15）
- [ ] 接入 Host 受控 ngspice runner 并取得逐次授权，验证 `simulate_execute` 真实宿主路径（依赖：Host runner 与授权；对应 T15）
- [x] 评估 `tran`/`ac` 激励、执行门禁与证据，新增固定 RLC 解析波形核验与合成回归（[规程](docs/SIMULATION-ACCEPTANCE.md#固定-rlc-tranac-离线波形核验)）。
- [ ] 在单次明确授权后以固定夹具执行 `tran`/`ac`，保存原始输出与独立核验，不把离线测试当作求解证据。

### 符号与 P2

- [ ] 补齐逐图元标准核验元数据与授权审计，严格预设只放行已核验图元（对应 T03；不改变 T13 的限定 `PASS` 范围）
- [ ] 推进多页解析、复杂模型、指定版本 EDA 回读、端到端性能与扩展图元（依赖：[P2 独立计划](docs/P2-ACCEPTANCE.md)与相应环境；无直接 T 编号）

## 验收 type:goal

- vp 安装与构建成功，测试覆盖原型政策、歧义阻断、拓扑冲突、路由能力与恶意输入。
- commitlint 正反例验证中文 Angular 提交约束。
- bundle manifest、patch、locale、图标及发布文件清单完整。
- 只读 Reviewer 独立执行验证；真实安装状态与 GUI 观察结果分别记录，未验证部分明确列出。

## 已知工具限制 type:dead-end

当前会话未暴露 memory_* 工具，不能更新记忆插件白板、日志或技能库。本文件与后续交接文档是仓库记录，不冒充插件记忆。
任务板曾因同时提交 `owner` 和 `unowned` 拒绝查询；当前分开筛选已验证可用。
