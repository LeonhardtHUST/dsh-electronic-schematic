# 固定混合门：源码冻结与回读准备

[固定 IR](../../../tests/fixtures/mixed-gates.ir.json)仅描述抽象的二输入 AND、OR 和一个电阻；它不是实际照片或器件接线建议。[源码清单](manifest.json)冻结两份 Default 特征形源码（CircuiTikZ、Schemdraw）和一份 CircuiTikZ 自定义矩形源码的字节数和 SHA-256。三者拓扑指纹相同。Schemdraw 矩形不支持，不在计划中。矩形只作库实现候选，不是严格 IEC 或 GB/T 图元。

## 不执行的复现

在 WSL/Linux 用 [离线命令](../../../scripts/mixed-gates-evidence.mjs)验证输入和输出摘要；以下仅将固定生成的源码写进专用空目录。输入换行按 LF 固定。如果日后渲染修改导致摘要不匹配，应重新核对并冻结，不沿用旧执行授权。

```sh
OUT=$(mktemp -d)
vp exec node scripts/mixed-gates-evidence.mjs manifest
vp exec node scripts/mixed-gates-evidence.mjs source circuitikz-default > "$OUT/default.tex"
vp exec node scripts/mixed-gates-evidence.mjs source schemdraw-default > "$OUT/default.py"
vp exec node scripts/mixed-gates-evidence.mjs source circuitikz-rectangular > "$OUT/rectangular.tex"
```

## 取得授权后才采集机械产物

先核对实际字节与清单。独立确认后端版本、只读输入、可写产物目录、禁网、超时、资源限制，以及执行的具体候选摘要。授权不扩展到用户源码、IR 变体或 ngspice。产物必须来自获准执行而非内置预览。另保存执行方法、版本、状态和产物 SHA-256；有宿主执行回执时可用[通用回执核对](../../RENDER-EXECUTION.md#离线核对执行回执)分别核对。

从每份**实际机械 SVG**独立读出端子标签、锚点和导线／同名网；不要把下列预期写成观测。记录 AND、OR 的外形和功能标记是否可见；矩形候选另核对门内标记。预期分组：`INPUT_A={U1.A}`、`INPUT_B={U1.B}`、`INPUT_C={U2.B}`、`GATE_OUT={U1.Y,U2.A}`、`OUT={U2.Y,R1.1}`、`REF={R1.2}` 且只有末组标为参考地。分组匹配不证明尺寸、标准权利、SPICE 节点 0 或实际门逻辑。

把观察写成 `schematic-readback/1.0` JSON：顶层仅 `schema_version`、`backend`、`source_sha256`、`artifact_sha256`、`groups`；每组包含 `terminals`（`[[位号,端子],…]`）和布尔 `referenceGround`。将候选 ID、原始源码、原始 SVG 和观察文件分别传入：

```sh
vp exec node scripts/mixed-gates-evidence.mjs check circuitikz-default "$SOURCE" "$SVG" "$OBSERVATIONS"
```

退出 `0` 表示提交的分组、参考地和摘要一致，`2` 表示分组或参考地不一致，`1` 表示输入或摘要错误。当前内置 SVG 的精确副本会被拒绝；这不是通用预览检测，命令不解析 SVG，不能认证外部产物来源或观察者。## 本轮获授权执行结果

用户授权后实际执行了三份冻结源码，几何回读与固定 IR 的分组全部一致：

| 候选                     | 工具                                 | 源码        | 实际 SVG                                                      | 门形读数                         | 分组核对                                                   |
| ------------------------ | ------------------------------------ | ----------- | ------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------- |
| `circuitikz-default`     | TeX Live 2023 pdfTeX / dvisvgm 3.2.1 | `93cd8026…` | [diagram.svg](circuitikz-default/diagram.svg) `354bbd77…`     | 两个弯曲体（特征形），体内无标记 | [check](circuitikz-default/check.json) `matches: true`     |
| `circuitikz-rectangular` | 同上                                 | `3283be7b…` | [diagram.svg](circuitikz-rectangular/diagram.svg) `1a0843bf…` | 两个矩形体，体内 `&` / `≥1`      | [check](circuitikz-rectangular/check.json) `matches: true` |
| `schemdraw-default`      | Schemdraw 0.23 / Python 3.12.3       | `639b4ac2…` | [diagram.svg](schemdraw-default/diagram.svg) `4c76e692…`      | 两个填充弯曲体，体内无标记       | [check](schemdraw-default/check.json) `matches: true`      |

- 执行：每个候选在独立临时目录，源码由 `mixed-gates-evidence.mjs source` 生成并先校验摘要；CircuiTikZ 用 `latex -interaction=nonstopmode -halt-on-error` 生成 DVI，再 `dvisvgm --bbox=min` 转 SVG；Schemdraw 用临时 venv 内 `schemdraw==0.23` 运行 `diagram.py`。无网络（仅安装该依赖时使用），无用户 profile 或现有环境改动。
- 回读：[readback-gate-svg.mjs](../../../scripts/readback-gate-svg.mjs) 从**实际 SVG** 量取闭合/填充体的矩形、体内标记、端子圆点与标签行；端子在体的左/右位置对应 `A`/`B`/`Y`，电阻按左右位置记为 `1`/`2`（图面本身不编号，这是位置约定而非标注意义）。随后 [check](../../../scripts/mixed-gates-evidence.mjs) 校验源码与产物摘要并比对固定 IR 的分组。
- 结果：六组 `INPUT_A={U1.A}`、`INPUT_B={U1.B}`、`INPUT_C={U2.B}`、`GATE_OUT={U1.Y,U2.A}`、`OUT={U2.Y,R1.1}`、`REF={R1.2}`（仅 `REF` 标参考地）在三份产物上全部匹配；`shapes.json` 保留几何诊断（体框、弯曲标志、体内标记）。
- 边界：`&`/`≥1` 与体形只说明库按所选形状绘制，**不是** IEC/GB/T 图元核验或发布授权，运行时图元仍为 0 个 `verified`。机械产物来自本机隔离直接执行，不是 Host 受信 runner 或 `render_execute` 授权链。回读工具是几何启发式，不能证明执行来源；摘要只绑定归档字节。Schemdraw 仍拒绝矩形门。T03/T18 的既有范围不因此扩大到标准认证或其他夹具。
