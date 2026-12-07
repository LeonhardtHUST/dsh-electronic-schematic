# Host 受信 runner 接入设计（提案，未实现）

本文件描述如何把 `render_execute`／`simulate_execute` 从「默认拒绝」接通到执行器。**当前已实现的是插件侧独立 runner**：设置项 `allowBackendExecution` 默认关闭；源码经 `confirm_execution` 取得一次性 grant 后，由独立 Unix socket runner 执行固定命令并回签名产物。runner 自身可在 bwrap/容器/systemd 中部署；它不是 DSH 注入的 Host 受信 runner，也没有 DSH 原生逐次授权审计。默认仍失败关闭。

## 现状

- [操作层](../src/host/operations.js)接受 `renderRunner`、`authorizeRender`、`simulationRunner`、`authorizeSimulation` 四个回调；
- [插件入口](../src/host/plugin.js)没有传入它们，因此默认组合永远失败关闭；
- 执行器只校验后端、UTF-8 源码上限、返回格式/版本/大小，并转交取消信号；**不提供隔离**；
- 授权必须绑定本次源码摘要、拓扑指纹、后端、预设与超时，且只在本次请求有效。

## 两种接入方式

### A. 部署方直接注入（推荐）

由部署方在组合层提供四个回调，插件不改：

```js
createOperations({
  ctx,
  readConfig,
  active,
  renderRunner, // async ({backend, source, timeoutMs}, signal) => {svg, ...}
  authorizeRender, // async (requestFacts) => true | false
  simulationRunner, // async (prepared, signal) => receipt
  authorizeSimulation, // async (requestFacts) => true | false
});
```

要求：

1. runner 自行强制执行超时、CPU/内存、文件与网络限制、清理；
2. 授权回调必须展示/记录与请求一致的源码摘要与拓扑指纹，只返回严格 `true`；
3. 取消信号必须终止子进程，不能只停止等待；
4. 产物字节由 runner 返回，插件再校验格式、版本与大小。

### B. 插件适配 Host 沙箱（已实现轻量版，非完整审批）

当前实现走本机 `bubblewrap` + 固定命令，而不是 `ctx.shell`：设置开关即操作者授权；没有逐次审批 UI。完整 Host 沙箱路径仍未实现：

- 用 `ctx.shell.resolve` + `execute` 运行固定命令（latex／dvisvgm／python／ngspice）；
- 用 `ctx.sandbox` 的 policy 保证文件/网络边界；
- 用 `ctx.approval.request` 获取逐次授权；
- 仍要自行校验源码/产物摘要与取消。

不直接使用 `ctx.shell` 的原因：其默认执行器可能是非隔离的本地 shell，不能仅凭存在性当作「受信」；`ctx.approval` 需要已打开的 Agent turn，工作台的无 Agent 请求目前没有可用的授权入口。

## 验收前置

实现前必须补齐：

- fake runner 的拒绝、严格 `true`、摘要绑定、取消、超时、产物超限测试（现有测试已覆盖大部分）；
- 真实 runner 的文件根、网络、CPU/内存、超时与产物上限实测；
- 授权记录与执行回执可追溯，且不把回执当作产物结构或电气拓扑的证明；
- 在 T15/T18 中明确「Host 受信执行」与「bwrap 隔离证据」是两类证据。

## 非目标

- 不把 bwrap 并发执行包装成 Host runner；
- 不允许请求传入 runner、命令、工作目录或环境；
- 不以安装成功或 CI 通过替代执行授权。
