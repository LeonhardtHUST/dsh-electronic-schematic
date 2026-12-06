# 当前 RLC 双后端源码的隔离执行与回读（2026-12-06）

2026-12-01 的 CircuitikZ 归档在改用独立行坐标后只做了源码级检查，**没有重新编译**；其 SVG 的 `+`／`−` 同在圆体右侧。本目录记录当前两种源码各一次隔离执行与独立回读。

## 执行方式

- 输入夹具：`tests/fixtures/rlc-series-parallel.ir.json`；
- CircuitikZ：`renderSchematic(ir, { backend: 'circuitikz', preset: 'default' }).source`（`+` 在 `(1,0)`、`−` 在 `(3,0)`，VIN 在 0、GND 在 4）；
- Schemdraw：`renderSchematic(ir, { backend: 'schemdraw', preset: 'default' }).source`，由 `uv` 临时安装的 `schemdraw 0.23` 执行；
- 隔离：`bubblewrap 0.9.0`，只读根文件系统、单独绑定工作目录、`--unshare-net`、`--die-with-parent`；
- 工具：TeX Live 2023 `pdfTeX 3.141592653-2.6-1.40.25`、`dvisvgm 3.2.1`；
- 命令：

```sh
bwrap --ro-bind / / --dev /dev --proc /proc \
  --bind "$WORK" "$WORK" --unshare-net --die-with-parent \
  --chdir "$WORK" --setenv TMPDIR "$WORK" --setenv HOME "$WORK" \
  latex -interaction=nonstopmode -halt-on-error circuitikz.diagram.tex
bwrap ... dvisvgm --bbox=min --output=circuitikz.diagram.svg circuitikz.diagram.dvi
bwrap ... --setenv PYTHONPATH /tmp/schemdraw-023-target python3 -B schemdraw.diagram.py
```

## 实测结果

| 项           | CircuitikZ                                                             | Schemdraw              |
| ------------ | ---------------------------------------------------------------------- | ---------------------- |
| 源码 SHA-256 | `dee631e74ba27a6b…`                                                    | `e4be283e9410fd84…`    |
| SVG SHA-256  | `bcde4450f3aac5d9…`                                                    | `0cda9561b0b153a3…`    |
| 端子组       | VIN={V1.1,R1.1}；GND={V1.2,L1.2,C1.2}（参考地）；VOUT={R1.2,L1.1,C1.1} | 同左                   |
| 极性位置     | 左 `+`、右 `−`，`matches_expected_pin_sides: true`                     | 左 `+`、右 `−`，`true` |

- CircuitikZ 对照 2026-12-01 归档（`a831818a…`）的极性位置为 `false`；当前编译结果已按预期分置。
- Schemdraw 当前输出与归档（`0cda9561…`）**逐字节相同**，说明该后端源码与产物可复现。
- CircuitikZ 第二次独立编译得到同一 SVG SHA-256（`bcde4450…`），编译链可复现。

原始回执：[`circuitikz` 回读](readback.json)、[`circuitikz` 回执](readback-receipt.json)、[`circuitikz` 极性](polarity.json)、[`schemdraw` 回读](schemdraw.readback.json)、[`schemdraw` 回执](schemdraw.readback-receipt.json)、[`schemdraw` 极性](schemdraw.polarity.json)、[`manifest.json`](manifest.json)。

## 边界

- 这是 **bwrap 隔离执行**，不是 Host 受信 runner；`render_execute` 在默认 Host 上仍返回 `SANDBOX_DENIED`。
- 只覆盖固定 RLC 一份夹具；不证明其他器件、其他后端版本或标准符合性。Schemdraw 依赖由 `uv` 临时安装，版本已记录但未随仓库分发。
- 极性位置是图面观察，不是电气极性模型或发布放行。
