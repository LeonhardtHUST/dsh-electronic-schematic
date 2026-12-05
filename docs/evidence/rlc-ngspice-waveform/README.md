# 固定 RLC `tran` / `ac`：一次获授权的隔离执行

用户在本轮明确授权执行两份已冻结的波形输入。以下结果来自**本机一次真实 ngspice 运行**，在 bubblewrap 沙箱内、用 `prlimit` 设限、禁网与独立 PID 命名空间，输入只读挂载；不是 Host 受信 runner，也不是插件 `simulate_execute` 路径。[清单](manifest.json)记录工具、隔离参数与全部摘要。

| 项       | `tran`                                                | `ac`                                              |
| -------- | ----------------------------------------------------- | ------------------------------------------------- |
| 输入     | [input.cir](tran/input.cir) `b69c71d6…`（227 字节）   | [input.cir](ac/input.cir) `54fb643d…`（222 字节） |
| 原始输出 | [tran.raw](tran/tran.raw) `a7a4f74a…`（375,695 字节） | [ac.raw](ac/ac.raw) `cbe8557b…`（652 字节）       |
| 样本     | [samples.json](tran/samples.json)（5,021 行）         | [samples.json](ac/samples.json)（3 行）           |
| 数值核验 | [verify.json](tran/verify.json) `matches: true`       | [verify.json](ac/verify.json) `matches: true`     |

- 工具：`/usr/bin/ngspice` 为 `ngspice-42`，SHA-256 `82065831…`；系统 TeX 无关。
- 隔离：`bubblewrap 0.9.0`，`--unshare-net --unshare-pid`、`--clearenv`、`--tmpfs /tmp`，输入 `--ro-bind` 到 `/input.cir`，只写 `/work`；`prlimit` 设地址空间 512 MiB、单文件 4 MiB、CPU 20 s、64 个文件描述符、core 0；外层 90 s 墙钟。首次尝试因沙箱内没有可写临时目录而以 `tmpfile(): No such file or directory` 退出，加入 `/tmp` 后重跑；该失败没有被记作求解结果。
- 命令（每模式一个独立目录；实际使用的 `input.cir` 复制自冻结夹具并核对摘要）：

  ```sh
  bwrap --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /bin /bin \
    --ro-bind /etc /etc --ro-bind "$IN" /input.cir --bind "$WORK" /work --tmpfs /tmp --chdir /work \
    --unshare-net --unshare-pid --die-with-parent --new-session --dev /dev --proc /proc \
    --clearenv --setenv TMPDIR /work --setenv PATH /usr/bin:/bin -- /usr/bin/ngspice -n -b /input.cir
  ```

- 后处理：`scripts/read-rlc-ngspice-raw.mjs` 按列名转换 ASCII `Values:`，再由 `scripts/verify-rlc-waveform.mjs` 对照解析基线（`H(s) = sL/(RLC·s² + Ls + R)`）判定；两者均退出 0。`vp exec node scripts/verify-rlc-waveform-archive.mjs` 可重放整个固定档案：比对冻结输入，核对 raw／样本摘要，从两份 raw 复得样本并重新计算数值判定，再对照磁盘与清单中的结论。输入、样本及判定均不改写；运行时不启动 ngspice。`vp exec node --test scripts/rlc-waveform-decks.test.mjs` 另验证：重复模式、非零退出声明、替换输入后同步更新摘要，把样本改到仍在容差内并更新摘要，或同时改动 raw 与样本但偏离解析基准，都不能通过重放。

## 边界

- 只运行上述两份固定输入，不接受其他激励、模型、控制语句或输出路径；没有安装后端，没有联网。
- 数值匹配只说明归档样本与该解析基准一致，**不**证明求解器精度、模型真实性或电气连通性；阈值是本夹具的断言，不是实测精度。
- 摘要把归档文件绑定在一起，但任何人都能重写两者并重算；执行来源、授权记录与运行者身份不由本目录证明。
- 这仍是本机隔离直接执行，不是 Host 受信 runner、`simulate_execute` 授权链、跨平台或大规模性能证据；T15 的 `PASS` 范围因此只扩展到这两份固定夹具的 `tran`/`ac` 样本。
