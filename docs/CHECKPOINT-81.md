# 第 81 轮恢复检查点

2026-11-25（北京时间）。这是第 80 轮自动续跑额度耗尽后的恢复检查点，未达到 [PRD 完成定义](../spec/delivery-v1.0/DSH-Schematic-PRD.md#15-开发-agent-交付清单与完成定义)。本轮只恢复环境、补充安装脚本与文档，不新增 `PASS`，验收计数不变。

## 本轮范围

- 第 81 轮起点为 `3bd8338`（docs-only），运行时源码仍为 `4c829ff`，恢复时工作树干净；`spec/dsh-schematic-spec` 与 `spec/delivery-v1.0` 与 `771c5ea` 无差异。
- 环境从 Windows 迁到 Linux/WSL2：原依赖目录含 Windows 原生绑定，在 Linux 下无法运行测试，执行 `vp install --frozen-lockfile` 重装；锁文件未改。
- 新增一键安装脚本 `scripts/install-plugin.mjs` 与 33 项测试；`package.json` 增加 `install:plugin`，`.gitignore` 忽略 `.dsh-install/`。
- 测试由第 80 轮的 851 项增至 884 项（新增 33 项安装脚本测试），全部通过。
- 安装脚本 E2E 主要在 `mktemp -d` 创建的隔离 `DSH_HOME` 中执行，空 profile 安装、覆盖安装与 `--dry-run` 均在该隔离目录内验证。复核期间曾发生一次误装到真实 `web` profile 的事故，已用官方命令回滚；详见下文「复核期间的误安装与回滚」。
- 更新 [README](../README.md)、[PLAN](../PLAN.md)、[环境记录](ENVIRONMENT.md)、[宿主验收](HOST-ACCEPTANCE.md)、[交付交接](DELIVERY-HANDOFF.md) 及版本措辞（[功能矩阵](FEATURE-MATRIX.md)、[实现约定](ARCHITECTURE.md)、[Token 规程](TOKEN-BASELINE.md)）。
- 未执行：真实绘图后端、视觉模型、ngspice、当前实例的验收性安装/重启/卸载、远端 CI（复核期间的误装与回滚见下文，不计为验收）。

## 实测命令与结果

| 命令                                                                       | 结果                                                                                                                                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vp install --frozen-lockfile`                                             | 成功，恢复 Linux 依赖；`pnpm-lock.yaml` 未改                                                                                                                          |
| `vp run test`                                                              | 884/884 通过，0 失败 0 跳过；第 80 轮基线 851 项 + 安装脚本 33 项                                                                                                     |
| `vp run verify:client`                                                     | 通过；`dist/client.js` 45,600 字节，SHA-256 `3b16a9d83362e9e0ed6f50e06fbd82c76777f81edd6f46d75226a4af26b3d085`                                                        |
| `vp run check`                                                             | 最终 129 个文件格式合格，98 个文件无 lint 错误或告警（含本检查点文档；编辑前基线为 128）                                                                              |
| `vp exec node scripts/probe-environment.mjs --manifest spec/delivery-v1.0` | `PASS`，核对 46 个源文件，排除 12 个生成缓存                                                                                                                          |
| `vp exec node scripts/probe-environment.mjs`                               | Linux x64 6.18.58.1-microsoft-standard-WSL2；Node v26.13.1；vp 1.6.0；DSH 0.2.2-rc.5；Python 3.14.7；schemdraw/jsonschema 缺失；latex/pdflatex/dvisvgm/ngspice ENOENT |
| `vp run install:plugin -- --help`                                          | 退出码 0，打印选项与退出码约定；脚本可由 `vp run install:plugin -- --profile <名>` 调用                                                                               |
| 隔离 `DSH_HOME` 安装                                                       | 执行者回执：空 profile `action=installed`、`verified=true`、5/5 校验；覆盖安装 `action=replaced`；换 `--from` 源后 spec 更新、bundles 不重复；`--dry-run` 前后无变更  |
| `dsh --profile e2e --dump-config`                                          | 隔离 profile 输出含 `- id: dsh-electronic-schematic`                                                                                                                  |

本轮复核另行确认：隔离 profile 的 `dependencies` 指向安装时使用的 `file:` 归档，`dsh.profile.bundles` 含 `@deepseek-ai/dsh-base` 与 `dsh-electronic-schematic`，已安装 `dist/client.js` 与本地构建摘要一致；`--dry-run --json` 只输出计划，未写 profile 或归档。

安装脚本功能验证归档为 `.dsh-install/dsh-electronic-schematic-0.1.0-17e2e49a6c66.tgz`，214,513 字节，SHA-256 `17e2e49a6c66a32c607929e0e9b319a98aeb4b978fede0685ea24f4a13745116`。该归档生成于安全修复与后续文档修改之前，摘要会随工作树变化；宿主验收应以脚本现场产出的摘要为准。

## 本轮完成

- 安装脚本：默认执行 `vp run verify:client` → `vp pm pack`（写入 `.dsh-install/`）→ `dsh plugin --profile <名> add <tgz>` → profile 清单、bundles、`--dump-config` 与 Client 摘要校验；内容哈希命名的归档使既有安装可替换。
- 隔离安装与覆盖安装路径可用，`--dry-run` 无副作用；错误使用退出码 2，安装或校验失败退出码 1。
- Linux/WSL2 环境恢复，测试、Client 构建、静态检查与交付清单复验通过。
- 文档记录版本漂移：当前安装 DSH 为 `0.2.2-rc.5`，历史接口依据为 `0.2.2-rc.3`。

## 复核期间的误安装与回滚

2026-11-25 19:08（北京时间），复核者在验证 `vp run install:plugin` 的调用链时执行了不带 `--profile` 的 `vp run install:plugin -- --json`。当时的脚本按缺省值读取 `$DSH_PROFILE=web` 与 `$DSH_HOME=/root/.dsh`，把插件写入了真实 `/root/.dsh/profiles/web`：`package.json` 新增 `dependencies["dsh-electronic-schematic"]` 与 `dsh.profile.bundles` 条目，`node_modules` 出现插件副本；文件 SHA-256 由 `579f21b2…` 变为 `f82bd087…`。运行中的 DSH web 进程未重启，因此未加载该插件，也未执行命令或面板验收。

发现后立即用官方命令回滚：`DSH_HOME=/root/.dsh dsh plugin --profile web remove dsh-electronic-schematic`。回滚后 `package.json` SHA-256 恢复为 `579f21b29bd13647da2e94d76d5f57f74d87d5a4fd1347daa96ca82fcfd811f7`，依赖与 bundles 无该插件，`profiles/web/node_modules/dsh-electronic-schematic` 不存在；未手工编辑 profile 清单，未删除用户数据，未重启实例。

脚本随后改为**必须显式指定 `--profile`**，不再从 `$DSH_PROFILE` 推断目标；缺少 `--profile` 时以 `USAGE`、退出码 2 拒绝，并新增「环境含 `DSH_PROFILE`/`DSH_HOME` 但无 `--profile` 时不调用任何命令」的回归测试。该事故不改验收计数，也不把 web profile 记为已安装或已验收。

## 未完成与不可验证

- 宿主验收未做：当前实例的装载身份、`/schematic` 命令、工作台面板与卸载清理均未实测；`0.2.2-rc.5` 的插件接口未逐项复验。
- 安装脚本的 Windows `ComSpec` 解析只有单元测试，未在 Windows 实机运行。
- 第 72 轮候选归档摘要 `5ed29f48…` 在本机已不可取得，不能作为当前候选包；需要时由 `install-plugin` 重新打包。
- 真实 Schemdraw/TeX 后端、Reader 图片识读、真实十轮 Token、ngspice 求解、严格符号核验与 P2 均未取得新证据。
- 远端 CI 未触发；本轮文档与脚本的提交状态以 Git 历史为准，本角色未执行提交或推送。
- 组合校验只证明 profile 记录与 Client 字节，不证明命令、面板或卸载行为；`--from` 不比对本地 Client 哈希，`--no-verify` 跳过校验，运行中实例需重启或刷新。

## 验收计数

按[验收契约](../spec/delivery-v1.0/acceptance.yaml)与[证据表](ACCEPTANCE.md)，计数与第 80 轮相同：

| 当前记录               | 项目                                                       |
| ---------------------- | ---------------------------------------------------------- |
| 限定 `PASS`（6）       | T04、T05、T06、T13、T15、T17                               |
| `BLOCKED`（8）         | T01、T03、T07、T11、T12、T14、T16、T18                     |
| `NOT_IMPLEMENTED`（4） | T02、T08、T09、T10（已有部分本地预览或夹具，整体尚未完成） |

总体 DoD 未达到；测试数量、安装脚本与文档更新都不改变上述状态。

## 下一步

1. 取得专用测试 profile 的安装、必要重启与卸载授权后，运行 `vp run install:plugin -- --profile <名>`，按[宿主验收规程](HOST-ACCEPTANCE.md)记录脚本产出的归档摘要、加载身份、命令、工作台与清理结果；Windows/Linux 分别留证。
2. 配置获授权的隔离绘图后端，按[真实 RLC 取证](RENDER-EXECUTION.md#真实-rlc-证据采集)先跑单后端，独立回读端子与参考地，再跑第二后端并更新 T01/T18 的证据。
3. 按[真图 Reader 验收](READER-ACCEPTANCE.md)准备许可样本、标注与接收路由，实测 Reader、人工确认和 Default 重绘。
4. 按 [T16 采集规程](TOKEN-BASELINE.md)采集真实请求指标；按[受控仿真规程](SIMULATION-ACCEPTANCE.md)验证显式直流源 `op`。
5. 补齐逐图元标准核验与 [P2 独立验收](P2-ACCEPTANCE.md)；未取得证据前保留总体目标，不结项。

目标未标记完成；自动续跑额度不自行增加。
