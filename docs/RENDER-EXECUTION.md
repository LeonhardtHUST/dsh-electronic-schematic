# 绘图后端执行边界

[PRD §8.3](../spec/delivery-v1.0/DSH-Schematic-PRD.md#83-外部代码安全)要求实际编译受沙箱、文件根、依赖路径、网络与资源限制。插件不再直接启动 Python 或 LaTeX。临时目录和 `shell:false` 不构成沙箱。

- 普通 `render` 仍生成预览 SVG 和所选后端的源码；报告明确标注 `source_execution: not-executed`。Schemdraw 源码按 [Schemdraw 0.23 Drawing API](https://schemdraw.readthedocs.io/en/stable/classes/drawing.html#schemdraw.Drawing) 固定使用 SVG 画布、关闭窗口，并指定相对输出 `diagram.svg`。这些是获授权执行时使用的参数，源码生成阶段不会产生该后端文件。
- 当前安装入口没有接入受信 runner。显式 `render_execute` 对合法请求返回 `SANDBOX_DENIED`，不探测或启动后端，不提供伪造的执行产物。请求不能传入 runner、源码、命令、工作目录或环境覆盖。
- [执行器](../src/render/executor.js)只接收内部调用方单独提供的 runner 与取消信号，校验后端、UTF-8 源码（最多 1,000,000 字节）以及返回的格式、版本和非空产物（最多 8 MiB）。源码与产物各有独立 SHA-256，产物以 Base64 返回。通过这些校验不等于产物结构或电气拓扑已经过回读验证。
- runner 必须由宿主单独授权，并负责强制执行超时、CPU/内存、文件与网络限制和清理。执行器只转交超时和取消信号、自身不提供隔离。只读版本探测也需要单独注入，不可当作真实后端已可执行的证明。

## 复现与剩余验收

`vp exec node --test tests/render/executor.test.js tests/host/host.test.js` 覆盖无 runner 拒绝、请求白名单、模拟产物的摘要与大小边界，以及源码生成不受影响。测试不启动真实后端。T01/T18 仍缺经授权的真实后端执行、产物与端子连通性回读证据。
