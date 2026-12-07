# 插件侧可选本机沙箱执行（2026-12-06）

本目录记录 `render_execute`／`simulate_execute` 在**操作者显式开启**后的真实执行；开关在 工作台 → Host 设置 → 「允许后端执行（LaTeX / Python / ngspice）」，默认关闭，面板同时显示任意代码执行风险提示。

## 实现边界

- 只运行插件生成的固定命令：
  - `latex -interaction=nonstopmode -halt-on-error -no-shell-escape diagram.tex` + `dvisvgm --bbox=min --output=diagram.svg diagram.dvi`
  - `python3 -B diagram.py`（Schemdraw；依赖需由操作者安装）
  - `ngspice -b run.cir`（仅工作点）
- 每次在 `mkdtemp` 临时目录中执行；bubblewrap 只读绑定 `/usr`、`/lib`、`/lib64`、`/bin` 及实际存在的 `/etc/fonts`、`/etc/texmf`、`/var/lib/texmf`，`--tmpfs /tmp`，工作目录绑定到 `/work`，`--unshare-net`、`--unshare-pid`、`--unshare-ipc`、`--unshare-uts`、`--unshare-cgroup`、`--cap-drop ALL`、`--die-with-parent`、`--clearenv`；wrapper 进程本身也只继承 `PATH`，不传插件进程环境；
- 固定 `sh` 包装设置 `ulimit -v 2 GiB`、`-f 8 MiB`、`-t 120 s`、`-n 64`；超时杀进程、stdout/stderr 各限 256 KiB、产物限 8 MiB 且拒绝符号链接/硬链接；
- 不接受请求传入命令、工作目录或环境；bwrap 缺失时直接失败，不回退本地直接执行。模型工具不暴露 `save_settings`／`render_execute`／`simulate_execute`，开关只能由工作台或 `/schematic` 命令设置。

## 实测回执

| 动作                                     | 结果                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `render_execute`（CircuitikZ，固定 RLC） | 23,020 字节，SHA-256 `bcde4450…`，`source_execution: executed`，pdfTeX `3.141592653-2.6-1.40.25` |
| `simulate_execute`（op）                 | `ngspice-42`，`v(vin)=10`、`v(vout)=0`、`i(v1)=-0.1`、`i(l1)=0.1`                                |

回执见 [render.json](render.json)、[schemdraw.json](schemdraw.json)、[simulation.json](simulation.json)。回归还验证：已取消请求不启动后端、`diagram.svg` 为符号链接时拒绝读取、沙箱内 `CapEff` 为 0 且 `/proc/net/dev` 只有 `lo`。回归覆盖：默认拒绝、开关授权、固定 bwrap 参数、bwrap 缺失时失败、真实 CircuitikZ 渲染、真实 `.op` 求解与端到端开关门禁（[测试](../../../tests/host/execution.test.js)）。

## 依赖与环境

- `bwrap`、`latex`、`dvisvgm`、`ngspice` 在 PATH；Schemdraw 需在 Python 环境中可导入，或用 `DSH_SCHEMATIC_SCHEMDRAW_PATH` 指向已安装目录；
- 可用 `DSH_SCHEMATIC_BWRAP`／`DSH_SCHEMATIC_LATEX`／`DSH_SCHEMATIC_DVISVGM`／`DSH_SCHEMATIC_PYTHON`／`DSH_SCHEMATIC_NGSPICE` 覆盖二进制路径（运维级，不由请求传入）。

## 边界

- 这是**插件侧本机沙箱**，不是 Host 部署方注入的受信 runner，也没有逐次授权；操作者开关即授权。
- 仅覆盖固定 RLC 夹具、CircuitikZ 与 op 仿真；Schemdraw 真实执行需依赖安装，本目录未归档其产物。
- 不证明标准符合性、电气正确性、跨平台资源限制或发布许可。
