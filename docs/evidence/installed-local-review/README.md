# 安装归档：本地对照图与工作台命令回放

DSH `0.2.2-rc.5` / Linux WSL2 / Node `26.13.1`。依据 `ac43c7e` 和当时已通过测试的暂存改动构建，固化 Git tree `12bd98eb24de5a07cd379d1576bcb817c6d9504e`（**不是签名提交**）。在临时构建目录复用同清单、同锁文件的本机依赖，全新离线依赖安装未在本轮重测。

| 项     | 实测                                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 归档   | `dsh-electronic-schematic-0.1.0.tgz`，159,026 字节，78 个成员，SHA-256 `328117eb2809cf989eb60a65d0b54c7cc95fae1c200c40ff08a4560e0878f3ce`     |
| Client | 60,148 字节，SHA-256 `55edcea8bfcf984807fe4e5c2bbe057870715be976278700e4367e1188be7657`；构建、归档及安装产物一致                             |
| 安装   | 新临时 `DSH_HOME` 中以 `--from` 走官方 `dsh plugin add`；Host 入口、解析器、Client 及对照图模块与归档一致                                     |
| 卸载   | 用官方命令卸载，包路径不再存在；安装前与卸载后组合逐字节相同，SHA-256 均为 `eb87c329f8dfbeff22153996bcedcb3a6afac5b7a7b1161f8168aa866c11504a` |

[安装后 Client 回放](client-replay.txt)从显式临时 profile 解析实际客户端脚本及实际 Host 共享操作层。Client 通过模块工厂注册 main slot，再经替身 React、浏览器 `FileReader` 和内存 Remote 信封运行。14/14 用例通过：本地 PNG 不进入确认命令的附件、不被 Reader 复用、不预填决议；无效/迟到图像不回填；同一回放还验证了待定点、重绘、符号选择、修订与导出拒绝。没有运行真实 DSH 浏览器 Client、浏览器图像解码或 Web Remote 服务。

[安装后原生 Reader 探针](reader-probe.txt)另用真实 DSH 命令、内存 Session、原生 Spawn 和本地假适配器，复验 11 对命令、重复 JSON 键的拒绝、合成 IR 复核与重绘。两条证据独立，不合并成真实照片到工作台的闭环。

```sh
# PROFILE 是已核对摘要的隔离、已安装归档的 profile 绝对路径。
SCHEMATIC_TEST_INSTALLED_PROFILE="$PROFILE" vp exec node --test tests/client/workbench-crossing.test.js
vp exec node scripts/probe-dsh-agent-loop.mjs --native-reader --installed-from "$PROFILE"
```

归档临时副本曾写入 `/tmp/schematic-release-r32.0Ye5SN/archives/dsh-electronic-schematic-0.1.0.tgz`，第 33 轮复查时已不在本机临时目录；后续安装应重新构建并核对新摘要。未修改用户 profile、未启动服务器、未向真实模型发图，未产生真实 Token 对照或独立人工判读证据。签名服务失败时未用无签名提交绕过。
