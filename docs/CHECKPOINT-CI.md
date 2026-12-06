# GitHub CI 双平台检查点

本文记录 `Plugin checks` 工作流在 GitHub 上的实际运行结果与对应修复。CI 运行是外部证据，**不代表**安装、真实 Reader、后端执行或 T01–T18 状态变化。

## 已观察的运行

| 提交                                                 | 运行                                                                                              | 结果        | 失败平台                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `8b1b6f4` docs(audit): 记录 S00555 独立复看          | [47524795024](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47524795024) | failure     | windows-latest（ubuntu-latest 亦有 1 项）                                                |
| `4407755` docs(audit): 补记矩形门原页复核            | [47594078640](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594078640) | failure     | ubuntu（`.dsh-install` 本地链接）与 windows（安装计划断言、同链接）                      |
| `6b9eb95` test(ci): 修正安装计划与本地归档链接断言   | [47594620458](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594620458) | **success** | 无；ubuntu 与 windows 两个 job 均通过                                                    |
| `3f93671` docs(ci): 记录首次双平台通过               | [47594947280](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594947280) | **success** | 无；双平台复跑稳定                                                                       |
| `e0b21b7` test(ci): 在双平台 CI 运行 Python 证据回归 | [47595625226](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47595625226) | **success** | 无；新增 `vp run check:python`，两个平台各输出 `passed 5 python checks`                  |
| `911165a` test(ci): 接入安装 dry-run 冒烟            | [47597503616](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47597503616) | **success** | 无；两个平台均输出 `install dry-run smoke OK`（计划完整、未创建 DSH home、未执行或校验） |
| `4ba95b1` fix(ci): 打包冒烟直接调用 vp 入口          | [47599371378](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47599371378) | **success** | 无；两个平台均输出 `package scope smoke OK: 87 members, 458383 bytes`                    |
| `5b0c6fd` fix(evidence): 核对运放后端回读与供电显隐  | [47596420832](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47596420832) | **success** | 无；此前的运放暂存补丁正式提交后双平台通过，工作树恢复干净                               |
| `90058ba` docs(delivery): 补复现命令与当前检查点     | [47600657260](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47600657260) | **success** | 无；后续每次推送均为双平台通过                                                           |
| `f0833d8` docs(audit): 补记 IEEE 991 接点原页复核    | [47607744226](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47607744226) | **success** | 无；双平台通过                                                                           |
| `9c530a9` docs(delivery): 更新回归计数               | [47641180027](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47641180027) | **success** | 无；审计时最新 HEAD 的双平台通过                                                         |
| 前一提交                                             | [47523677980](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47523677980) | failure     | windows-latest                                                                           |

日志经 `gh run view <id> --log-failed` 读取，失败归为三类：

1. **行尾**：证据按 LF 字节记录，而 Windows 检出把文本转成 CRLF。受影响：工作台重绘对比、单页客户端归档摘要、运放归档回执、RLC 文本回读、T16 提示序列、桥接图样字节。
2. **本地原件**：文档链接指向 `docs/standards/**`，该目录是本地忽略的标准原件，CI 检出没有这些文件。
3. **路径**：安装脚本测试硬编码 POSIX 路径，Windows 上 `resolve` 会加盘符前缀，桩文件表与代码查询错位。

## 对应修复

- `1e1d05c`：`.gitattributes` 改为 `* text=auto eol=lf`，所有平台以 LF 检出文本；文档链接检查跳过本地标准原件但仍拒绝跟踪它们；安装测试期望值改用 `resolve`。
- `1c8615a`：假 `DSH_HOME` 用 `resolve('/virtual/dsh-home')` 锚定，与 CLI 的 `resolve(cwd, dshHome)` 在 Windows 上一致。
- `40522b7`：交接记录根因、修复与未验证状态。

## 静态复核（非 Windows 运行）

在没有第二平台运行的情况下，用仓库自身的 Git 元数据复核修复是否覆盖根因：

- `git check-attr eol -- tests/fixtures/rlc-series-parallel.txt docs/evidence/reader-photo-run2/preview.svg docs/ACCEPTANCE.md` 均返回 `eol: lf`，说明检出不受 `core.autocrlf` 影响。
- `git check-attr text --` 对三份字节绑定的后端/封装 SVG 返回 `text: unset`；`git cat-file blob HEAD:<file>` 不含 CRLF，说明归档字节与回执一致。
- 新增 `scripts/line-ending-policy.test.mjs` 把这两条固定为回归，防止策略被改回。

这只是对检出策略与已提交字节的静态核对，**不是** Windows 实机或 CI 通过证据。

## 干净归档运行（无 .git）

用 `git archive HEAD` 解出只含已提交文件的树，链接本机已安装依赖后运行 `vp exec node --test tests scripts`：

```sh
OUT=$(mktemp -d)
git archive HEAD | tar -x -C "$OUT"
ln -s "$PWD/node_modules" "$OUT/node_modules"
(cd "$OUT" && vp exec node --test tests scripts)
```

**以 `e95cfdc` 复跑为 1453 项中 1449 通过、4 跳过、0 失败**（此前 `afb1f1c` 为 1452／1448）。跳过的是两支行尾策略与两条文档链接用例——它们需要 `.git` 读取属性／跟踪状态，在没有 `.git` 的归档中显式 skip，而不是报错。该运行说明当前 HEAD 不依赖未提交文件，但仍不是 Windows 或 GitHub CI 运行。

## 结果

`6b9eb95` 的运行 `47594620458` 在 **ubuntu-latest 与 windows-latest 两个 job 上全部通过**（`vp run test`、`vp run check`、`vp run verify:client`、环境探针）。这是修复后的首次双平台通过，对应第 225–230 轮的跨平台改动。第 231 轮又把五个 Python 证据回归加入 CI（`e0b21b7`，运行 `47595625226`），两个平台各输出 `passed 5 python checks`。

第 234 轮把打包范围冒烟接入 CI：`scripts/package-scope-smoke.mjs` 在临时目录实际执行 `vp pm pack`，再用独立 Python 验包器核对成员范围与三处检出一致字节，不安装任何东西；运行 `47599371378` 中 ubuntu 与 windows 均输出 `package scope smoke OK: 87 members, 458383 bytes`。此前两次失败分别暴露：CI 测试步骤早于 `verify:client` 时 `dist` 不存在、Windows 经 ComSpec 解析 `vp` 丢失 shim 路径；现已改为冒烟自行构建并直接调用 `node_modules` 内的 vp 入口。

第 233 轮把安装脚本 `--dry-run` 冒烟接入 CI：`scripts/install-dry-run-smoke.mjs` 在临时目录运行真实 CLI，断言只输出计划、不创建 DSH home、不执行或校验任何步骤。运行 `47597503616` 中 ubuntu 与 windows 均输出 `install dry-run smoke OK`，此前的本地审批阻塞不再影响该验证。

第 257 轮已在隔离 `DSH_HOME` 成功安装当前候选并通过五项检查（[安装证据](evidence/installed-current-2026-12-06/README.md)）。**CI 不覆盖**：浏览器工作台的加载/交互、真实 Reader 运行、Host 受信 runner 的后端执行与发布许可；这些另有独立证据，但 CI 通过不等于它们。

## 未验证

- 浏览器工作台的加载与交互（安装回执只证明 profile 级安装）。
- 真实图片 Reader 的新一轮运行（已有历史证据，但不是 CI 覆盖项）。
- Host 受信 runner 的后端执行与发布许可。

历史说明：`40522b7` 时远端曾停在 `8b1b6f4`、修复后的 CI 尚未运行；该状态已被后续同步与运行取代。当前最新示例为 `47641180027`，双平台通过。
