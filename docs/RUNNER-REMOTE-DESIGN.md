# 独立 runner + 一次性授权设计（插件侧，不改 DSH 本体）

**实现状态（2026-12-07）**：已实现独立 runner（`src/runner/**`、`scripts/schematic-runner.mjs`）、插件侧 `runner-client`/`confirm_execution`/一次性 grant、客户端两步确认；固定 RLC 的 CircuitikZ/Schemdraw/ngspice 已端到端通过。它是运维部署的 runner，不是 DSH 原生 Host runner。

## 目标

在不修改 DSH 核心的前提下，把 `render_execute`／`simulate_execute` 从「全局运维开关 + 插件内 bwrap」升级为：

1. **独立 runner 进程**执行固定命令，插件不直接 spawn 后端；
2. **逐次用户确认**后才签发一次性授权；
3. runner 校验授权并只执行一次；
4. 产物与源码摘要由双方绑定，插件验签后返回。

这仍是插件 + 运维部署的信任模型，不是 DSH 原生 Host runner。

## 部署形态

- runner：独立 Node 进程，Unix socket，例如 `/run/dsh-schematic/runner.sock`；
- 共享密钥：`DSH_SCHEMATIC_RUNNER_SECRET`（32+ 字节 hex/base64），只放环境变量，不写入 profile；
- socket 路径：`DSH_SCHEMATIC_RUNNER_SOCKET`；
- 插件 Host 进程和 runner 都读取这两个环境变量。

## 协议（newline-delimited JSON over Unix socket）

请求：

```json
{
  "id": "uuid",
  "op": "render",
  "backend": "circuitikz",
  "source": "...",
  "timeout_ms": 30000,
  "grant": {
    "token": "hex hmac",
    "nonce": "uuid",
    "expires_at": 1790000000000,
    "source_sha256": "64 hex",
    "topology_fingerprint": "64 hex",
    "backend": "circuitikz"
  }
}
```

simulate 请求使用 `op:"simulate"`、`netlist`、`analysis:"op"`。

响应：

```json
{
  "id": "...",
  "ok": true,
  "format": "svg",
  "artifact_base64": "...",
  "version": "...",
  "source_sha256": "...",
  "artifact_sha256": "...",
  "receipt": "hex hmac"
}
```

错误：

```json
{
  "id": "...",
  "ok": false,
  "error": {
    "code": "RUNNER_DENIED|TOKEN_INVALID|TOKEN_REUSED|SOURCE_MISMATCH|...",
    "message": "..."
  }
}
```

## 授权令牌

- `facts = {nonce, expires_at, source_sha256, topology_fingerprint, backend, timeout_ms}`；
- `token = HMAC-SHA256(secret, canonical_json(facts))`；
- 默认 TTL 120 秒；
- runner 维护已用 nonce 集合（进程内；重启即清空，风险可接受）；
- 校验：HMAC、过期、source hash 与请求 source 一致、nonce 未用；通过后标记 nonce 已用再执行。

## 插件侧动作

### `confirm_execution`（用户动作，不暴露给模型工具）

输入：与 `render_execute` 相同的 IR/options。
行为：

1. 检查 `allowBackendExecution`、runner socket 健康；
2. 生成源码，计算 `source_sha256`、`topology_fingerprint`；
3. 签发 grant，返回 facts + token + expires_at；
4. 不执行后端。

### `render_execute`

- 必须携带 `options.grant`（token + facts）；
- 重新生成源码并核对 facts；
- 校验 HMAC/过期；
- 通过 `runner-client` 发送请求；
- runner 再次校验 token 与 hash，执行后返回产物；
- 无 grant 返回 `RENDER_AUTH_REQUIRED`（或 `SANDBOX_DENIED`），不退化到全局开关直接执行。

### `simulate_execute`

同理，grant facts 使用 netlist hash + analysis。

## 客户端

- 点击「执行后端渲染」时先调用 `confirm_execution`，显示：
  - backend；
  - source SHA-256；
  - topology fingerprint；
  - 过期时间；
- 用户点「确认执行」才调用 `render_execute`；
- 取消则不发送 grant；
- 模型工具不能调用 `confirm_execution`／`render_execute`／`simulate_execute`。

## 文件与任务拆分

| 工作包        | 写范围                                                                                                                                   | 内容                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| runner daemon | `src/runner/**`、`scripts/schematic-runner*`、`tests/runner/**`                                                                          | socket server、固定命令、token 校验、nonce、回执、单测 |
| 插件授权      | `src/host/runner-client.js`、`src/host/execution.js`、`src/host/operations.js`、`src/host/config*`、`src/host/tools.js`、`tests/host/**` | client、confirm_execution、grant 校验、动作接线、测试  |
| 客户端确认    | `src/client/**`、`tests/client/**`                                                                                                       | 确认弹窗、两步调用、locale、测试                       |
| 文档/证据     | `docs/**`                                                                                                                                | 设计更新、部署说明、回执                               |

## 已知残余风险

- **nonce 仅进程内持久**：runner 重启后，TTL（Host 120 秒）内已签发但未用的 grant 理论上可再次执行；当前接受该窗口，部署方可用短 TTL 或后续持久化 nonce 存储收紧。
- **grant 会出现在命令结果文本**：工作台通过 `/schematic` 命令取得 grant，结果可能进入会话记录；模型工具不能调用 `confirm_execution`/`render_execute`/`simulate_execute`，TTL 与一次性 nonce 限制重放，但宿主若把命令结果转给模型仍属暴露面。
- **socket 信任为同 uid + 0600**：没有对端认证或 TLS；同 uid 进程可连接 runner。

## 失败关闭

- socket/secret 未配置 → `RUNNER_UNAVAILABLE`；
- 健康检查失败 → 拒绝；
- grant 缺失/过期/hash 不符/重放 → 拒绝；
- runner 返回 hash 与请求不符 → 拒绝；
- 不自动回退到插件内 bwrap 或直接执行；旧 bwrap 代码可保留为测试/兼容，但默认路径必须是独立 runner。
