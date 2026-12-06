# 当前 RLC 双后端源码的隔离执行与回读（2026-12-06）

2026-11-25 第 84 轮的 CircuiTikZ 归档（提交 `65185fe`）没有覆盖后来把极性标记改为行内独立节点的改动（生成器改为 `4852511`，2026-12-05）；旧 SVG 的 `+`／`−` 同在圆体右侧。本目录记录当前两种源码各一次隔离执行、独立回读，以及 CircuitikZ 的第二次编译。

## 执行方式

- 输入夹具：`tests/fixtures/rlc-series-parallel.ir.json`；
- CircuitikZ：`renderSchematic(ir, { backend: 'circuitikz', preset: 'default' }).source`（`+` 在 `(1,0)`、`−` 在 `(3,0)`，VIN 在 0、GND 在 4）；
- Schemdraw：`renderSchematic(ir, { backend: 'schemdraw', preset: 'default' }).source`，由临时目录中的 `schemdraw 0.23` 执行；
- 隔离：`bubblewrap 0.9.0`，只读根文件系统、单独绑定工作目录、`--unshare-net`、`--die-with-parent`；
- 工具：TeX Live 2023 `pdfTeX 3.141592653-2.6-1.40.25`、`dvisvgm 3.2.1`；
- 命令（`$WORK` 为实际工作目录；`...` 表示上文相同的 bwrap 前缀）：

```sh
bwrap --ro-bind / / --dev /dev --proc /proc \
  --bind "$WORK" "$WORK" --unshare-net --die-with-parent \
  --chdir "$WORK" --setenv TMPDIR "$WORK" --setenv HOME "$WORK" \
  latex -interaction=nonstopmode -halt-on-error circuitikz.diagram.tex
bwrap ... dvisvgm --bbox=min --output=circuitikz.diagram.svg circuitikz.diagram.dvi

bwrap ... --setenv PYTHONPATH /tmp/schemdraw-023-target python3 -B schemdraw.diagram.py
# Schemdraw 脚本固定写 diagram.svg，归档时重命名为 schemdraw.diagram.svg
```

运行日志在 [`logs/`](logs/)：`latex-first.log.txt`、`dvisvgm-first.log.txt`、`latex-repro.log.txt`、`schemdraw-run.log.txt`；退出码记录在 [`manifest.json`](manifest.json) 的 `reproduction`。

## 实测结果

| 项           | CircuitikZ                                                             | Schemdraw              |
| ------------ | ---------------------------------------------------------------------- | ---------------------- |
| 源码 SHA-256 | `dee631e74ba27a6b…`                                                    | `e4be283e9410fd84…`    |
| SVG SHA-256  | `bcde4450f3aac5d9…`                                                    | `0cda9561b0b153a3…`    |
| 端子组       | VIN={V1.1,R1.1}；GND={V1.2,L1.2,C1.2}（参考地）；VOUT={R1.2,L1.1,C1.1} | 同左                   |
| 极性位置     | 左 `+`、右 `−`，`matches_expected_pin_sides: true`                     | 左 `+`、右 `−`，`true` |

- **可复现性**：CircuitikZ 第二次独立编译得到 `circuitikz.diagram.repro.svg`，与首次产物逐字节相同（`bcde4450…`）；两次 DVI 只差嵌入时间戳。
- Schemdraw 当前输出与 2026-11-25 归档（`0cda9561…`）**逐字节相同**。
- 极性约定：本夹具按“左正右负”绘制；Schemdraw 的 `−` 是库生成的竖短线，不是漏画横笔。

独立回读命令：

```sh
vp exec node docs/evidence/rlc-backends/readback-circuitikz.mjs \
  docs/evidence/rlc-current-2026-12-06/circuitikz.diagram.svg
vp exec node docs/evidence/rlc-backends/readback-schemdraw.mjs \
  docs/evidence/rlc-current-2026-12-06/schemdraw.diagram.svg
python3 -B docs/evidence/rlc-current-2026-12-06/readback-polarity.py \
  --svg docs/evidence/rlc-current-2026-12-06/circuitikz.diagram.svg --backend circuitikz
python3 -B docs/evidence/rlc-current-2026-12-06/readback-polarity.py \
  --svg docs/evidence/rlc-current-2026-12-06/schemdraw.diagram.svg --backend schemdraw
```

回执：[`readback-receipt.json`](readback-receipt.json)、[`schemdraw.readback-receipt.json`](schemdraw.readback-receipt.json)、[`polarity.json`](polarity.json)、[`schemdraw.polarity.json`](schemdraw.polarity.json)。

## 边界

- 这是 **bwrap 隔离执行**，不是 Host 受信 runner；`render_execute` 在默认 Host 上仍返回 `SANDBOX_DENIED`。
- 只覆盖固定 RLC 一份夹具；不证明其他器件、其他后端版本或标准符合性。Schemdraw 依赖由 `uv` 临时安装，版本已记录但未随仓库分发。
- 极性位置是图面观察，不是电气极性模型或发布放行。
