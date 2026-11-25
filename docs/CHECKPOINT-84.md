# 第 84 轮双后端与 ngspice 检查点

2026-11-25（北京时间）。这是第 84 轮检查点，未达到 [PRD 完成定义](../spec/delivery-v1.0/DSH-Schematic-PRD.md#15-开发-agent-交付清单与完成定义)。本轮在隔离环境完成固定 RLC 的 Schemdraw/CircuiTikZ 真实执行、实际 SVG 独立回读与真实 ngspice 直流工作点，并据此把 T01/T18 升为限定 `PASS`；总体 DoD 未达到。

## 本轮范围

- 证据提交 `65185fe`（`test: 固定RLC双后端与ngspice真实执行证据`）；两处渲染修复为 `b092906`（Schemdraw 电源极性与参考地图例）与 `ba96c68`（CircuiTikZ 电压源极性标注）。证据目录：[RLC 双后端](evidence/rlc-backends/README.md)、[RLC ngspice](evidence/rlc-ngspice/README.md)。本轮只改文档，不改证据字节。
- 环境：Linux/WSL2。Schemdraw `0.23`（Python `3.14.7`，隔离 venv `/tmp/venv-schemdraw2`）；TeX Live 2023（pdfTeX `3.141592653-2.6-1.40.25`）与 `dvisvgm 3.2.1`；`ngspice-42`。
- 执行方式：均在隔离目录/venv 中直接执行；不是 Host `render_execute` 的受信 runner 或逐次授权路径。真实宿主中的 `render_execute` 仍默认拒绝。
- 未执行：运放/逻辑门/其他器件、真实模型/Reader、用户 web profile、Windows、`tran`/`ac`、波形金标准和标准图元认证。

## 工具与命令

| 工具          | 版本/环境                                                         |
| ------------- | ----------------------------------------------------------------- |
| Schemdraw     | `0.23`，Python `3.14.7`，隔离 venv                                |
| TeX / dvisvgm | TeX Live 2023 / pdfTeX `3.141592653-2.6-1.40.25`；`dvisvgm 3.2.1` |
| ngspice       | `ngspice-42`                                                      |

```sh
# Schemdraw（隔离 venv）
/tmp/venv-schemdraw2/bin/python schemdraw.diagram.py

# CircuiTikZ
latex -interaction=nonstopmode -halt-on-error circuitikz.diagram.tex
dvisvgm --bbox=min --output=circuitikz.diagram.svg circuitikz.diagram.dvi

# ngspice 直流工作点：schematic.cir 为准备网表，run-with-op.cir 仅加 .op
ngspice -b run.cir
```

## Schemdraw 证据

- 源码 `schemdraw.diagram.py`：1,344 字节，SHA-256 `e4be283e9410fd8429f8008f74a4b3e6a8a5643c241705154c3dbf677d1b6b08`。
- 实际 SVG `schemdraw.diagram.svg`：5,262 字节，SHA-256 `0cda9561b0b153a347e73d0e2d785bd04f3d8eaff2f3584113d96db9e763565c`。
- Chromium 打开实际 SVG 的截图 `schemdraw.diagram.png`：26,892 字节，SHA-256 `595c0755d4a853a9fd936d40b5d8eb959d829e74d6830d6801a61f43ed82d0e4`；V1 的 `+` 在 VIN 端、`−` 在 GND 端，器件值与参考地图例完整可见。
- 回读 `schemdraw.readback.json` 由实际 SVG 的 `2.7` 半径端子圆点与相邻网标坐标提取，记录 `artifact_sha256` 与每个端子的圆点/文本坐标；`schemdraw.verify.json` 与 `schemdraw.receipt-check.json` 均为 `matches: true`。
- 修复 `b092906`：Schemdraw `SourceV` 的 `+` 原本落在远端，源码对该行加 `.reverse()` 使正端对应 IR 端子 1；绘图 `margin=1` 避免参考地图例被裁剪。

## CircuiTikZ 证据

- 源码 `circuitikz.diagram.tex`：892 字节，SHA-256 `6636ef3b82464a6ed70c3542b5f54c0549876932307749a11d36aea23e58337f`。
- 实际 SVG `circuitikz.diagram.svg`：23,019 字节，SHA-256 `a831818a2acc6d3416cb07500fafb0f9117c0835d7884acef056f4d298a21a1c`。
- Chromium 打开实际 SVG 的截图 `circuitikz.diagram.png`：17,531 字节，SHA-256 `0f6e8e67674f74852b2b6860dfe19fc48d40ceea441d7021268d631d7ffc9d4c`；电压源上方有显式 `+`（VIN 侧）与 `-`（GND 侧），器件值、值标签与参考地图例完整可见。
- 回读 `circuitikz.readback.json` 由实际 SVG 文本元素的变换坐标按行/左右位置提取，记录 `artifact_sha256` 与坐标；`circuitikz.verify.json` 与 `circuitikz.receipt-check.json` 均为 `matches: true`。
- 修复 `ba96c68`：为 IEC 圆形电压源增加 `+`/`-` 极性注解，使逐端极性可从实际图面审计。

## 补充：T02 运放双后端（部分）

同一隔离环境把 `opamp-inverting.ir.json` 与 `opamp-noninverting.ir.json` 接入 Schemdraw 与 CircuiTikZ，显隐供电各生成一次源码并实际执行；SVG 在 Chromium 打开。反相夹具 `IN−=FB`、`IN+=GND`，同相夹具 `IN+=VIN`、`IN−=FB`；OUT=VOUT，反馈电阻与电源/VEE/VCC 标签可见；show/hide 两态的拓扑指纹分别保持 `9505b7eb…` 与 `b9020a7c…`。Schemdraw 的 hide 图含 “Supply pins hidden” 注解，CircuiTikZ 的 hide 源码省略 `up`/`down` 引线。

运放证据已补齐：从实际 SVG 独立回读 9 个逻辑端子/6 个网络，两个夹具×两个后端共四个 show 产物均 `matches: true`；show/hide 拓扑指纹相同，hide 报告保留 `V_PLUS=VCC`/`V_MINUS=VEE`，hide SVG 不显示供电但保留注解。见 [运放双后端](evidence/opamp-backends/README.md)。据此 T02 升为限定 `PASS`。

## 双后端一致回读

两份实际 SVG 的独立回读得到同一组三个端子分组：

| 分组 | 端子             | 参考地 |
| ---- | ---------------- | ------ |
| VIN  | V1.1、R1.1       | 否     |
| GND  | V1.2、L1.2、C1.2 | 是     |
| VOUT | R1.2、L1.1、C1.1 | 否     |

回读产物包含实际 SVG 的 `artifact_sha256` 与坐标，不是从输入 IR 或源码网标复制。

## ngspice 直流工作点

- 固定 RLC 夹具经 `prepareSimulation(ir, { analysis: 'op' })` 生成 `schematic.cir`：137 字节，SHA-256 `319c5c046eadc83d7fca4d8de4a769f893b0ed312ac08c67e55bfbb6bc682243`；`run-with-op.cir` 仅在 `.end` 前加入 `.op`，不改原网表字节。
- runner 通过 `spawnSync('ngspice', ['-b', 'run.cir'])` 执行真实 `ngspice-42`，原始输出 `ngspice.out`：3,870 字节，SHA-256 `2987415c282d61b1fd850062ee24e2c06cf6d19cbab1c565dd43db31881ba845`。
- 回执 `simulation.json`：594 字节，SHA-256 `9809aa7cbe8632e2926dfcda2ef73a8f22552ab59771544d6fba0fb8d3b6a57c`；`status=completed`、`source_execution=executed`、`version=ngspice-42`，`netlist_sha256` 与 `schematic.cir` 一致。
- 数值：`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`，与固定解析值一致；`vp exec node scripts/verify-rlc-op.mjs schematic.cir simulation.json` 的 `verify.json` 为 `matches: true`。
- 这是本机隔离目录中的直接执行，不是 Host 注入的受信 runner 或宿主逐次授权回执；`simulate_execute` 在真实宿主中仍默认拒绝。

## T 状态变更

| 项目              | 状态            | 限定范围                                                                                                                                                                              |
| ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01 RLC 串并联    | 限定 `PASS`     | 固定 RLC 夹具；两种后端在隔离环境直接执行；实际 SVG 打开并核对极性/值/图例；从实际 SVG 独立回读端子分组。不含 Host runner、其他器件或标准认证                                         |
| T02 反相/同相运放 | 限定 `PASS`     | 两个固定运放夹具；两后端隔离直接执行；实际 SVG 打开并核对极性/反馈/供电显隐；独立回读 9 端子/6 网络；show/hide 拓扑指纹相同且 hide 保留供电映射。不含 Host runner、其他器件或标准认证 |
| T18 双后端同 IR   | 限定 `PASS`     | 同一固定 RLC IR；两份实际 SVG 均可读且独立回读为同一 3 组端子与 GND 参考地；非 Host 受信 runner                                                                                       |
| T15 不完整 SPICE  | 保持限定 `PASS` | 新增真实 ngspice-42 `op` 与回执/离线核对；不含 `tran`/`ac`、波形金标准、Host runner 或其他模型                                                                                        |

计数：**12 项限定 `PASS`**（T01、T02、T04、T05、T06、T08、T09、T10、T13、T15、T17、T18）、**6 项 `BLOCKED`**（T03、T07、T11、T12、T14、T16）、**0 项 `NOT_IMPLEMENTED`**。总体 DoD 未达到，本检查点只作为局部证据，不关闭总体目标。

## 补充：用户专用 profile 冒烟（Linux）

在真实 DSH home 新建专用 profile `schematic-acceptance`（由 shipped web 模板创建，路径 `/root/.dsh/profiles/schematic-acceptance`），用 `scripts/install-plugin.mjs --profile schematic-acceptance --dsh-home /root/.dsh` 安装：`action=installed`、5/5 校验；归档 417,916 字节、SHA-256 `f39e76262322b6d3e9612e91771653947afbc13fccd2c226e19c3d920fe23538`。启动 `dsh --profile schematic-acceptance --no-open --host 127.0.0.1 --port 3100` 后，页面 DOM 含 “Schematic workbench”，`__DSH_BOOT__.entries` 含插件；随后用官方 `dsh plugin remove` 卸载，profile 依赖为空、bundles 仅 base/web-app，实例已停止。

该 profile 是真实用户 home 下的专用测试 profile，不是当前用户的 `web` profile；未登录模型，未做命令/面板交互或 Reader。Windows 仍未验证。这补强宿主安装/加载/卸载路径，但不改变 T 计数。

## 补充：特殊器件内置 SVG 预览（部分）

SN74HC00N、LM393P、ADS8681W 三个夹具的内置 SVG 已在 Chromium 打开并截图：74HC00 显示 4 个 NAND 单元/14 端子/U1 共享供电，show/hide 指纹同为 `f8259f7c…`；LM393P 显示 `VCC_IC` 与 `V_PULLUP` 分离及 R1/R2，指纹同为 `ce2120d4…`；ADS8681W 显示 analog/digital/power 域与 16 端子，hide 在 engineering 上下文返回 `RENDER_UNSUPPORTED`。部分证据在 [内置预览](evidence/builtin-package-preview/README.md)。

这些是内置 SVG 与策略指纹，并从实际 SVG 独立回读 14/12/16 个端子并分别与固定 IR 匹配；机械后端仍不支持这些特殊器件。按内置 SVG 限定，T08/T09/T10 升为 `PASS`，机械后端不在该限定范围内。

## 回归

- `vp run test`：884/884 通过。
- `vp check`：证据目录加入后 150 个文件格式合格、103 个文件无 lint 错误或告警；新增本检查点后 151 个文件格式合格、103 个文件无 lint 错误或告警。
- `dist/client.js`：45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`；本轮未改 Client。

## 限制与未验证

- 真实执行是隔离目录/venv 的直接调用，不是 Host `render_execute` 受信 runner 路径；宿主授权、隔离执行、逐次回执与取消语义仍未接通。
- 仅固定 RLC 夹具；运放、逻辑门、LM393P、ADS8681W、SN74HC00N 等仍缺真实后端执行与独立回读；未取得真实图片、Reader 或严格符号认证。
- 回读基于实际 SVG 的圆点/文本坐标与可见参考地图例；它是独立于 IR 的产物读取，但不是标准图元认证，也不覆盖图面几何的通用解析。
- ngspice 只执行显式直流源的 `op`；`tran`/`ac`、其他器件模型和波形金标准未验证；回执来自本地 runner，不是 Host 授权回执。
- 证据字节只对应本检查点记录的文件；重新生成或重新打包会变化。本轮未提交 Git。

## 下一步

1. 接入 Host 受信 runner 与逐次授权，验证 `render_execute`/`simulate_execute` 的真实宿主路径；仍以固定 RLC 为第一对象。
2. 将双后端执行与独立回读扩展到运放、逻辑门、LM393P、ADS8681W、SN74HC00N 等夹具，并补齐视觉与图面证据。
3. 按[真图 Reader 验收](READER-ACCEPTANCE.md)取得真实图片→IR→人工确认→Default 重绘闭环。
4. 按 [T16 采集规程](TOKEN-BASELINE.md)采集真实请求指标；补齐逐图元标准核验与 [P2 独立验收](P2-ACCEPTANCE.md)。
5. 未取得证据前保留 T 状态与总体目标，不结项。
