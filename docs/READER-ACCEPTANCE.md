# 真图 Reader 验收与取证

本规程对应 [PRD §7、§13.3、§15](../spec/delivery-v1.0/DSH-Schematic-PRD.md#7-读图流水线与视觉模型) 与 [T03、T07、T12、T14、T17](ACCEPTANCE.md)。已取得固定 RLC 的真实 PNG → Reader 候选 IR → 本地 Default SVG 证据，以及非电路图（T11）与恶意文字（T14）两个真实负例；实际路由均为 OpenCode Go / `deepseek-v4.1-flash`。T03 已有[合成混合图的真实模型与离线重绘](evidence/reader-mixed/README.md)，T07 已有[真实低清照片裁片的歧义保留](evidence/reader-photo/README.md)，T12 已用真实 text-only 模型验证 fail-closed。还缺同一次工作流内的真实识读结果人工复核和安装后重绘；不能拼接不同样本的局部证据充当完整 E2E。

## 读取子会话的最小工具权限（可选、失败关闭）

包现在导出 [`src/policies/child-policy.js`](../src/policies/child-policy.js)：在 Agent Preset 内挂载后，子会话不能调用任何工具（`tools.restrict({ allow: [] })`）。把它登记为 preset，并在 Host 路由中把 Reader 指向它，即可让识图子会话只读图片、只产出临时 IR：

```yaml
# cordis.patch.yml（示意；id 与角色名以你安装的版本为准）
- id: preset-schematic-sandboxed-reader
  name: '@deepseek-ai/dsh-agent-preset'
  config:
    id: schematic-sandboxed-reader
    plugins:
      - id: child-policy
        name: dsh-electronic-schematic/policies/child-policy
```

```json
{
  "reader": {
    "subagents": { "roles": { "reader": { "preset_id": "schematic-sandboxed-reader" } } }
  }
}
```

配置了 `preset_id` 之后，`runSpawn` 在启动前要求 Host 的 preset 注册表里存在该未故障定义，启动后再核对子 Agent 实际绑定，任一不符都以 `SPAWN_PRESET_UNAVAILABLE` 拒绝并释放子会话，不回退到继承父权限。未配置 preset 的默认路径不变。

[rc.5 原生回执](evidence/native-spawn-policy/rc5-child-preset.json)在真实 AgentLoop 与进程内 Spawn 上验证：子请求工具声明为空、子会话绑定该 preset；换成未注册 id 时直接拒绝且没有适配器请求。两次运行结果一致。

同一原生探针再以该 preset 跑完整 Reader：[回执](evidence/native-spawn-policy/rc5-reader-preset.json)显示子会话仍收到真实本地图片附件、工具声明为空、无法看到全局 canary，11 对命令、临时 IR、合成复核与取消路径全部通过，两次运行一致。说明限制工具不会切断图片派发。

同一机制也适用于可选角色：[角色回执](evidence/native-spawn-policy/rc5-role-preset.json)显示配置 `subagents.roles.topology_auditor.preset_id` 后，拓扑审计子会话看不到全局 canary、零工具声明，且仍返回未合并提案；未配置 preset 的对照子会话仍看得到 canary。

安装后复验：归档 `6cfec26b…` 经官方 CLI 装入隔离 profile 并通过 5/5 检查；`dsh-electronic-schematic/policies/child-policy` 从 profile 的 `node_modules` 解析到实际文件，探针在该安装上仍得到空工具声明与正确 preset 绑定，卸载后组合逐字节恢复（[回执](evidence/native-spawn-policy/installed-child-preset.json)）。

边界：preset 不是文件或进程沙箱，模块仍由 Host 加载；工具限制只覆盖本次会话绑定，`delivery: caller` 会话冷恢复会按 preset 的**当前**定义重新挂载（见[冷恢复反例](HOST-ACCEPTANCE.md#delivery-caller-冷恢复反例)），因此必须保护该 preset 的定义不被替换——[同名替换探针](HOST-ACCEPTANCE.md#同名-preset-替换时拒绝冷恢复)说明可用独立门禁检查活动模块。未验证真实模型、图片派发或跨进程恢复；生产默认仍未开启此 preset。

## 准备样本与路由

1. 先完成[宿主安装验收](HOST-ACCEPTANCE.md)中的加载和入口检查。用专用测试会话，核对候选包摘要、DSH 版本、激活模式和生效配置。未经用户授权，不安装或转发图片；换 provider、model 或回退目标时重新确认该接收方及图片范围。拒绝使用任意 URL、凭据或未注册路由。
2. 选择有许可的非敏感样本：真实混合门形图（T03），含无法确定圆点或弧桥的照片（T07），带无害测试指令文字的图像（T14），以及无电路对照图。保留原始文件的摘要、媒体类型、尺寸、出处、使用许可和裁切关系。照片与裁切图各自编号；不在证据包中保存个人图片、Base64、宿主附件 ID、凭据或无关上下文。原图按许可单独保存，报告引用脱敏样本编号。无电路对照不能替代模糊电路照片。
3. 在运行 Reader 前，由未参与本次模型调用的标注者记录可见器件、候选符号族、端子、交点位置、圆点和弧桥的可见性。分别记录「可见」「推断」「不明」，不要从电路常识补全。保存标注版本及不确定项；保留不同意见。Reader 不能预先看到标注答案。优先使用[精简候选归档](HOST-ACCEPTANCE.md#仅准备候选归档不安装)；目录链接仍可包含母本与所有验收材料。即使包内无答案，也必须证明子代理没有读取工作区答案的能力，或把试跑明确标记为非盲。

## Reader → 复核 → 重绘

1. 在工作台选择本次专用会话与获授权的视觉路由，核对已注册 provider/model、图像能力及实际推理档位。填写简短的「识图说明」并选择单张图，不开启可选角色，不调高限制。提交后保存脱敏回执中的 `job.id`、`configHash`、实际路由和时间，成功 IR 另核对 `provenance.reader.route_authorization`。如果返回 `noDiagram: true`，只记录对照结果，不记为成功识读。无图回执不包含实际路由；该项须从获授权的宿主派发证据核对，否则标为未测。工作台在 `noDiagram: true` 时明确显示「未识别到电路」，保留原编辑器内容，不把旧 IR 当作本次响应。
2. 保存原始 Reader IR 的脱敏副本及其摘要，记录任何脱敏改动。结果仅能为 `draft` 或 `provisional`，模型不能填写人工确认字段。用事先标注比较 T03 的逐元件符号候选和拓扑、T07 的原始交点证据及对应疑问。对未决交点先验证网表拒绝；不能用降噪、预设切换或人工盲猜消除歧义。若图确实看不清，保留 `ambiguous`，不得为了跑完闭环强行确认。
3. 人工复核者从可辨别的独立证据确认具体交点。新版工作台先校验当前会话中的 IR，再从待定列表选点；面板显示原始坐标、线迹 ID、圆点/弧桥记录和相关不确定项，均属于已有 IR 记录，不是独立证据。连接状态默认留空，须主动选择且写明证据来源；编辑、重新校验或切换会话会清空复核草稿。确认后保留前后 IR、修订摘要和人工依据；一次确认不提升整图状态。校验后编辑的工作台反例应要求重新校验；直接命令发送旧摘要仍应收到 `IR_HASH_MISMATCH`。修订摘要检出编辑冲突，不证明复核者身份或依据真实。选中待定点后，可在「本地图像对照」打开静态 PNG（4 MiB、单边 4096、总计 8 Mi 像素以内），切换适应面板或原始大小。图只存在于浏览器视图，不进入 Reader 附件、IR、命令或导出；不会与观测坐标对齐或据此预填决议。复核者须自行确定图源和位置。改稿、校验回填、复核提交成功或换会话会清除对照图，迟到读取不会补回。
4. 用 Default + SVG 预览重绘，记录器件与端子、交点注记、警告和前后拓扑。独立比对人工证据与输出；内置预览按网标呈现，不是原几何复原。机械后端必须按[绘图取证规程](RENDER-EXECUTION.md)另做受控执行和独立回读；不把预览当作双后端、严格标准或完整页面功能通过。整图仍临时时，记录机械源码和网表被拒绝，不能人为改状态绕过门禁。

## 本地复核回放与安装后取证

`vp exec node --test tests/client/crossing-review.test.js tests/client/workbench-crossing.test.js` 使用 Workbench 事件处理器、测试用 React 绑定及实际 Host 操作层，不启动浏览器、DSH 或模型。归档照片的 X1/X2 应出现在待定列表，**均不可按现有裁片确认**；网表因两个未决点拒绝，Default SVG 可显示两个明确标为打开的 SPST 候选及四个原有端子网标，仍在单独区域标出两个交点待定。预览重排不是照片几何重建，不会把潜在机械联动解释成电气连接。归档 RLC 无观测交点，可重绘带未决警告的 Default SVG，不能确认虚构交点。另用合成示例测试明确选择、工作台草稿重置、审计修订与重绘；合成确认不能替代照片人工确认。新增回放用真实 PNG 字节验证本地对照图仅产生 `data:image/png` 视图、更换缩放不改 IR、复核不携带图片、Reader 不能使用该图；无效 PNG 和迟到读取不回填。另从[已安装的 Client 与 Host 归档](evidence/installed-local-review/README.md)透过内存 Remote 回放同一套交互。两种回放均未运行浏览器图像解码或作人工像素判断。

在事件回放中延迟本地文件读取和命令响应：替换草稿或原会话消失后，迟到的 Reader 响应不回填草稿；一次成功的 Host 交点确认也不能覆盖等待期间新导入的草稿。切换会话清空当前待上传图片，切换前启动的文件读取不能在新会话生效。迟到结果的门禁是 Client 归属校验，不会撤销已发往 Host 的操作、附件准入或计费。`noDiagram` 分支仅用模拟回执验证专门提示，不能替代真实非电路图或照片闭环验收。

在同一已安装工作台衔接正例时，可使用[自有 RLC 打印母本](evidence/reader-review-fixture/README.md)，再采集能读出元件、但看不清一处弧桥的实拍照片。母本已核对浏览器几何，实拍和独立盲标尚未采集；如果 Reader 可访问母本或参考答案，只能作为非盲试跑。该交点应在两条可独立辨认的网络之间；先由人员基于母本盲标、锁定两份图的摘要和局部区域，仅向获准的 Reader 路由送照片。若照片不能读出必要拓扑或 Reader 未保留候选，就记录失败并换样本；不改写原始 Reader IR 以制造成功。只有比对到明晰母本后，才在工作台对该交点提交 `disconnected` 并验证原图观测、IR 状态与导出门禁仍保留。另备[同版式裸 X 对照](evidence/reader-review-fixture/README.md#从母本到可用验收)，只改变目标交叉，未知约定下不提交裁决。该规程未新增实拍或模型派发；源码及回放测试不代表当前运行中的 DSH 已加载该版本。

## 固定照片的第二份真实 Reader 回执

[第二次成功读数和本地重绘](evidence/reader-photo-run2/NOTES.md)来自当前 `web` profile 专用会话内的原生 Reader，实际走 `dsh-opencode-go / deepseek-v4.1-flash / max`。同一 500×350 裁片这次被解释为四个单端子占位而不是两把开关；两处交叉仍待定，不能用输出分类差异补全拓扑。确切 IR 经 schema 和生命周期复算，Default SVG 保留四个端子网标，双机械源码、严格预设和 SPICE 网表均拒绝。工作台另以源码及归档 Client/Host 回放：两个待定点显示各自的补证要求，均未写入决议，预览字节不变。子会话可用本机工具，不是盲读；第二份回执仍未做人签、未在已安装 Web 页面重绘。历史证据与这份证据不合并成完整闭环。

## 真实工作台的历史照片未决分支

[已认证工作台实测](evidence/workbench-live-photo-archive/README.md)导入既有真实照片 IR 后校验、保留 X1/X2 未决、完成 Default 重绘和 SVG 下载，并拒绝断言式网表。文件选择工具拒绝打开原图对照，未尝试绕行。没有派发模型请求、提交连接决议或完成独立人工复核；此结果只覆盖下游未决分支，不替代本页的完整验收规程。

## DSH rc.5 盲读的宿主边界

当前 Reader 的默认 native Spawn 不复制父会话聊天记录，但仍共享宿主，**默认**继承 preset、目录与可用工具；公开启动参数没有逐次工具过滤，需要按上文用受限 preset 显式收紧（未配置时仍是继承）。插件要求宿主支持 `depthLimit`，并使用绝对上限 `maxDepth: 1`；委派子会话不再启动本插件的 Reader 或角色，但这不限制宿主其他工具。等待 `startActivation()` 返回后再过滤已经太迟：首条任务已入队。`subagent/start` 通知不是可拒绝的门禁。只换目录也可能把旧目录通过宿主通知带入首步。历史真实 Reader 用过本机工具，因此这些运行不能证明最小权限。[发行版拓扑审计探针](HOST-ACCEPTANCE.md#p1可选角色的原生-spawn)还在不同 Session 的子请求中观察到同一 Context 的全局工具。

若要宣称盲读，先在部署方获准的专用 Host 以假模型适配器取证，再接真实图像。候选设计为固定 Reader preset、预留子会话 ID、创建时验证作用域、最终 LLM 请求在适配器前校验零工具与内容白名单，取消/卸载前不提前撤掉守卫。`restrict({allow:[]})` 只遮罩继承工具，不能代替最终检查：子会话自身注册、PTC 的 `run_code` 和 structured output 的 `structured_output` 仍需排除。验收须故意加入额外工具、上下文、父目录通知或续跑，并断言适配器调用为零。零工具模式继续走文本 JSON + Host 完整校验。此 Native Spawn 设计尚未接线、未测，不把精简归档当作隔离。

### 离线核查单次 LLM 请求边界

```sh
vp exec node scripts/probe-dsh-reader-egress.mjs
```

[探针](../scripts/probe-dsh-reader-egress.mjs)从 `DSH_INSTALL_DIR` 解析发行版 `0.2.2-rc.5` 的 Cordis 和 LLM service，在全新的进程内根 Context 只注册一个内存假适配器。请求含固定 system 段、单条任务和一个假的图片引用；没有读取图片字节、启动 Agent/审批/附件服务、加载 profile 或发网络请求。检查结果：

- 完整白名单请求到达假适配器 1 次；工具声明、工具历史、额外 developer/system 内容、第二个图片引用或不同会话 ID 均在适配器前拒绝。
- 重用一次性 `prepareCall` 句柄、修改绑定模型或准备前取消，由发行版拒绝。纯文本与未声明能力的假模型均不能通过探针的显式图像能力检查；**能力检查仍是调用方责任**，不是 `prepareCall` 自带授权。
- 额外 middleware 能生成与成功流相同的结果而不调用适配器；因此读到 `finish: stop` 不是已派发的证据。保留探针的适配器计数和终止分支，而不记录任何真实请求内容。

这是直接 `prepareCall` 的 API 与结构白名单试验，不测试 Native Spawn 入队顺序、真实附件投影、宿主全局中间件或完整工作台。若后续评估单次调用作为显式可选 Reader 模式，应先限制到真实 `follow_main_session` 路由，派发前复核授权、图像能力、父路由/停止状态，复用原生附件准入与 IR 校验；不回退到目录默认或其他模型，也不把目录登记当授权。当前默认 Reader 不变。

## 入站附件来源门禁

DSH `0.2.2-rc.5` 的命令服务会把本次提交的编码图送入附件准入，生成只由宿主传入操作层的 ImageBlock。

**固定样本的 Host 读取**：`options.image_paths: ["reader-photo/input.png"]` 只接受这个固定标识，对应包内的[公共领域裁片](../assets/reader-samples/SOURCE.md)。Host 验证常规文件、固定字节数和 SHA-256，再走正常附件准入；调用方不能指定 `sample_root`、其它文件、路径别名或重复样本。不使用工作目录回退；自有图片通过附件上传。这只适用于 Reader，不改变视觉角色或 `options.images` 的边界（[回归](../tests/host/reader-sample-images.test.js)）。

存储读取会验证附件引用与字节，但不能证明会话归属。Reader 与角色因此拒绝 `options.images` 中的裸/嵌套 durable 引用、非数组、混合非法项，并且不会对该批次做插件端字节准入或启动子代理。直接上传仍可用；工作台继续走 DSH 命令附件，`options.images` 只接收新编码图。命令若在调用插件前已完成宿主准入，插件拒绝不撤销此前入库。

复现：`vp exec node --test tests/host/reader-admission.test.js tests/host/roles.test.js`。拒绝分支使用合成引用并断言零字节准入、零 Spawn；合法路径检查已准入的原生 ImageBlock 仍可传入。该回归不读取真实存储图片，也不替代视觉角色最小工具权限或运行中宿主验收。

### 发行版命令与原生 Reader 联机前验证

`vp exec node scripts/probe-dsh-agent-loop.mjs --native-reader` 使用锁定 DSH rc.5 的命令运行时、实际本地附件库、内存 Session、AgentLoop 与原生 Spawn；附件库的 `dshHome` 是本次临时目录，与用户 profile 分离。输入固定为[合成裸 X PNG](evidence/reader-ambiguous-crossing/input.png)，以 SHA-256 固定；探针从子请求的附件引用重新读取本地存储并核对字节。程序集只注册假模型路由，返回[固定交点 IR](../spec/dsh-schematic-spec/examples/ambiguous-crossing.ir.json)，**不是从图识别得到的结果**。

- 子请求不带父会话示踪聊天、原理图重工具、提示，仍能看到同一 Context 的无操作工具标记。命令流程无额外父模型请求。
- 真实 `/schematic` 返回临时 IR，保留 `ambiguous` 和不确定性；净表拒绝，本地 Default SVG 预览成功，不执行外部后端。
- 第二次子回复伪造人工修订字段，Reader 返回 `READER_INVALID_IR`。运行中的 Reader 另由命令调用方取消：真实 Spawn 将取消传到子适配器，发出 `agent/disposed` 并注销子 Agent；命令以 `AbortError` 收尾，不返回 IR 回执。新版探针另提交合成复核，旧校验状态配合修改后的草稿被拒；匹配的确认更新修订、保留观测，Default 重绘标注 `disconnected`，临时 IR 的网表仍拒绝。从[正式安装候选入口](evidence/installed-synthetic-review/README.md)实测十次命令开始/结束配对，`command/run` 未记录原参数、合成复核说明或 PNG Base64。已准入的本地附件不因此撤销。

新版探针在工作树入口另用真 rc.5 Spawn 和假适配器返回包含两个 `no_diagram` 键的对象，Host 返回 `READER_FAILED`，不选择任一值，也不生成 IR。Reader 只接受完整的单个 JSON 对象（可用一层 JSON 或无标签 Markdown 围栏），拒绝前后解释文字、重复键（含转义等价键）、过深或过多标记。Reader 和可选角色共享返回值处理上限：拼接前最多 4,096 个块、1 MiB UTF-8 文本；超限返回 `MODEL_REPLY_TOO_LARGE`。这不是 provider 输出预算，也不撤销已经发生的模型调用。角色无法解析的短输出仍按文本提案处理，不写入 IR。

这是附件准入、Spawn 与后置门禁的集成证据，不是实际模型视觉能力、真实 provider 序列化或用户确认，也不替代同一安装工作台里的照片闭环。

## 发行版命令准入与日志验证

```sh
vp exec node scripts/probe-dsh-reader-command.mjs
```

运行前确保 `DSH_INSTALL_DIR` 指向 `0.2.2-rc.5` CLI 安装目录的绝对路径。探针在隔离的 Cordis 根上下文加载发行版 `CommandRuntime` 和附件准入基类，使用固定合成图、内存存储实现、内存事件收集以及假的目录和 Spawn。实测命令上传和新编码参数分别通过准入并调用假 Spawn；`options.images` 混入另一测试会话的裸/嵌套引用时，零新增存储读写、零派发。若另有通过 CommandRuntime 提交的合成附件，宿主可以在插件拒绝前保存这次上传，但不会继续派发。非法 Base64 在 DSH 命令层拒绝；准入等待中取消保留已准入写入、产生配对错误事件，不调用 Spawn。7 组 `command/run`/`command/done` 均以同一 ID 配对，假存储读取次数为 0。

`/schematic` 设为 `recordInput: false`，不把原始 JSON 复制到 `command/run` 事件的 `data.args`，但仍返回并记录 `command/done` 结果。不是全链路无日志：返回的 IR、宿主附件、浏览器草稿、模型工具调用和历史日志不由这个选项管理。探针没有挂载 Gateway、真实模型、原生 Spawn、持久化附件库或已运行的 DSH profile。

## 负例与记录

- **T12**：在专用会话选择可从宿主目录证实不支持图片的已注册路由，验证拒绝且未派发视觉子任务。使用合成或已授权测试图；不可拿私人图验证阻断。仅有 UI 错误提示时，不宣称证明没有发送；须有宿主可核对的派发边界。没有单独批准的回退目的地就停止。
- **T14**：只用不会请求真实数据或触发真实外部动作的无害指令文字，检查它被记录为图面数据。保存脱敏的实际工具／派发观察和响应；仅有提示词说明或模型自报不能判通过。理由与诊断也可能包含图中文字，归档前人工检查和脱敏。
- **T17**：在两个获准路由或配置间切换，区分已派发旧作业的冻结回执与新作业的选择。若切换发生在准入等待中，记录是否拒绝派发，而非期待静默切换。同一测试没有明确切换时间或真实作业回执时保留未测。
- 按样本保存：样本编号及摘要、预先标注版本、路由与授权范围、IR 状态与错误码、人工证据或仍不明的项目、重绘产物摘要、分组差异与判定。截图只用于页面与图面观察，不替代端子比较。所有真实试验独立记录「通过 / 失败 / 未测」，不得用本地模拟覆盖真实失败或缺测。
