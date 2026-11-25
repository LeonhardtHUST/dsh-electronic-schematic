# 第 83 轮候选归档检查点

2026-11-25（北京时间）。这是第 83 轮检查点，未达到 [PRD 完成定义](../spec/delivery-v1.0/DSH-Schematic-PRD.md#15-开发-agent-交付清单与完成定义)。本轮从干净 HEAD 构建候选归档，并在隔离 web-template profile 用 `--from` 完成安装、加载与卸载；不新增 `PASS`，T 计数不变。

## 本轮范围

- 起点：`57935d466b5c1edf33b150e4aa0fec8c61342659`（docs: 记录第82轮状态与激活实测），构建前工作树干净。本轮只改文档，不修改运行时代码，不提交 Git。
- 环境：Linux/WSL2，DSH `0.2.2-rc.5`。隔离 `DSH_HOME=/tmp/dsh-archive-e2e.binHPm`，profile `archive-e2e` 由 shipped web 模板创建；未接触用户 web profile 或运行中的用户实例。
- 未执行：用户 web profile/Windows、真实模型/Token/角色、真实 CircuiTikZ/Schemdraw/ngspice、Reader 真图、严格符号核验与 P2。

## 构建与归档

```sh
vp run verify:client
vp pm pack --pack-destination <mktemp>
# 将产物复制为 .dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz
```

- `vp run verify:client` 通过；`dist/client.js` 45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`。
- 候选归档 `.dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz`：229,294 字节，SHA-256 `18b0debc3aea514119c38544704ba16229daab34be2af088ee2be26588f163a2`，108 个普通条目（`tar -tzf | wc -l`）。
- 包内 `package.json` 保留 `dsh.bundle` 与 `dsh.client` 元数据；未发现 `node_modules` 或 Git 条目。归档摘要只对应本次产物，重新构建或重新打包会变化。
- 内容核对：归档 108 个条目中，105 个可与 Git 对照的普通文件与 `git show 57935d4:<path>` 逐字节一致；`dist/client.js` 为 45,618 字节、SHA-256 `10e5731b…`，与本地构建一致；`package.json` 在移除 pnpm pack 去掉的 `scripts.prepare` 后与 HEAD 深度相等（仅键顺序不同）；`LICENSE` 仅 673 处 CRLF 与 Git 的 LF 不同，归一化换行后摘要一致。未发现 `node_modules` 或 Git 条目。

## 隔离安装

```sh
H=/tmp/dsh-archive-e2e.binHPm
DSH_HOME=$H dsh --profile archive-e2e --from-default-profile web --dump-config
vp exec node scripts/install-plugin.mjs --profile archive-e2e --dsh-home "$H" \
  --from .dsh-install/dsh-electronic-schematic-0.1.0-18b0debc3aea.tgz --json
```

- 结果 `action=installed`；5 项检查中 `profile_manifest`、`dependency`、`bundle`、`dump_config` 均 pass，`client_artifact=skip`（`--from` 按设计不比较本地 Client 哈希），即 4 pass + 1 skip。
- 已安装 `node_modules/dsh-electronic-schematic/dist/client.js` 的 SHA-256 独立复算为 `10e5731b…`，与本地构建一致。
- 组合校验只证明 profile 记录与已安装字节，不证明命令、面板或模型行为；`--from` 也不证明归档来源，需以本节记录的摘要和干净 HEAD 为证据。

## 加载与卸载

```sh
DSH_HOME=$H dsh --profile archive-e2e --no-open --host 127.0.0.1 --port 3099
DSH_HOME=$H dsh plugin --profile archive-e2e remove dsh-electronic-schematic
```

- 启动 DSH `0.2.2-rc.5` 后，页面 DOM 含 "Schematic workbench"，`__DSH_BOOT__.entries` 含 `dsh-electronic-schematic`。本轮只确认页面与 boot 入口出现，未在页面执行命令或模型步骤。
- 卸载后 profile `dependencies` 为空、`dsh.profile.bundles` 仅剩 `@deepseek-ai/dsh-base` 与 `@deepseek-ai/dsh-web-app`；隔离实例已停止。复查当前 profile 清单与 `--dump-config` 均无插件条目。

## 回归

- `vp run verify:client`：通过，Client 45,618 字节，SHA-256 `10e5731b…`。
- `vp run check`：131 个文件格式合格，98 个文件无 lint 错误或告警（新增本检查点文档后）。

## 限制与未验证

- 只覆盖隔离 Linux web-template profile、DSH `0.2.2-rc.5` 的归档安装/加载/卸载；不证明用户 `/root/.dsh/profiles/web`、Windows、真实模型目录/Token/角色/Spawn、真实后端、Reader 真图或严格符号。
- `--from` 安装跳过本地 Client 摘要比较；已安装 Client 摘要由独立复算确认，但归档来源依赖本检查点记录的 SHA-256 与干净 HEAD。
- 归档摘要会随重新构建或打包变化；宿主验收以脚本现场输出为准。
- T01–T18 计数不变：6 项限定 `PASS`、8 项 `BLOCKED`、4 项 `NOT_IMPLEMENTED`；总体 DoD 未达到，保留总体目标不结项。

## 验收计数

| 当前记录               | 项目                                                       |
| ---------------------- | ---------------------------------------------------------- |
| 限定 `PASS`（6）       | T04、T05、T06、T13、T15、T17                               |
| `BLOCKED`（8）         | T01、T03、T07、T11、T12、T14、T16、T18                     |
| `NOT_IMPLEMENTED`（4） | T02、T08、T09、T10（已有部分本地预览或夹具，整体尚未完成） |

## 下一步

1. 用户专用 profile 与 Windows 复验：在获授权的真实 profile 和 Windows 上重复安装/加载/`/schematic` status/面板/卸载并留证；本轮的隔离归档安装只完成 Linux 侧前置。
2. 配置获授权的隔离绘图后端，按[真实 RLC 取证](RENDER-EXECUTION.md#真实-rlc-证据采集)先跑单后端并独立回读，再跑第二后端。
3. 按[真图 Reader 验收](READER-ACCEPTANCE.md)准备许可样本、标注与接收路由，实测 Reader、人工确认与 Default 重绘。
4. 按 [T16 采集规程](TOKEN-BASELINE.md)采集真实请求指标；按[受控仿真规程](SIMULATION-ACCEPTANCE.md)验证显式直流源 `op`。
5. 补齐逐图元标准核验与 [P2 独立验收](P2-ACCEPTANCE.md)；未取得证据前保留总体目标，不结项。
