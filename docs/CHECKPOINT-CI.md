# GitHub CI 双平台检查点

本文记录 `Plugin checks` 工作流在 GitHub 上的实际运行结果与对应修复。CI 运行是外部证据，**不代表**安装、真实 Reader、后端执行或 T01–T18 状态变化。

## 已观察的运行

工作流为 `.github/workflows/ci.yml`（`Plugin checks`），在 `ubuntu-latest` 与 `windows-latest` 两个 job 执行。下表是本页维护的已观察运行台账（18 条；只列本轮审计与修复引用并已复核的运行，不是仓库全部运行历史）；`workflow blob` 是运行对应提交的 `ci.yml` blob 前 12 位（`git rev-parse <commit>:.github/workflows/ci.yml`）。18 条运行均在 2026-12-08 用 `gh run view <id> --json headSha,conclusion,jobs` 逐条复核；此前页面只记录到 `47641180027`，审计包自述的 `47817459237` 现已独立复核。

| 运行 id                                                                                           | 提交       | workflow blob  | 结论                                   | 来源                     |
| ------------------------------------------------------------------------------------------------- | ---------- | -------------- | -------------------------------------- | ------------------------ |
| [47523677980](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47523677980) | `5782b375` | `8de2a1d4b708` | failure（ubuntu 与 windows）           | 2026-12-08 `gh run view` |
| [47524795024](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47524795024) | `8b1b6f4`  | `8de2a1d4b708` | failure（windows-latest；ubuntu 1 项） | 2026-12-08 `gh run view` |
| [47594078640](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594078640) | `4407755`  | `8de2a1d4b708` | failure（ubuntu 与 windows）           | 2026-12-08 `gh run view` |
| [47594620458](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594620458) | `6b9eb95`  | `8de2a1d4b708` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47594947280](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47594947280) | `3f93671`  | `8de2a1d4b708` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47595625226](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47595625226) | `e0b21b7`  | `aa1f869c3528` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47597503616](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47597503616) | `911165a`  | `0c44646a5cf8` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47599371378](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47599371378) | `4ba95b1`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47596420832](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47596420832) | `5b0c6fd`  | `aa1f869c3528` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47600657260](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47600657260) | `90058ba`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47607744226](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47607744226) | `f0833d8`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47641180027](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47641180027) | `9c530a9`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47743110590](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47743110590) | `af3670c`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47781609749](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47781609749) | `5a55f83`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47816742613](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47816742613) | `773083e`  | `eff50e173225` | failure（双平台；许可记录断言未同步）  | 2026-12-08 `gh run view` |
| [47816904184](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47816904184) | `57a885d`  | `eff50e173225` | failure（双平台；同上）                | 2026-12-08 `gh run view` |
| [47817459237](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47817459237) | `656ea6f`  | `eff50e173225` | success（双平台）                      | 2026-12-08 `gh run view` |
| [47974449953](https://github.com/LeonhardtHUST/dsh-electronic-schematic/actions/runs/47974449953) | `d79dae7`  | `3fd4cb335488` | success（双平台）                      | 2026-12-08 `gh run view` |

台账口径：运行 id 与提交的对应关系来自 GitHub API；`workflow blob` 只表示该提交的工作流文件版本，不表示运行使用了当前未知的 YAML。结论为两个 job 的聚合；`failure` 的具体平台与日志见下节。

Windows 跳过范围：`tests/runner/**`（独立 runner 依赖 Unix socket）以及 `tests/host/execution-grants.test.js`、`tests/host/runner-client.test.js`（socket I/O）在 Windows 显式 skip；纯 grant 字段集、HMAC、TTL、过期与重放逻辑已拆到 `tests/host/grant-signature.test.js`，在 ubuntu 与 windows 都运行。

2026-12-08 还把 `actions/checkout` 与 `voidzero-dev/setup-vp` 固定到 commit SHA（`11d5960a…`、`0072dab6…`，由 `git ls-remote` 解析），并增加 `concurrency` 取消同 ref 的旧运行；`scripts/ci-workflow-policy.test.mjs` 固定这两条。该改动后的首次真实运行需另行登记，不把旧运行算作新工作流的通过。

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

## 未验证运行

无。若出现无法用 `gh run view` 复核的 GitHub 运行号，必须列在这里并说明原因，不能只写“已通过”。

## 未验证

- 浏览器工作台的加载与交互（安装回执只证明 profile 级安装）。
- 真实图片 Reader 的新一轮运行（已有历史证据，但不是 CI 覆盖项）。
- Host 受信 runner 的后端执行与发布许可。
- 2026-12-08 推送后的修复提交 CI：运行 `47974449953` 为 `d79dae7`，ubuntu-latest 与 windows-latest 均 success；后续文档提交如产生新运行，另行登记。

历史说明：`40522b7` 时远端曾停在 `8b1b6f4`、修复后的 CI 尚未运行；该状态已被后续同步与运行取代。审计时台账停在 `47641180027`（`9c530a9`）；本轮复核确认 `47817459237` 是 `656ea6f` 的真实双平台运行，`47816742613`/`47816904184` 因许可记录与断言不同步失败后由 `656ea6f` 修复。

**结论边界**：本页的已通过运行包括 `656ea6f`（`47817459237`）与审计修复提交 `d79dae7`（`47974449953`），两者均为双平台 success。2026-12-08 的审计修复已推送；其后如再产生文档提交的 CI 运行，另行登记。修复前的通过不能外推到未运行的新提交。
