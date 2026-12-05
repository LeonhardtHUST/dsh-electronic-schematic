# 固定无源单页：嘉立创 EDA 专业版文件夹工程离线回读

使用 `lceda-connect 0.4.2` 在 WSL2 为[合成 IR](passive.ir.json)和[显式封装选择](footprints.json)构建了一个 V4 `.eprj3` 文件夹工程。先在新临时目录试跑，再在此前不存在的目标下真实落盘。随后由独立侧车读取原理图图元，重建网络；审计者仅对比已落盘产物的读取结果与输入 IR，不用生成器的中间网络作为预期。

| 网名 | 实际端子   | 标志计数 |
| ---- | ---------- | -------: |
| VIN  | R1.1、R2.1 |        0 |
| VOUT | C1.1、R1.2 |        0 |
| REF  | C1.2、R2.2 |        1 |

实测三组六端子均匹配，无额外或悬空端子；`pinCount=7` 包括单独的 REF 标志端点。`spice_ground: true` 映射为 `powers.REF="down"`，回读看见连接在 REF 的标志，**不证明目标模拟器将它当作 SPICE 节点 0**。格式校验 0 错误、0 警告；构建电气检查另报两个 `W001`：VIN/VOUT 没有电源标志。它们在输入里不是电源标志，不为消除警告而添加。构建包含 12 段线，仍生成一个无焊盘、无网络的 PCB 存根，不是可生产的 PCB。

## 手动离线复跑

历史基线锁定 `lceda-connect 0.4.2`；新版 `0.4.4` 单独记录如下。先执行 `vp exec node "$CLI" --version`，不要把同名 PATH 中的其他版本混为已测版本。以下 `CLI` 须指向锁定版本的 CLI JavaScript 文件，`scratch` 为新建的独立临时目录；不使用 `--force` 或 `--gen`。命令不接触当前 EDA 或 DSH 工程。

```sh
vp exec node scripts/export-eprj3-design.mjs docs/evidence/eprj3-passive/passive.ir.json docs/evidence/eprj3-passive/footprints.json > "$scratch/design.json"
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --dry-run --schematic-only
EPRJ3_DETERMINISTIC=1 vp exec node "$CLI" eprj3 run build -- --design "$scratch/design.json" --dir "$scratch/project" --schematic-only
vp exec node "$CLI" eprj3 validate "$scratch/project" --json > "$scratch/validate.json"
vp exec node "$CLI" eprj3 netlist "$scratch/project" --json > "$scratch/netlist.json"
vp exec node docs/evidence/eprj3-passive/verify.mjs "$scratch"
```

[0.4.2 基线](readback.json)保存归约的真实回读、校验统计和实际项目文件摘要。只归档自有夹具与回读，不复制 EDA 侧车内置库。哈希绑定本次证据，不替代读回检查、版本或来源人工核对。

## 0.4.4 独立复跑

2026-11-29 在 WSL2 / Node `26.13.1` 用本机 `lceda-connect 0.4.4` 运行上面的同一流程。试跑没有留下目标工程，真实构建和格式校验退出 0（0 错误、0 警告）；原理图布局 lint 100/100，ERC 仍有 `VIN` 和 `VOUT` 两条 `W001`。独立审计者直接从落盘工程的侧车网表与原始 IR 对比，逐端子确认六端子均对应正确网络，无缺失、额外或重复端子；REF 的第七个符号引脚是标志，不是器件端子。

[0.4.4 回读](readback-v0.4.4.json)和 0.4.2 存档除了 `sha256` 外完全相等：输入、封装选择和 design 摘要相同，工程索引、原理图和 PCB 存根摘要不同。0.4.4 在另外一个新目录重建，三份所列工程文件的摘要及归约读数都相同。这里只对比各自生成、各自回读，未混用 0.4.2 和 0.4.4 的生成器与读取器，也不为跨版本字节差异归因。

上述两个 RC 版本的回读均未打开编辑器、未复读目标客户端自身导出的网表，也未核验字体、编辑性、真实封装、布局/布线或仿真。客户端验收时只打开新建测试项目的 `.eprj3` 索引，保持 `sch/` 与 `pcb/` 子目录同在，不替换或保存用户工程。先读回项目名和页名，再对照本页三组网；即使能打开，仍须单独验证客户端的实际网表。

## 0.4.4 单页无源 RLC 扩展

锁定 `lceda-connect v0.4.4`，按本页同样流程在新目录构建[无源 RLC 夹具](rlc-passive.ir.json)。用[显式封装表](rlc-passive.footprints.json)替代 RC 封装表，校验收尾改用 `vp exec node docs/evidence/eprj3-passive/verify.mjs "$scratch" --rlc`。`L1` 只接受侧车内置 `IND` 和显式 `L0603`；不把 `R0603` 或其他封装猜作电感。此用例不含源、器件模型或激励。

表内是落盘后的侧车独立网表回读；复核代理只看原始 IR、侧车回读和门禁输出，不用生成设计充当预期。另由脚本用手录预期核对，并复跑原 RC 夹具以确认原有结果不变。

| 网名 | 端子       | 标志数 |
| ---- | ---------- | -----: |
| MID  | L1.1、R1.2 |      0 |
| REF  | C1.2、R2.2 |      1 |
| VIN  | R1.1、R2.1 |      0 |
| VOUT | C1.1、L1.2 |      0 |

[归约回执与摘要](readback-rlc-v0.4.4.json)保存 8/8 端子、一枚额外的 REF 标志与 16 段导线；无重复或悬空端子，无侧车网表警告。格式校验 0 错误、0 警告，布局 lint 100/100，ERC 保留 VIN/VOUT 两条 `W001`。PCB 仍是空存根。本次基线项目曾暂存于 `/tmp/schematic-eprj3-rlc.Eu5hnX/project`，旧临时目录已清理；可用下方入口重建。没有打开 EDA 客户端或运行求解器；REF 标志不证明 SPICE 节点 0，`L0603` 也不是实际器件或生产封装验收。

### 重建客户端专用测试工程

```sh
vp exec node scripts/rebuild-eprj3-rlc-fixture.mjs "$CLI"
```

`CLI` 指向可信且本机已安装的 `lceda-connect 0.4.4` 的 `dist/cli.mjs` 绝对路径。本脚本同时核对包清单和 `--version`，只读固定 IR 和封装表，重算设计摘要。它在新临时目录试跑、落盘、做格式检查和独立端子回读；仅当归约回执及各摘要与历史 **0.4.4** 基线一致时输出 `project_index`。失败时不替代目标产物，也不删目录，以便检查日志。2026-11-30 用固定版本实际重建通过，8/8 端子、4 网和 1 个 REF；不打开客户端或执行仿真。2026-12-01 在同一重建工程上补跑并归档[侧车门禁](gates-2026-12-01/manifest.json)：ERC 两条 `W001`（VIN/VOUT 无电源旗标，保留不改）、布局 lint 4 器件/16 线 100/100、PCB DRC 空板 placed-only 100/100。2026-12-01 复跑同一命令仍 `archive_match: true`。[原始 stdout](rebuild-2026-12-01.raw.json) 由脚本直接产生（含 `scope/version/archive_match/client_readback` 与临时路径）；[摘要](rebuild-2026-12-01.json) 是**人工转录**并标明来源、脚本摘要与读取的回执摘要，不是脚本输出格式。从该次 readback 得到 9 个含 REF 标记的引脚、16 段线、4 个网（MID/REF/VIN/VOUT）与 REF 参考地标志；工程本体仍在临时目录，未归档。

客户端验收时由操作者打开输出的测试索引（Windows 从相应 WSL 发行版访问，保留同目录下的工程子目录）。先核对项目、页和图元，再按上表对照由客户端独立导出的网表；不打开、替换或保存其他工程。Windows 原生 MCP 的 `eprj3_netlist` 已通过 WSL 共享路径离线读到重建项目：`Schematic1/P1`、9 个引脚（含 REF 标志）、16 段线、4 网、0 悬空、0 警告；PCB 存根仍空。这是同版侧车跨 OS 文件访问，不是独立客户端实现。同期读探针未连接 CDP 或 bridge，客户端打开和读回仍未测。

## 0.4.4 两页平面夹具

在全新 `scratch` 下用 [固定两页设计](flat-two-sheet.design.json)替换原 `design.json`，按上文 `--dry-run` / `--schematic-only` 流程落盘，再输出 `validate.json` 与 `netlist.json`。2026-12-01 另做两次独立构建并归档原始输出（[两跑回执](flat-two-sheet-2026-12-01/manifest.json)）：两页各 2 器件 4 线段、lint 均 100/100，逐页 netlist 两次逐字节一致（`NET_1` 分属两页、`NET_4`/`NET_2` 隔离、`REF` 各一）。对照执行 `vp exec node docs/evidence/eprj3-passive/verify-flat-two-sheet.mjs "$scratch"`；[实际归约回执](flat-two-sheet.readback.json)含两页端子组、端口/旗标计数及项目文件摘要。只比较每页成员，不从同名标签推断客户端已合并跨页网络。该夹具手工编写，不是 v1 IR 到层次项目的适配器。

## 显式绑定封套的平面投影

[两个实例](bound-pages.wrapper.json)重复使用 `R1`、`R2` 与局部网名 `GND`。根 `BUS` 与子 `IN` 显式绑定，根 `REF_A` 与子 `RET` 绑定到同一个参考组；两个 `GND` 没有绑定。[封装分配](bound-pages.footprints.json)按实例和位号显式列出，不从名称猜测。导出器只写设计 JSON 与位号映射，不改输入，不能打开 EDA 或运行生成器。它重命名根页 `R1/R2`、子页 `R3/R4`，按已解析的组而不是局部网名编号。来源页码仅作为输入元数据校验：本地回归用根 8／子 2、根 7／子 7 两组页码重放，目标页、端子网和位号映射均不变。没有用这些变体重建工程或复测实际 EDA。

```sh
vp exec node scripts/export-eprj3-flat-pages.mjs docs/evidence/eprj3-passive/bound-pages.wrapper.json docs/evidence/eprj3-passive/bound-pages.footprints.json > "$scratch/projection.json"
vp exec node -e 'process.stdout.write(JSON.stringify(JSON.parse(require("node:fs").readFileSync(process.argv[1])).design,null,2)+"\n")' "$scratch/projection.json" > "$scratch/design.json"
# 用前面的同版 --dry-run / --schematic-only 流程构建，再生成 validate.json/netlist.json。
vp exec node docs/evidence/eprj3-passive/verify-bound-pages.mjs "$scratch"
```

0.4.4 在两个独立目录实际生成，格式 0 错误、0 警告，布局 lint 两次 100/100。对落盘后侧车回读的分组按手录预期核对，未用中间设计作答案。根和子页各有 4 个线段，实际 **8/8** 器件端子匹配；跨页信号 `NET_1` 和参考 `REF` 各有两个同名端口或旗标，两组局部 `GND` 分别回读为 `NET_4`、`NET_2`。同版侧车另经 WSL 路径读到同样的网名与导线数；**“0 悬空”没有归档回执**，已改为只描述可复核的事实——逐页 netlist 中每个器件端子都出现在某个网络下。[netcheck](flat-two-sheet-2026-12-01/manifest.json) 在本工程返回 `NO_PAD`（PCB 为空存根，预期），不能用来支持该说法。两次独立构建的 lint 与逐页 netlist 已归档且逐字节一致（同一回执）。同一 [归约回执与项目摘要](bound-pages.readback.json) 两次一致。此处是侧车回读，不是独立第二种实现或 EDA 客户端全工程合并；没有层次导航、封装多单元或仿真，PCB 仍是空存根。

### Windows 客户端全工程网表验收

1. 用前节在独立目录生成测试工程并核对[文件摘要](bound-pages.readback.json)。在 Windows 嘉立创 EDA 专业版仅打开该工程索引，确认项目 `dsh-flat-passive-fixture` 包含 `Schematic1` 下的 `RootSheet`、`BranchSheet`。记下实际客户端版本；不要打开、修改或保存其他工程。
2. 从客户端导出 **嘉立创 EDA / JLCEDA 原始 `.enet`**。如果可以选范围，选择包含两页的整份原理图。原始文件保存在本地，不上传；记录导出范围，不能把逐页导出拼接或手改为全工程结果，也不能用侧车 `eprj3 netlist` 的 JSON 代替。只需导出，无需保存项目。确认工程身份与导出范围之后再运行：

   ```sh
   vp exec node scripts/verify-eprj3-bound-pages-enet.mjs "$CLIENT_ENET"
   ```

3. 预期实际全局端子组为 `NET_1 = R1.1 + R3.1`、`REF = R2.2 + R4.2`、`NET_4 = R1.2 + R2.1`、`NET_2 = R3.2 + R4.1`。只要丢页、错接、短接、悬空或有额外端子就不通过。检测到**同一器件位号**多次出现时拒绝输入（按不支持处理，不是可分类的差异），不把后项覆盖当作成功。按此夹具的约定，无位号、`#` 前缀及无引脚的 `REF` 旗标形态可计数后跳过（先检查其引脚结构）；普通位号即使没有引脚也不能跳过，仍参与重复位号和额外器件检查。注记形态只由合成用例覆盖，归档的真实 File 对象没有这些条目；这不是通用组件分类器。UTF-8 BOM 会被剥离。结构支持但与命名或分组不匹配时返回 `2`（纯改名也走这一路径：拓扑正确但命名不同，自动化检查不要把 `2` 当作“接线错误”）（只展示夹具的已知端子、预期网络及差异计数）；输入不支持或读不了时返回 `1`；命名与拓扑均匹配返回 `0` 并附文件摘要。即使仅改网名不改拓扑，也单独报告而不判为完全匹配。参考网络名匹配不证明求解器把它作为节点 `0`。

[验收器](../../../scripts/verify-eprj3-bound-pages-enet.mjs)只面向本夹具，读取锁定 `lceda-connect 0.4.4` 简化器所用的原始 ENET `2.0.0` 字段（`components.*.props.Designator` 和 `pinInfoMap.*.net`）；只打开所给网表，不读取其他工程文件，不输出项目 ID 或实际未知网名。本夹具的匿名或 `#` 前缀注记最多有一个引脚；遇到同类多引脚记录直接拒绝，不在八端子对照中静默忽略。该限制不是通用 ENET 器件分类规则。[原始格式验收器的正、反例](../../../scripts/verify-eprj3-bound-pages-enet.test.mjs)使用合成文件。另有[Windows V4.1.105 客户端证据](../eda-client-two-page/README.md)：整工程 API 与客户端生成的 `.enet` File 对象内容逐字节一致，读数包括两页共八个端子。**没有下载落盘并归档原始 `.enet`**，因此不能用原始格式验收器从归档重算原件；归档只含去标识读数与原件摘要。脚本检验内容，不认证来源、客户端版本或项目 ID。
