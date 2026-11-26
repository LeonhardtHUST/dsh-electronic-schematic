# Windows 宿主验收：安装、加载、工作台、卸载

本目录记录在 Windows 宿主机上对 DSH Desktop 自带运行时完成的真实宿主验收。Windows 与 WSL2 可互操作；Windows 侧使用 DSH Desktop `0.2.2-rc.5` 的 app.asar 内 CLI，不修改用户的 `desktop` profile。

## 环境

- Windows DSH Desktop：Electron `44.7.0`、内置 Node `v24.21.0`、DSH `0.2.2-rc.5`。
- Windows home：`C:\Users\<user>\.dsh`；测试 profile：`schematic-acceptance`（由 shipped web 模板创建）。
- 插件包：`dsh-electronic-schematic-0.1.0.tgz`，SHA-256 `4dd0a48433dde11d849518c29928d94bd94f49451cccc933a6d05fccb7ed2194`。
- 客户端：45,618 字节，SHA-256 `10e5731beda3968643a6492832e1ee22811032f69b01425b273e3c1fa48fd253`，与 Linux 构建一致。

## 过程

1. 在 Windows 上用 Desktop 自带 CLI 创建专用 profile：
   `DeepSeek Harness.exe <app.asar>/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js --profile schematic-acceptance --from-default-profile web --dump-config`
2. 从 tarball 安装（避免 workspace link 的 Linux node_modules 依赖问题）：
   `... plugin --profile schematic-acceptance add D:\...\dsh-electronic-schematic-0.1.0.tgz --ignore-scripts`
   安装后依赖为 `file:D:/...tgz`，`bundles` 含 `dsh-electronic-schematic`；pnpm 解析了 7 个依赖包。
3. 启动 Windows Web：
   `... --profile schematic-acceptance --no-open --host 172.18.224.1 --port 3201`
   WSL2 通过 `http://172.18.224.1:3201/` 访问；页面 DOM 显示：
   - `Schematic workbench` 侧栏入口；
   - `__DSH_BOOT__.entries` 含 `dsh-electronic-schematic`；
   - 工作台 `IR document` 面板与 `Ready` 状态。
     截图：[workbench.png](workbench.png)。
4. 停止实例，执行 `plugin --profile schematic-acceptance remove dsh-electronic-schematic`；profile 依赖清空，`bundles` 仅剩 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`。

## 边界

- 专用 profile 没有配置模型 provider，因此只验证安装、加载、工作台和卸载；没有发送命令、执行 Validate/Reader 或保存设置。
- 只测试 Windows Web 页面，未测试 Windows Desktop 窗口内的插件面板；未测试 Windows 上的渲染/ngspice 执行。
- 未修改用户 `desktop` profile，未保留测试服务；端口 3201 已停止。
