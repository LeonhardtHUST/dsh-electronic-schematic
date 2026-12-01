# 环境与复现记录

首版测量：2026-11-18，Windows 本地；当前环境为 2026-11-25 的 Linux/WSL2，见[第 81 轮环境复验](#第-81-轮linuxwsl2-环境复验)、[第 82 轮隔离宿主冒烟](#第-82-轮隔离-web-template-宿主冒烟)、[第 83 轮干净 HEAD 候选归档](#第-83-轮干净-head-候选归档)与[第 84 轮双后端与 ngspice 证据](#第-84-轮双后端与-ngspice-证据)。下文 2026-11-18 的表格与 PowerShell 命令保留为历史记录，不再代表当前环境。测量期间没有修改宿主配置、安装 Python/TeX/ngspice 或查找凭据。

## 首版机器（2026-11-18，Windows）

| 能力                       | 实测                        | 证据/边界                                                       |
| -------------------------- | --------------------------- | --------------------------------------------------------------- |
| OS                         | win32 x64，10.0.26300       | Node os.release                                                 |
| DSH                        | @deepseek-ai/dsh 0.2.2-rc.3 | 安装包 package.json；commit 未提供                              |
| Node                       | v26.13.1                    | vp 管理的当前运行时                                             |
| vp / vite-plus             | 1.6.0 / 1.6.0               | vp --version                                                    |
| Python                     | 3.13.13                     | 当前 pyenv；直连 executable 见下面命令                          |
| PyYAML                     | 6.0.3                       | Python distribution metadata                                    |
| jsonschema                 | BLOCKED，未安装             | find_spec 返回缺失                                              |
| Schemdraw                  | BLOCKED，未安装             | find_spec 返回缺失                                              |
| latex / pdflatex / dvisvgm | BLOCKED                     | PATH 执行 ENOENT；不代表整块磁盘没有安装                        |
| ngspice                    | BLOCKED                     | PATH 执行 ENOENT                                                |
| 模型目录/vision route      | 本轮未实测                  | 不读取凭据、不将图片发往未知路由                                |
| 受信绘图 runner            | 未注入/未实测               | 执行器不启动进程；默认 `render_execute` 拒绝为 `SANDBOX_DENIED` |
| 真实 DSH 页面              | 本轮未验收                  | 运行 URL 会改变，使用当前会话提示；历史认证失败不当作新页面证据 |
| Linux                      | 首版未运行                  | 2026-11-25 已在 Linux/WSL2 复验，见下节；远端 CI 仍未触发       |

## 复现命令（2026-11-18，Windows）

```powershell
vp --version
vp exec node scripts/probe-environment.mjs
# Windows 的 python.bat shim 不能由 shell:false 直接启动时，传已知的 Python executable：
vp exec node scripts/probe-environment.mjs --python 'C:\Users\Leon\.pyenv\pyenv-win\versions\3.13.13\python.exe'
vp exec node scripts/probe-environment.mjs --manifest spec/delivery-v1.0
vp run test
vp run check
vp run verify:client
```

探测只执行固定版本/模块查询，单次上限 8 秒、64 KiB 捕获、报告输出截断 4 KiB，不安装依赖，不执行来自 IR 的脚本。环境可用性不是外部代码沙箱；此脚本不得用于运行用户提供的 Python/LaTeX。

## 原型测试（2026-11-18，Windows）

在 delivery 的原型目录执行：

```powershell
python -B -m unittest discover -s tests -v
```

本机实际结果：`Ran 52 tests`、`FAILED (errors=2)`。`test_model_routing` 无法导入，`test_schema_valid` 出错；两者均为 `ModuleNotFoundError: No module named 'jsonschema'`。其余 50 个被发现测试通过。整个模型路由测试模块未能发现/执行，因此不能将结果记为 68 项通过；该基线在此环境标记 BLOCKED。

交付 ZIP 提取后对 MANIFEST 全部 58 个条目最初校验通过。Git 仅保存源文件与 PRD 等原始交付物；12 个 `__pycache__/*.pyc` 为生成缓存，已忽略。可复现源文件校验为 46 项，全部 SHA-256/字节数匹配。delivery 路径设置 `-text`，防止跨平台换行转换破坏原始哈希。参考材料未改写。

## CI

[CI workflow](../.github/workflows/ci.yml) 在 Windows/Linux 运行冻结锁文件安装、Node 单测、check、Client 构建与模块注册契约检查。没有安装 LaTeX、Schemdraw 或 ngspice，因此 CI 不会把缺失的真实后端 E2E 判为 PASS。

`voidzero-dev/setup-vp@v1.22.0`、vp 1.6.0、Node 26.13.1 已固定。接口依据 [vp CI 指南](https://viteplus.dev/guide/ci) 和 [v1.22.0 action 输入](https://github.com/voidzero-dev/setup-vp/blob/v1.22.0/action.yml) 核对；`vp install --frozen-lockfile` 已由本机 CLI help 确认。CI 配置存在不代表远端执行成功。本轮未推送。

## 第 41 轮：安装归档与宿主观察

2026-11-19，在源码提交 `fe77cd2` 上构建 Client，并将包写入独立临时目录。可用以下命令复查归档内容（`$dir` 指向新建的独立临时目录）：

```powershell
vp run verify:client
vp pm pack --pack-destination $dir
$pkg = Join-Path $dir 'dsh-electronic-schematic-0.1.0.tgz'
tar.exe -tf $pkg
Get-FileHash -LiteralPath $pkg -Algorithm SHA256
```

- 实测归档 171,467 字节、93 个普通文件；SHA-256 为 `11f259a1a09cf431eba1e7c60c6836320d7e15ce5978f8a6b632d70c6870ff8b`。该摘要只对应本次归档；更新文档或重新打包后的摘要可能不同。
- 清单包含 Host 入口、patch、Client、双语 locale、图标、详情页和运行时 schema、registry、Reader prompt。未见重复或越界路径，也未打入 `node_modules`、Git 元数据或 Python 缓存。归档中的 Client 与本地构建字节一致（44,779 字节，SHA-256 `f9a743be6f7e4f494c82fc183a8113d765c5e62cec06fd81f0ed93e697365366`）。
- Plugin Manager 只读清单显示 `include:dsh-electronic-schematic` 已启用且 Fiber 为 `active`；该信息不能识别已加载的源码版本。本轮未安装归档、未重启、未改 profile；当前归档在 DSH 的命令、面板和卸载验收仍未执行。

## 第 50 轮：当前运行时代码归档

从干净的 `64ee8ed` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。归档 **177,391 字节、94 个条目**，SHA-256 为 `fbd69785fc8abb1262ce7011ba6886e59dde87350019986d950b420639fd0bb3`。

归档中的 Host 入口、patch、Client、回读校验器和供电策略共五个文件与本地构建或源码的摘要一致。打包工具重序列化了 `package.json` 并去掉 `scripts.prepare`；除此之外，解析后的 manifest 相同。Client 保持 44,779 字节，SHA-256 同上次。此次只检查了包内容，未安装、启用、重启或卸载。第 47 轮复查没有可用的已认证浏览器会话；不能用旧版 Fiber 状态证明此归档已加载。

## 第 51 轮：包含 NAND 预览的候选归档

从干净的 `ff20a38` 执行上面的构建和打包命令，产物为 `dsh-electronic-schematic-0.1.0.tgz`，**182,855 字节、96 个普通文件**，SHA-256 为 `97bd148b0af4984d4f534d010a7b8c53339c24dffcd7de9f37a14813f852ff00`。

抽查的七个运行时文件与源码或本地构建字节一致，包括 Host 入口、patch、Client、渲染入口、NAND、回读证据与供电策略。`quad-nand.js` 的 SHA-256 为 `9d49a9178fb629545cd5349302bc2339df62f9c44ecba11e1d8737eaac75275b`。归档 manifest 除打包工具移除 `scripts.prepare` 外，与源码解析后的字段一致。归档保留了 manifest 明确纳入的规范树，其中含五个参考 Python 测试；仓库顶层开发测试与夹具、Git 元数据、依赖目录及 Python 缓存未打入。独立复核中，93 个文件与 `ff20a38` 的 Git blob 字节一致；`LICENSE` 仅有工作区换行差异，其余两项为本地生成的 Client 和打包重序列化的 manifest。归档未安装，未修改当前 DSH 配置。

## 包含 LM393P 与上拉注记的候选归档

从干净的 `7d88b1636f4d6a022a2ca850d8d123125155d8b9` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。归档 `dsh-electronic-schematic-0.1.0.tgz` 有 98 个普通文件，共 187,376 字节，SHA-256 为 `6fa5b5cdccc21d081d293136430dd0b1df4566db73b6148839a3f9f2af193884`。

主代理对照本地字节核验了 8 个文件：Host 入口、patch、生成的 Client、渲染入口、LM393P、上拉省略、NAND 预览和回读证据模块。归档无重复条目、越界路径、依赖目录、Git 元数据或 Python 缓存；与第 51 轮相同，包内仍有明确纳入的参考规范树。独立复核检查了全部 98 个条目的结构、17 个关键文件与固定提交的字节一致性，以及归档 Client 与本地构建的字节一致性；未逐项比对其他文件。此包尚未安装，也未从归档执行代码。

## 第 58 轮：包含 ADS8681W 的候选归档

从干净的 `3f23b91bd4edf4b0a14e19ef91d75639f22305c1` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。产物 `dsh-electronic-schematic-0.1.0.tgz` 含 100 个普通文件，共 192,230 字节；SHA-256 为 `ff02f382f6d4be5272b02548c8a49e23a33bcd9d7b69425a771cf2c1f4470a35`。

已核对 Host 入口、patch、Client、ERC 入口、ADS8681W 角色模块、渲染入口、ADS8681W SVG 和上拉显示模块共 8 项与本地源码或构建的字节一致。独立复核确认 100 个条目均为普通文件，检查归档路径和 tar 头校验值，并比对 20 个关键文件与固定提交的字节，以及生成 Client 与本地构建的字节；未逐项比对所有文件。归档未安装，未从归档执行代码；归档校验不证明宿主装载、命令、工作台或卸载通过。

## 第 60 轮：包含参考地图例的候选归档

从干净的 `d504ac5c3ccf9c06639eb0ce72b37083c31f57a2` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。产物 `dsh-electronic-schematic-0.1.0.tgz` 有 100 个普通文件，共 194,224 字节；SHA-256 为 `3f1fd61243243527ea00ad936ae5b96246d7036dd8299dbcb86e6368cb7eb73a`。

对照本地源码或构建核验了 8 个文件，包含 Host、patch、Client、ERC、ADC 角色模块、渲染入口、ADC 预览和回读证据模块。独立复核检查了全部 100 个条目的归档结构，并核对 8 个关键文件与固定提交的字节一致性，以及归档 Client 与本地构建的字节一致性；未逐一比对全部文件。此包未安装、未执行，包内文档以固定提交为准。

## 第 63 轮：包含执行回执下载的候选归档

从干净的 `cb03e8dfc708a9d2a04c3d691a1037bf4b3c4468` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。候选包 `dsh-electronic-schematic-0.1.0.tgz` 含 100 个普通文件，共 196,071 字节；SHA-256 为 `da01df5650bdf13d7783f67b5be05e26ddf6985e9ea2ac032c9e18f6b34570a2`。

Client 为 45,600 字节，SHA-256 为 `3b16a9d83362e9e0ed6f50e06fbd82c76777f81edd6f46d75226a4af26b3d085`。对照本地构建核验 Client，另核验 Host 入口、patch、渲染入口及三个 Client 源文件。独立复核检查了 100 个条目的归档结构、9 个关键源码与固定提交的字节，以及生成 Client 与本地构建的字节，还确认了中英文回执下载文案与固定文件名已打入。未逐一比对所有文件。此包未安装；仓库的离线核验脚本未打包。包内文档以固定提交为准。

## 第 66 轮：包含候选逻辑门预览的归档

从干净的 `d093774087a9a99892991ef946bb13bb33b77fc0` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。候选包 `dsh-electronic-schematic-0.1.0.tgz` 含 101 个普通文件，共 198,814 字节；SHA-256 为 `dd3ec9ab2df51cc7abc544fb4b507bb4aebaec4857b16d8a593f80e9b3e72726`。

本地核对了 7 个文件，包括新增的逻辑门模块、渲染入口、严格预设核验入口及生成的 Client。Client 保持 45,600 字节，与第 63 轮的 Client 摘要一致。独立复核检查了全部 101 个条目的归档结构、10 个关键源文件与固定提交的字节一致性，以及生成 Client 与本地构建的字节一致性；未逐一比对所有文件。没有安装归档，也未从归档执行代码。

## 第 72 轮：包含供电单元校验的候选归档

从干净的 `4c829ffd9fadf633b49858d8ecadc1f8d94072c8` 执行 `vp run verify:client` 和 `vp pm pack --pack-destination $dir`。候选包 `dsh-electronic-schematic-0.1.0.tgz` 含 103 个普通文件，共 204,198 字节；SHA-256 为 `5ed29f488937060d6c95fc01fd1ec2ef39f4d6daa71f9d91ccf0a937da075fe7`。

对照源码或构建核验了 7 个文件。新的 `src/core/topology.js` SHA-256 为 `b483efca6a523c3242633bfd31b548416e212d1bd2f5241115c1dc347c77a8bc`；Client 仍为 45,600 字节，SHA-256 与第 66 轮相同。独立复核检查了全部 103 个条目的结构、12 个文件与固定提交的字节一致性（11 个运行时或 patch 文件及宿主验收文档）、生成 Client 与本地构建的字节一致性。该轮未逐一比对全部内容；第 77 轮已补齐逐文件核对，见下节。包内文档是打包时的快照，其中的第 66 轮摘要仅适用于历史归档；本包以本节摘要为准。未安装，也未执行包内代码。

### 第 77 轮：第 72 轮候选包逐文件核对

重新计算同一归档的大小和 SHA-256，与第 72 轮记录一致。用 Python `tarfile` 在内存读取普通文件，对照 `git ls-tree` 与 `git cat-file blob` 取得固定提交的原始字节。按打包声明与固定源码列出的预期文件和实际条目均为 103 个，没有缺项、额外文件或重复路径。

| 核对结果                     | 条目数 | 范围                                                                                  |
| ---------------------------- | -----: | ------------------------------------------------------------------------------------- |
| 与提交的 Git blob 逐字节一致 |    100 | 含运行时拓扑、参考规范和打包时的文档快照                                              |
| 仅行尾不同                   |      1 | `LICENSE`：673 处换行为 CRLF，另有一处 LF；仅统一换行后与 Git blob 一致               |
| 打包重序列化                 |      1 | `package.json`：移除 `scripts.prepare`，其余解析字段一致                              |
| 构建产物                     |      1 | `dist/client.js`：不在 Git 树中，与本地生成的 45,600 字节完全一致，摘要与第 72 轮相同 |

独立复核使用内存 tar 解析与 `git cat-file --batch`，直接比对 102 个 Git blob 和一份构建产物，分类与上表一致。未发现其他内容差异。核对只针对这一份归档，未复验重新打包、依赖安装或 DSH 加载；没有解包写盘或运行包内代码。

## 渲染环境复查（2026-11-19，Windows）

2026-11-19（第 51 轮及第 60 轮只读复查）：`docker.exe` 在 PATH，但 `docker version --format '{{.Server.Version}}'` 仍无法连接 Docker Desktop 的 Linux engine 命名管道。`pdflatex`、`dvisvgm` 和 `ngspice` 不在当前 PATH。未启动 Docker、未拉取镜像或安装依赖；没有真实后端执行证据。

## 第 81 轮：Linux/WSL2 环境复验

2026-11-25 在 Linux/WSL2 复验当前工作树，仓库位于 `/mnt/d`。此前 2026-11-18 的 Windows 测量与 PowerShell 命令是历史记录，不再代表当前环境。

| 能力                       | 实测                                         | 证据/边界                                      |
| -------------------------- | -------------------------------------------- | ---------------------------------------------- |
| OS                         | linux x64，6.18.58.1-microsoft-standard-WSL2 | `probe-environment` 与 `os.release()`          |
| DSH                        | @deepseek-ai/dsh 0.2.2-rc.5                  | `dsh --version` 与 `probe-environment`         |
| Node                       | v26.13.1                                     | `node --version`                               |
| vp / vite-plus             | 1.6.0 / 1.6.0                                | 仓库锁文件；`vp exec` 内解析到的本地版本       |
| Python                     | 3.14.7                                       | `probe-environment`；PyYAML 6.0.3              |
| schemdraw / jsonschema     | BLOCKED，未安装                              | `find_spec` 返回缺失                           |
| latex / pdflatex / dvisvgm | BLOCKED                                      | PATH 执行 ENOENT                               |
| ngspice                    | BLOCKED                                      | PATH 执行 ENOENT                               |
| 模型目录/vision route      | 本轮未实测                                   | 未发送图片，未读取凭据                         |
| 受信绘图 runner            | 未注入                                       | `render_execute` 仍默认拒绝为 `SANDBOX_DENIED` |
| 真实 DSH 页面              | 本轮未验收                                   | 未安装到当前 profile，未重启实例               |
| 远端 CI                    | 未触发                                       | 未推送；本地复验不能替代远端执行               |

依赖重装：原 `node_modules` 在 Windows 上安装，只含 Windows 原生绑定，在 Linux 下无法运行测试；执行 `vp install --frozen-lockfile` 后恢复。锁文件与 `spec/` 均未改动。

版本说明：仓库外直接执行 `vp --version` 为全局 CLI `1.8.0`；`probe-environment` 在 `vp exec` 环境内解析到仓库 `node_modules/.bin/vp`，即项目锁定的 `1.6.0`。本页表格记录项目本地版本，CI 与 `package.json` 也固定为 `1.6.0`。

### 复验命令与结果

```sh
vp install --frozen-lockfile
vp run test
vp run verify:client
vp run check
vp exec node scripts/probe-environment.mjs
vp exec node scripts/probe-environment.mjs --manifest spec/delivery-v1.0
```

- `vp run test`：884/884 通过，0 失败 0 跳过（第 80 轮基线 851 项 + 安装脚本 33 项）。
- `vp run verify:client`：第 82 轮修复后重建通过，`dist/client.js` 45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`（第 81 轮原记录为 45,600 字节、SHA-256 `3b16a9d8…`，该摘要只对应第 80/81 轮构建；见[第 82 轮检查点](CHECKPOINT-82.md)）。
- `vp run check`：151 个文件格式合格，103 个文件无 lint 错误或告警（含第 81–84 轮检查点与证据文件）。
- 交付清单：`--manifest spec/delivery-v1.0` 核对 46 个源文件通过，排除 12 个生成缓存。
- `probe-environment`：上表版本与缺失项即本次输出；探测脚本行为与限制同前文。

### 隔离 DSH_HOME 的安装实测

在 `mktemp -d` 创建的隔离 `DSH_HOME=/tmp/dsh-install-e2e.VTQqSJ/home`、profile `e2e` 中验证一键安装脚本，脚本 E2E 未接触 `/root/.dsh/profiles/web` 或运行中的实例；复核期间一次误装已回滚并核对清单哈希（见[第 81 轮检查点](CHECKPOINT-81.md)）。（安装与覆盖步骤见执行者回执；清单、bundles、`--dump-config`、Client 摘要与 `--dry-run` 于本轮复核。）

- 空 profile：`action=installed`，`verified=true`，5/5 组合校验（profile 清单、依赖、bundles、`--dump-config`、Client 摘要）。
- 覆盖安装：`action=replaced`；换 `--from` 源后 profile 依赖规格更新为新的 `file:` 归档，`dsh.profile.bundles` 不重复。
- `--dry-run`：只输出计划，`DSH_HOME` 与归档哈希前后不变。
- 本次归档：`.dsh-install/dsh-electronic-schematic-0.1.0-17e2e49a6c66.tgz`，214,513 字节，SHA-256 `17e2e49a6c66a32c607929e0e9b319a98aeb4b978fede0685ea24f4a13745116`。该归档在随后的文档修改前生成，摘要随工作树变化；宿主验收应以脚本现场产出的摘要为准。
- 复核时另行确认：隔离 profile 的 `dependencies` 为该归档的 `file:` 规格，`dsh.profile.bundles` 含 `@deepseek-ai/dsh-base` 与 `dsh-electronic-schematic`，`dsh --profile e2e --dump-config` 输出含 `- id: dsh-electronic-schematic`，已安装 `dist/client.js` 与本地构建摘要一致。

已知边界：Windows 的 `ComSpec` 命令解析已实现并有单元测试，但未在 Windows 实机运行该脚本；`--from` 只要求安装后 `dist/client.js` 存在，不比对本地哈希；`--no-verify` 跳过校验；运行中的实例需重启或刷新；重复运行可能在 `.dsh-install/` 同时保留 canonical `dsh-electronic-schematic-0.1.0.tgz` 与内容哈希名文件。`--dsh-home` 缺省为 `$DSH_HOME` 或 `~/.dsh`，隔离复验必须显式指定；经 `vp run` 调用时 stdout 含 vp banner，严格单行 JSON 用 `vp exec node scripts/install-plugin.mjs`；安装成功但校验失败不会自动回滚，用官方 `remove` 命令回退。组合校验只证明 profile 记录与 Client 字节，不证明命令、面板或卸载行为。

### 与历史 rc.3 的版本差异

文档此前的 `0.2.2-rc.3` 是历史接口核实依据；当前实际安装为 `0.2.2-rc.5`。安装目录升级说明中，rc.3 条目只涉及 DeepSeek 拒答错误码，rc.4 条目只涉及搜索默认值，未见插件 Host/Client API 变更。第 82 轮已在隔离 web-template profile 对 rc.5 完成一次安装/装载/命令/面板/卸载冒烟（见下节）；用户 web profile 与 Windows 的兼容性验收仍未完成，不能据此宣称 rc.5 已全面验收。

## 第 82 轮：隔离 web-template 宿主冒烟

2026-11-25 在 Linux/WSL2 的隔离 `DSH_HOME=/tmp/dsh-host-e2e.eh3hYA` 中复验真实宿主路径，profile `host-e2e` 由 shipped web 模板以 `--from-default-profile web` 创建。未接触用户 `/root/.dsh/profiles/web`，未重启用户实例。

```sh
H=/tmp/dsh-host-e2e.eh3hYA
vp exec node scripts/install-plugin.mjs --profile host-e2e --dsh-home "$H"
DSH_HOME=$H dsh --profile host-e2e --no-open --host 127.0.0.1 --port 3099
DSH_HOME=$H dsh plugin --profile host-e2e remove dsh-electronic-schematic
```

- 安装：`action=installed`、`verified=true`，5/5 组合校验通过。
- Client：修复前激活报 `cannot get property "remote.commands" without inject`；补 `inject` 后重建 Client 为 45,618 字节、SHA-256 `10e5731b…`。
- 页面：侧栏出现 "Schematic workbench"，面板可打开；示例 Refresh 显示 rc/ambiguous。修复缺省 `element` 后 Validate 返回 `valid: true`、`errors: []`、拓扑与 fingerprint、IR；报告、元件 CSV、非认证 ERC、仿真请求、网表与内置 SVG 渲染均按回执完成，Execute backend render 返回 `SANDBOX_DENIED`。逐项结果见[第 82 轮检查点](CHECKPOINT-82.md)。
- 卸载：`dsh plugin --profile host-e2e remove dsh-electronic-schematic` 后 `dependencies` 为空、bundles 仅 `@deepseek-ai/dsh-base`/`@deepseek-ai/dsh-web-app`、`node_modules` 插件目录消失、`--dump-config` 无插件；重启后无工作台与插件 entry，无相关 console 错误。
- 限制：只覆盖隔离 web-template profile、DSH `0.2.2-rc.5`、Linux/WSL2；用户 web profile、Windows、真实模型/Token/角色/Spawn、真实 CircuiTikZ/Schemdraw/ngspice、Reader 真图与严格符号仍未验证。报告/ERC 不是标准认证，仿真请求未执行。

## 第 83 轮：干净 HEAD 候选归档

2026-11-25 从干净 HEAD `57935d466b5c1edf33b150e4aa0fec8c61342659`（docs: 记录第82轮状态与激活实测）构建并安装候选归档；构建前工作树干净，本轮未改代码或提交。环境仍为 Linux/WSL2、DSH `0.2.2-rc.5`。

```sh
vp run verify:client
vp pm pack --pack-destination <mktemp>
# 将产物复制为 .dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz
H=/tmp/dsh-archive-e2e.binHPm
DSH_HOME=$H dsh --profile archive-e2e --from-default-profile web --dump-config
vp exec node scripts/install-plugin.mjs --profile archive-e2e --dsh-home "$H" \
  --from .dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz --json
DSH_HOME=$H dsh --profile archive-e2e --no-open --host 127.0.0.1 --port 3099
DSH_HOME=$H dsh plugin --profile archive-e2e remove dsh-electronic-schematic
```

- 归档：229,294 字节，SHA-256 `18b0debc3aea514119c38544704ba16229daab34be2af088ee2be26588f163a2`，108 个普通条目；包内 `package.json` 保留 `dsh.bundle`/`dsh.client` 元数据，未见 `node_modules` 或 Git 条目。
- 安装：`action=installed`；5 项检查中 4 项 pass，`client_artifact=skip`（`--from` 按设计不比较本地 Client 哈希）；已安装 `dist/client.js` 独立复算为 45,618 字节、SHA-256 `10e5731b…`，与本地构建一致。
- 加载：DSH `0.2.2-rc.5` 页面 DOM 含 "Schematic workbench"，`__DSH_BOOT__.entries` 含 `dsh-electronic-schematic`；本轮未在页面执行命令或模型步骤。
- 卸载：`dsh plugin --profile archive-e2e remove dsh-electronic-schematic` 后 profile 依赖为空、bundles 仅 `@deepseek-ai/dsh-base`/`@deepseek-ai/dsh-web-app`；隔离实例已停止。
- 限制：只覆盖隔离 Linux web-template profile；用户 web profile、Windows、真实模型/Token/角色、真实 CircuiTikZ/Schemdraw/ngspice 与 Reader 未验证；`--from` 不比较本地哈希，归档摘要随重新构建或打包变化。详见[第 83 轮检查点](CHECKPOINT-83.md)。

## 第 84 轮：双后端与 ngspice 证据

2026-11-25 在 Linux/WSL2 的隔离目录/venv 中完成固定 RLC 的真实后端与求解器执行；不是 Host `render_execute` 受信 runner。工具版本经实际命令核对：

| 工具          | 实测版本/环境                                                             |
| ------------- | ------------------------------------------------------------------------- |
| Schemdraw     | `0.23`，Python `3.14.7`，隔离 venv `/tmp/venv-schemdraw2`                 |
| TeX / dvisvgm | TeX Live 2023，pdfTeX `3.141592653-2.6-1.40.25`；`dvisvgm 3.2.1`（Linux） |
| ngspice       | `ngspice-42`                                                              |

```sh
# Schemdraw
/tmp/venv-schemdraw2/bin/python schemdraw.diagram.py

# CircuiTikZ
latex -interaction=nonstopmode -halt-on-error circuitikz.diagram.tex
dvisvgm --bbox=min --output=circuitikz.diagram.svg circuitikz.diagram.dvi

# ngspice 固定 RLC 直流工作点
ngspice -b run.cir
vp exec node scripts/verify-rlc-op.mjs schematic.cir simulation.json
```

- 证据目录：[RLC 双后端](evidence/rlc-backends/README.md) 与 [RLC ngspice](evidence/rlc-ngspice/README.md)。Schemdraw 源码 1,344 字节（`e4be283e…`）、SVG 5,262 字节（`0cda9561…`）；CircuiTikZ 源码 892 字节（`6636ef3b…`）、SVG 23,019 字节（`a831818a…`）。两份 SVG 均经 Chromium 打开并截图；电压源极性（+ VIN、− GND）与参考地图例可见。
- 独立回读：两后端各自由实际 SVG 的圆点/文本坐标生成 `readback.json`（含 `artifact_sha256`），`verify.json`/`receipt-check.json` 均为 `matches: true`；分组一致为 VIN={V1.1,R1.1}、GND={V1.2,L1.2,C1.2}（参考地）、VOUT={R1.2,L1.1,C1.1}。
- ngspice：`schematic.cir` 137 字节（`319c5c04…`）、`ngspice.out` 3,870 字节（`2987415c…`）、`simulation.json` 594 字节（`9809aa7c…`）；`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`，`verify.json` 为 `matches: true`。
- 回归：证据目录加入后 `vp run check` 为 150 个文件格式合格、103 个文件无 lint 告警；新增[第 84 轮检查点](CHECKPOINT-84.md)后为 151 个文件格式合格、103 个文件无 lint 告警。`vp run test` 884/884；`dist/client.js` 45,618 字节、SHA-256 `10e5731b…`。
- 限制：均为隔离目录/venv 的直接执行，非 Host 受信 runner；只有固定 RLC；不含 `tran`/`ac`、其他器件、标准认证、真实模型/Reader、Windows 或用户 profile。证据摘要只对应本目录固定字节。历史 45,600/45,618 记录保留在前文，不改写。

## WSL 原生依赖与 RLC 核验超时

此前全量回归出现 RLC 回执核验的 `spawnSync ETIMEDOUT`；即使源码在 `/tmp`，`node_modules` 若链接回 `/mnt/d`，AJV/YAML 等模块仍跨挂载加载。用同一 Git tree `be842c8d4cd3f6cfbb672535d82520d79917836c` 导出两个 `/tmp` 副本，在同一个 Node `26.13.1` 上交错执行三次相同的[固定回执核验](RENDER-EXECUTION.md#联合核对执行回执与回读记录)，两边的输出均逐字节一致：

| `node_modules` 的实际位置                  | 三次单独进程实测墙钟（秒） | 中位数（秒） |
| ------------------------------------------ | -------------------------- | -----------: |
| `/mnt/d`（v9fs，经软链接）                 | 5.46 / 4.87 / 5.23         |         5.23 |
| `/tmp`（WSL 原生文件系统，同一依赖树复制） | 0.32 / 0.30 / 0.36         |         0.32 |

这组测量表明跨挂载加载是可复现的额外开销，不等于已定位每次超时的具体原因；三次样本不作为性能门槛。核验器读取的是历史已执行的源码、产物和回执，不执行源码。建议遇到此类超时时把**源码与依赖一起**放到 WSL 原生临时目录；若复制已安装依赖树，先核对清单和锁文件，并验证传递依赖未链接回挂载盘。原工作区无需更改，不提高测试内的子进程时间限额。核对本轮 363 个依赖软链接都能在原生依赖树内解析后，先 `vp check`，再用原测试时限执行 `vp exec node --test --test-concurrency=4 tests scripts`，**1,134/1,134 通过**。

## 后续依赖与权限

1. 在获得用户确认的隔离环境中配置至少一个实际绘图后端及版本；先 Schemdraw 或 TeX 均可，不能绕过宿主许可执行任意源。固定 RLC 已于第 84 轮使用 Schemdraw 0.23 与 TeX Live 2023/dvisvgm 3.2.1 直接执行；其他图仍需按本项配置。
2. 通过 Host 注入满足宿主隔离/许可要求的受控 runner，记录文件根、超时、资源、网络策略与输出大小，再运行金标准图。固定 RLC 已在隔离目录直接执行（第 84 轮），但执行器自身不启动进程、Host 受信 runner 仍未接通，其他图与真实后端执行仍需本节授权。
3. 在 DSH 中选择已注册 vision route，确认图片接收提供商，再取得真实图片→IR→复核→重绘证据。
4. 早期基线轮曾遇到 `recipient-authority-unverified`；第 50 轮只读 Reviewer 已通过任务板完成复核。此通信记录不代表安装或执行获得授权。
