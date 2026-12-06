# 当前 CircuitikZ 源码的真实编译与回读（2026-12-06）

2026-12-01 的 CircuitikZ 归档在改用独立行坐标后只做了源码级检查，**没有重新编译**；其 SVG 的 `+`／`−` 同在圆体右侧。本目录记录当前源码的一次隔离编译与独立回读。

## 编译方式

- 输入夹具：`tests/fixtures/rlc-series-parallel.ir.json`；
- 源码：`renderSchematic(ir, { backend: 'circuitikz', preset: 'default' }).source`（`+` 在 `(1,0)`、`−` 在 `(3,0)`，VIN 在 0、GND 在 4）；
- 隔离：`bubblewrap 0.9.0`，只读根文件系统、单独绑定工作目录、`--unshare-net`、`--die-with-parent`；
- 工具：TeX Live 2023 `pdfTeX 3.141592653-2.6-1.40.25`、`dvisvgm 3.2.1`；
- 命令：

```sh
bwrap --ro-bind / / --dev /dev --proc /proc \
  --bind "$WORK" "$WORK" --unshare-net --die-with-parent \
  --chdir "$WORK" --setenv TMPDIR "$WORK" --setenv HOME "$WORK" \
  latex -interaction=nonstopmode -halt-on-error diagram.tex
bwrap ... dvisvgm --bbox=min --output=diagram.svg diagram.dvi
```

## 实测结果

| 项           | 值                                                                     |
| ------------ | ---------------------------------------------------------------------- |
| 源码 SHA-256 | `dee631e74ba27a6b…`                                                    |
| SVG SHA-256  | `bcde4450f3aac5d9…`                                                    |
| 端子组       | VIN={V1.1,R1.1}；GND={V1.2,L1.2,C1.2}（参考地）；VOUT={R1.2,L1.1,C1.1} |
| 图例         | `Reference ground (SPICE node 0): GND`                                 |
| 极性位置     | `+` 中心左侧、`−` 中心右侧，`matches_expected_pin_sides: true`         |

对照 2026-12-01 归档（`a831818a…`）的极性位置为 `false`；当前编译结果已按预期分置。原始回执见 [`readback.json`](readback.json)、[`readback-receipt.json`](readback-receipt.json)、[`polarity.json`](polarity.json) 与 [`manifest.json`](manifest.json)。

## 边界

- 这是 **bwrap 隔离执行**，不是 Host 受信 runner；`render_execute` 在默认 Host 上仍返回 `SANDBOX_DENIED`。
- 只覆盖固定 RLC 一份夹具；不证明其他器件、其他后端版本或标准符合性。
- 极性位置是图面观察，不是电气极性模型或发布放行。
