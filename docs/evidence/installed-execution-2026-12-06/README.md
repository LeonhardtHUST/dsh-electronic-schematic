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

## agent.ts 真实工作台可视化（2026-12-07）

经用户授权，把当前 tarball 装入 `agent.ts.leonhardt.tech` 所用 DSH 容器（Incus `dsh`，profile `web`），备份原 `package.json`／`pnpm-lock.yaml` 为 `.bak-20261207`，安装并重启 `dsh.service`。随后用 ego 打开该实例，在侧栏点击 **Schematic workbench**、展开 **Advanced settings**，实际看到：

- **Host settings** 区域；
- 复选框 **Allow backend execution (LaTeX / Python / ngspice)**；
- 固定风险提示（红色文字，说明 LaTeX/Python/ngspice 属于任意代码执行）。

截图：[host-settings-warning.png](host-settings-warning.png)（1137×120，SHA-256 `7da7c921…`）。页面显示 `Persistence: not loaded · read-only (no config editor)`，因为没有选中会话；本截图只证明 UI 文案与控件存在，不证明保存或执行。

边界：修改的是用户明确授权的实例；安装包为当前工作树 tarball（88 成员）。未在该实例创建会话、未切换开关、未执行后端。
