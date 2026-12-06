# 当前候选的隔离 profile 安装（2026-12-06）

用户批准后，用一键脚本把**当前工作树构建的候选包**安装到一个临时 `DSH_HOME`，不接触任何真实 profile。

## 命令与结果

```sh
W=$(mktemp -d)
node scripts/install-plugin.mjs --profile verify-install \
  --dsh-home "$W/home" --artifacts "$W/artifacts" --json
```

| 检查                                                      | 结果 |
| --------------------------------------------------------- | ---- |
| profile 清单可读                                          | pass |
| `dependencies["dsh-electronic-schematic"]` 指向归档       | pass |
| `dsh.profile.bundles` 含本插件                            | pass |
| `--dump-config` 组合树含 `- id: dsh-electronic-schematic` | pass |
| 安装后的 `dist/client.js` 与本地构建同摘要 `e8777982…`    | pass |

- 归档：`dsh-electronic-schematic-0.1.0-65a523c893f1.tgz`，**458,540 字节**，SHA-256 `65a523c8…`；
- profile：`verify-install`，依赖规格为临时归档的 `file:` 路径；
- 脚本退出码 `0`，`verified: true`，`restart_required: true`。

原始回执见 [`install-result.json`](install-result.json)，profile 清单见 [`profile-package.json`](profile-package.json)，精简清单见 [`manifest.json`](manifest.json)。

## 边界

- 这是**安装**证据，不是工作台加载或 Reader 运行证据；脚本自身也声明需重启宿主。
- 临时 profile 位于 `/tmp`，未部署、未签名发布、未验证 Windows 桌面窗口内行为。
- 依赖规格是临时路径；移动或清理临时目录后该 profile 不可复用。
