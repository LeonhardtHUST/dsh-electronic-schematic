# 第 86 轮 Windows 宿主验收检查点

2026-11-26。首次在真实 Windows 宿主机上完成 DSH Desktop 自带运行时的专用 profile 安装、加载、工作台与卸载。不改变 T01–T18 计数（仍为 18 项限定 PASS、0 BLOCKED）。

## 环境

- Windows DSH Desktop `0.2.2-rc.5`，Electron `44.7.0`，内置 Node `v24.21.0`；app.asar 内 CLI 可用 Electron-as-Node 直接运行。
- Windows home `C:\Users\<user>\.dsh`；专用 profile `schematic-acceptance`，由 shipped web 模板创建；未修改用户 `desktop` profile。
- 安装包 `dsh-electronic-schematic-0.1.0.tgz`，SHA-256 `4dd0a484…`；从 tarball 安装（不是 workspace link），pnpm 解析 7 个依赖。
- 已安装 Client 45,618 字节，SHA-256 `10e5731b…`，与 Linux 构建一致。

## 实测

- Windows CLI `--version` 返回 `0.2.2-rc.5`；`--dump-config` 含 `dsh-electronic-schematic`。
- 启动 `--profile schematic-acceptance --no-open --host 172.18.224.1 --port 3201` 后，WSL2 通过 `http://172.18.224.1:3201/` 访问；页面 DOM 含 `Schematic workbench`、`IR document`/`Ready`，`__DSH_BOOT__.entries` 含插件。
- 截图与字段见 [Windows 宿主证据](evidence/windows-host/README.md)。
- 卸载后依赖为空，bundles 仅 base/web-app；测试服务停止，用户 `desktop` profile 未改。

## 边界

- 专用 profile 未配置模型 provider；未发送 `/schematic` 命令、未执行 Validate/Reader/设置保存。
- 只验证 Windows Web 页面，不包含 Desktop 窗口内面板；未在 Windows 执行真实后端或 ngspice。
- 这些限制不影响安装/加载/卸载结论，但不能把 Windows 页面冒烟外推为完整 DoD。

## 回归

本轮只新增证据/文档；最近完整回归为 `vp run test` 891/891、`vp check` 249/121。工作树与提交以最终 Git 状态为准。
