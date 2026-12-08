# 独立 schematic runner

本目录实现 `docs/RUNNER-REMOTE-DESIGN.md` 中的独立 runner 守护进程：插件不直接
spawn 后端，而是把用户逐次确认后签发的授权连同源码/网表发给本进程。runner 校验授权，
只执行固定命令，并把产物和回执返回。它是插件 + 运维部署的信任模型，**不是 DSH 原生
Host runner**，也不修改 DSH 本体。

## 组成

| 文件           | 作用                                                              |
| -------------- | ----------------------------------------------------------------- |
| `protocol.js`  | NDJSON 协议常量、canonical JSON、HMAC、grant/receipt、稳定错误码  |
| `auth.js`      | grant 校验、一次性 nonce、过期/重放拒绝                           |
| `sandbox.js`   | 固定 bubblewrap 包装、超时/取消、临时目录、产物大小/类型/链接检查 |
| `executors.js` | circuitikz / schemdraw / ngspice(op) 的固定命令与输出解析         |
| `server.js`    | Unix socket NDJSON 服务、请求校验、执行、回执                     |
| `cli.js`       | 环境变量配置、启动、SIGINT/SIGTERM 关闭                           |
| `index.js`     | 对外导出（插件 runner-client 可复用协议常量与 HMAC helper）       |

启动入口：包内可执行 `src/runner/bin.js`（`bin.dsh-schematic-runner`）；源码仓库也可用 `scripts/schematic-runner.mjs`。

## 启动

```bash
# 32+ UTF-8 bytes；实际使用环境变量原值作为 HMAC key，不做 hex/base64 解码
export DSH_SCHEMATIC_RUNNER_SECRET="$(openssl rand -hex 32)"
mkdir -p /run/dsh-schematic
chmod 700 /run/dsh-schematic
export DSH_SCHEMATIC_RUNNER_SOCKET=/run/dsh-schematic/runner.sock

node scripts/schematic-runner.mjs
# 或
node scripts/schematic-runner.mjs --help
```

- `DSH_SCHEMATIC_RUNNER_SECRET` 必填；缺失或少于 32 个 UTF-8 字节时拒绝启动。
  不做 hex/base64 解码，插件和 runner 必须使用完全相同的环境变量字符串。
- `DSH_SCHEMATIC_RUNNER_SOCKET` 省略时默认
  `${XDG_RUNTIME_DIR:-/tmp}/dsh-schematic-runner-${uid}/runner.sock`。该目录由 runner
  以 `0700` 创建；若已存在，必须是当前用户所有且权限严格为 `0700`，否则拒绝启动。
  显式设为空串、相对路径或超过 Unix socket 长度上限时拒绝启动。
- 显式路径的父目录必须已存在、属于当前用户，且不得被 group/other 写
  （`mode & 0o022 === 0`）。例如 `/run/dsh-schematic` 用 `0700`；systemd
  `RuntimeDirectoryMode=0700` 也满足该规则，但默认示例仍用 `0700`。runner 不创建
  显式父目录。
- 监听成功后 socket 权限为 `0600`。
- 已存在且非 socket 的路径、属于其他用户的 socket 会被拒绝；陈旧的同用户 socket
  在确认无人监听后删除；仍有 runner 监听时以 `RUNNER_DENIED` 拒绝启动。
- 迁移：旧版默认 `/tmp/dsh-schematic-runner.sock` 不再使用；显式指向 `/tmp/*.sock`
  的旧命令会因 `/tmp` 含 world-write 位被拒绝，请改用私有目录（例如
  `install -d -m 700 /run/dsh-schematic`）或保留在 `/run` 下的既有目录并收紧权限。
- `DSH_SCHEMATIC_BWRAP_PROC`：`mount`（默认）/`tmpfs`/`none`；LXC 等禁止挂载 proc 的容器用 `tmpfs`。
- 后端二进制可通过 `DSH_SCHEMATIC_BWRAP`、`DSH_SCHEMATIC_LATEX`、
  `DSH_SCHEMATIC_DVISVGM`、`DSH_SCHEMATIC_PYTHON`、`DSH_SCHEMATIC_NGSPICE`、
  `DSH_SCHEMATIC_SCHEMDRAW_PATH` 覆盖；这些是运维配置，**请求不能提供 command/cwd/env**。
- 启动时不探测 TeX/Schemdraw/ngspice/bwrap。每次执行前探测 bwrap；缺失时该请求以
  `RUNNER_BACKEND_FAILED` 失败关闭，绝不回退到宿主直接执行。

### systemd 示例

`/etc/systemd/system/dsh-schematic-runner.service`：

```ini
[Unit]
Description=DSH schematic runner
After=network.target

[Service]
Type=simple
User=dsh-schematic
Group=dsh-schematic
EnvironmentFile=/etc/dsh-schematic/runner.env
ExecStart=/usr/bin/node /opt/dsh-electronic-schematic/src/runner/bin.js
Restart=on-failure
RestartSec=2
RuntimeDirectory=dsh-schematic
RuntimeDirectoryMode=0750
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/run/dsh-schematic
RestrictAddressFamilies=AF_UNIX
LockPersonality=true
CapabilityBoundingSet=
AmbientCapabilities=

[Install]
WantedBy=multi-user.target
```

`/etc/dsh-schematic/runner.env`（`chmod 600`，属主为运行用户）：

```bash
DSH_SCHEMATIC_RUNNER_SECRET=<与插件相同的 32+ 字节字符串>
DSH_SCHEMATIC_RUNNER_SOCKET=/run/dsh-schematic/runner.sock
```

插件 Host 进程与 runner 读取同一个 secret 和 socket 路径。secret 只放环境变量/
受保护的 EnvironmentFile，不写入 profile、不写日志、不进入请求。

注：nonce 注册表只在 runner 进程内保存，重启后 TTL 窗口内旧 grant 理论上可重放；如需要跨重启一次性，应改用持久化 nonce 存储。

注：上述 hardening 假设 bwrap 通过非特权 user namespace 工作；若目标发行版的 bwrap
依赖 setuid helper，需要相应调整 `NoNewPrivileges`/`ProtectSystem` 或改用非 setuid
的 bwrap 构建。runner 不探测这一部署差异，缺失/不可用的 bwrap 会使请求以
`RUNNER_BACKEND_FAILED` 失败关闭。

## 协议

Unix socket 上每行一个 JSON（NDJSON）。单连接按行顺序处理，支持一行分片到多个
TCP/Unix 读事件，也支持一次写入多行。请求行上限 2 MiB。

### ping

```json
{ "id": "uuid", "op": "ping" }
```

```json
{
  "id": "uuid",
  "ok": true,
  "protocol": "dsh-schematic-runner/1",
  "version": "0.1.0"
}
```

ping 不需要 grant，用于插件健康检查。

### render

```json
{
  "id": "uuid",
  "op": "render",
  "backend": "circuitikz",
  "source": "...",
  "timeout_ms": 30000,
  "grant": {
    "token": "64 hex",
    "backend": "circuitikz",
    "expires_at": 1790000000000,
    "nonce": "uuid",
    "source_sha256": "64 hex",
    "timeout_ms": 30000,
    "topology_fingerprint": "64 hex"
  }
}
```

成功响应：

```json
{
  "id": "uuid",
  "ok": true,
  "format": "svg",
  "version": "pdfTeX ...",
  "source_sha256": "64 hex",
  "artifact_sha256": "64 hex",
  "artifact_base64": "...",
  "receipt": "64 hex"
}
```

### simulate（仅 `analysis: "op"`）

```json
{
  "id": "uuid",
  "op": "simulate",
  "analysis": "op",
  "netlist": "...",
  "timeout_ms": 30000,
  "grant": {
    "token": "64 hex",
    "analysis": "op",
    "expires_at": 1790000000000,
    "netlist_sha256": "64 hex",
    "nonce": "uuid",
    "timeout_ms": 30000,
    "topology_fingerprint": "64 hex"
  }
}
```

成功响应（信号内联，不返回 artifact）：

```json
{
  "id": "uuid",
  "ok": true,
  "analysis": "op",
  "netlist_sha256": "64 hex",
  "status": "completed",
  "version": "ngspice-42",
  "signals": [
    { "name": "v(vin)", "values": [10] },
    { "name": "i(v1)", "values": [-0.1] }
  ],
  "receipt": "64 hex"
}
```

### 授权与回执

canonical JSON 与 `src/core/simulation-runner.js` 的 `canonicalJson` 一致：对象键递归
排序、数组保持顺序、无多余空白。

```text
render facts   = {backend, expires_at, nonce, source_sha256, timeout_ms,
                  topology_fingerprint}
simulate facts = {analysis, expires_at, netlist_sha256, nonce, timeout_ms,
                  topology_fingerprint}
token          = HMAC-SHA256(secret_utf8, canonicalJson(facts))  # hex 小写
```

runner 依次校验 HMAC、过期时间（不超过签发后 10 分钟）、请求与 grant 的
backend/analysis/timeout/hash 绑定、nonce 未使用；全部通过后才把 nonce 标记为已用，
再开始执行。nonce 集合只在进程内保存，重启即清空，受 grant TTL 限制。

注意：`topology_fingerprint` 被签名但 **runner 不比对**它。runner 没有 IR，无法本地
重算拓扑；Host 在 `confirm_execution` 签发时绑定指纹，并在执行前把生成源码报告中的
拓扑指纹与 grant 比较（`src/host/operations.js`）。若要把指纹放进请求体由 runner
再验，需要协议 v2；本次不升级协议。

回执 payload：

```text
render   = {op:"render", format, version, source_sha256, artifact_sha256}
simulate = {op:"simulate", status:"completed", version, netlist_sha256, signals}
receipt  = HMAC-SHA256(secret_utf8, canonicalJson(payload))
```

插件用同一 secret 重算并校验。`src/runner/protocol.js` 导出
`canonicalJson`、`signHmac`、`verifyHmac`、`buildRenderGrantFacts`、
`buildSimulateGrantFacts`、`renderReceiptFacts`、`simulationReceiptFacts`、
`computeReceipt`、`verifyReceipt` 与协议常量，供 runner-client 直接复用。

### 错误

```json
{ "id": "uuid", "ok": false, "error": { "code": "...", "message": "..." } }
```

错误码出口固定为：

- `RUNNER_DENIED`：缺 grant、容量/并发拒绝、启动时 socket 已被占用；
- `TOKEN_INVALID`：字段/签名/请求绑定不合法；
- `TOKEN_EXPIRED`：grant 过期；
- `TOKEN_REUSED`：nonce 已使用；
- `SOURCE_MISMATCH`：render 源码与 grant 的 `source_sha256` 不符；
- `NETLIST_MISMATCH`：simulate 网表与 grant 的 `netlist_sha256` 不符；
- `RUNNER_REQUEST_INVALID`：未知 op、字段/大小/分析类型不合法、畸形 JSON；
- `RUNNER_BACKEND_FAILED`：bwrap/后端不可用、执行失败/超时、产物缺失/超限/类型不符。

错误消息不回显 token 或 secret；后端执行失败时可能包含后端 stderr 的最后几行，客户端会做长度和控制字符过滤。

## 执行边界

- 只接受固定的 backend 分支和固定 argv，请求中的 command/cwd/env/args 等字段一律拒绝。
- 每次执行在新建的临时目录中写入 `diagram.tex` / `diagram.py` / `run.cir`，随后用
  bubblewrap 绑定到 `/work`，使用 `--unshare-net`、`--unshare-pid`、`--cap-drop ALL`、
  `--clearenv`、`--die-with-parent` 等；不绑定用户主目录或仓库根目录。
- 超时同时由请求级定时器与子进程 SIGKILL 强制执行；客户端断开或 runner 关闭会中止
  正在执行的请求。
- 产物通过 `O_NOFOLLOW` 打开，拒绝符号链接、多硬链接、非普通文件、空文件、超过
  8 MiB 的文件；render 产物必须是合法 UTF-8、包含 `<svg` 根、且不含 script/javascript。
- simulate 只接受 `analysis:"op"`；输出信号数量、命名、有限数值和样本数都校验。
- 输入上限：render 源码 1,000,000 UTF-8 bytes；simulate 网表 64 KiB；请求行 2 MiB；
  超时 100–120,000 ms；产物 8 MiB。

## 测试

```bash
vp exec node --test tests/runner
```

测试全部使用注入的假执行器或临时文件，不依赖 TeX、Schemdraw、ngspice。真实 bwrap
用例在 bwrap 不可用/不能创建命名空间时自动跳过。覆盖：token 有效/过期/篡改/重放/
hash 不符、render/simulate 字段集隔离、未知 op 与控制字段拒绝、超大输入/产物、
NDJSON 分片与多行批处理、客户端断开取消、bwrap 缺失失败关闭、符号链接/硬链接/
非普通产物拒绝、ping、CLI 配置拒绝与 socket 权限。

## 未覆盖/限制

- 没有 TLS/对端认证；安全边界是 `0600` Unix socket 的文件权限、socket 父目录的属主/权限（默认 0700，显式目录不得 group/other 可写）与共享 secret。
- nonce 表不持久化：runner 重启后旧 grant 在 TTL 内理论上可再次使用。TTL 上限 10 分钟。
- 单连接串行、全进程最多 16 个连接；没有跨进程后端并发调度。
- 未对真实 TeX/Schemdraw/ngspice 的产物做端到端测试；生产环境需自行确认后端版本与
  字体/宏包完整。
- 这不是 DSH Host 受信 runner；插件侧 `confirm_execution`、grant 签发与客户端确认
  弹窗由其他工作包实现。
