# 受控后端执行器

PRD §8.3 要求源码编译/渲染受沙箱、时间、文件根和输出大小约束。插件此前只生成源码；本增量增加执行器契约，但默认渲染流程仍不执行外部代码。

## API

`src/render/executor.js` 提供：

- `validateExecutionOptions({backend, timeoutMs})`：只接受 `circuitikz` 或 `schemdraw`，不接受 command/cwd/env；时间限制 100–120000 ms。
- `detectExecutor(backend)`：固定探测 `pdflatex` 或 `python` 的版本，不使用 shell。
- `executeGeneratedSource({backend, source, timeoutMs})`：生成唯一临时目录，写入插件生成的固定文件名，使用 `spawn(..., {shell:false})`，限制 1 MiB 源、64 KiB输出捕获和超时，读取固定输出名后立即清理。
- `executionPolicy()`：返回可记录的策略摘要。

当前执行器是显式调用接口，未接入普通 `/schematic render`，避免用户误以为生成源码会自动执行。执行前应由 Host 明确提供用户同意、Sandbox/子进程能力和后端许可；当前没有对任意用户命令开放入口。

## 失败门禁

- 缺 `pdflatex`、Schemdraw Python 环境或固定输出 → `RENDER_DEPENDENCY_MISSING` / `RENDER_OUTPUT_MISSING`。
- 子进程非零退出或超时 → `RENDER_EXECUTION_FAILED`。
- 所有失败都不返回成功产物。
- 成功结果必须包含 `source_execution: executed`、固定后端、字节数和 SHA-256；外部版本信息由调用方记录。
- 网络隔离依赖宿主 Sandbox/OS 策略；执行器不传入网络能力、密钥或用户环境覆盖。进程本身未被伪装成安全沙箱，调用者不能把该接口当作独立安全边界。

## 当前环境

2026-11-18 Windows：`pdflatex`、`latex`、`dvisvgm`、`ngspice` 不在 PATH；Python 3.13.13 缺少 Schemdraw。因此真实后端执行当前为 BLOCKED。测试只验证策略、缺依赖、大小上限，不执行用户提供源码。
