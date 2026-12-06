# 可选执行设置：当前候选的隔离安装复核（2026-12-06）

在临时 `DSH_HOME` 安装当前工作树候选，验证新增设置进入已安装的 profile schema 与 Client bundle；**未启动工作台**，不接触真实 profile。

```sh
W=$(mktemp -d)
node scripts/install-plugin.mjs --profile verify-exec \
  --dsh-home "$W/home" --artifacts "$W/artifacts" --json
DSH_HOME="$W/home" dsh --profile verify-exec --dump-config-schema
```

| 检查                | 结果                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------- |
| 安装回执 `verified` | true；五项检查全 pass                                                                        |
| 归档                | **[462,039 字节](install-result.json)**，SHA-256 `7dbce96f…`（比上一候选新增执行模块与设置） |
| 已安装 schema       | 含 `allowBackendExecution`，默认 `false`（[schema-setting.json](schema-setting.json)）       |
| 已安装 Client       | 含开关与风险提示字符串；SHA-256 `216ca630…`                                                  |

边界：profile 级安装，**不是**工作台加载、真实 Reader、Host runner 或发布许可；临时目录在清理后不可复用。
