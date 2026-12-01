# rc.5 候选归档：结构化文本制图与 Reader 回归

从工作区冻结 Git tree `2d5296ad9b6b23d16cab88a3e9e8250aa3a70919`，用独立 Git 索引和临时目录构建（非提交或签名发布，未改原暂存树）。环境为 WSL2/Linux、Node `26.13.1`、Vite+ `1.8.0`、DSH `0.2.2-rc.5`。构建借用同一清单及锁文件的工作区依赖，不是干净依赖安装。

- [归档摘要](archive.json)：164,668 字节，79 个普通文件；SHA-256 `79b1fd4ea9e3b45f3e110c76152e886e7abc5cb8b8310f2a0ec0cb338ca781cc`。归档副本保留在忽略的[本地构建输出](../../../.dsh-install/dsh-electronic-schematic-0.1.0-79b1fd4ea9e3.tgz)，不跟踪也未发布。若该文件不在，应重打包并重新确认摘要。
- 归档只含运行时、文档说明、内置样例与原型运行资产；不含历史验收数据、测试、脚本或交付规范。Client、Host、图标和原始运行资产逐字节匹配构建快照；`package.json` 重序列化并按打包器语义移除 `prepare`，没有其他清单变化。
- 用官方安装入口安装到新建 `DSH_HOME` 的 web-template profile。安装工具的组合、依赖与 bundle 共四项验证通过；`--from` 跳过工具内 Client 字节检查，已独立对照构建、归档和安装的 `dist/client.js`（65,658 字节，SHA-256 `5de022dcdff1be4c1c70c996c786fee159ecf2075aea52c1146d4ec8381b52c9`）。安装后另外抽检了 Host、核心文本解析器、本地对照图和工作台文件。
- [已安装 Client 回放](client-replay.txt)通过 16/16。实际 Client 模块工厂在测试中注册工作台，用内存 Remote 向已安装 Host 操作层转交请求；结构化文本预览出现 SVG、IR 和源码下载入口，非空稿需二次确认，拒绝或过期回执不改稿。原有交点复核和本地 PNG 隔离也分别复验。未实际加载浏览器页面或保存下载。
- [原生命令/工具对照](text-probe.json)挂载已安装 Host 入口和该版 DSH 的内存运行时。同一 RLC 文本通过 `/schematic` 与原生工具返回完全相同的 IR、SVG、TeX 源文本与报告（不比较作业身份）。普通轮及直接任务后的普通轮无重工具或提示；命令没有触发模型，工具由本地假适配器发起。
- [原生 Reader 回归](reader-probe.json)独立复验 11 对命令、真实本地附件服务、原生 Spawn、合成确认与重绘，以及延迟、歧义 JSON 和导出拒绝。假适配器不是识图模型；此证据不等同真实照片加人工判断。
- 官方卸载后包路径不存在且 `--dump-config` 与安装前逐字节相同（SHA-256 `eb87c329f8dfbeff22153996bcedcb3a6afac5b7a7b1161f8168aa866c11504a`）。未修改用户 profile，未启动替代 Web 服务。

## 复跑范围

使用获准的隔离测试 profile 和经过摘要核对的归档，按[宿主验收规程](../../HOST-ACCEPTANCE.md#rc5-临时-profile-归档复验)完成安装并核对实际包目录。从对应的源码快照执行（`PROFILE` 是该隔离、已安装 profile 的绝对路径）：

```sh
SCHEMATIC_TEST_INSTALLED_PROFILE="$PROFILE" vp exec node --test tests/client/workbench-crossing.test.js
vp exec node scripts/probe-dsh-agent-loop.mjs --text-authoring --installed-from "$PROFILE"
vp exec node scripts/probe-dsh-agent-loop.mjs --native-reader --installed-from "$PROFILE"
```

实际 Web 仍要求浏览器认证。自然语言模型、照片独立人工复核和新 Token 对照仍待验收；本轮没有执行机械源码或 ngspice，也不改变逐图元标准核验与 P2 状态。
