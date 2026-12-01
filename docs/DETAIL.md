# 电子原理图工作台

这个 bundle 为 DeepSeek Harness 提供一个由 `/schematic` 命令驱动的 IR 工作台。它把读取证据、语义拓扑、输出预设、电源显示和导出动作分开处理。

## 已实现

- JSON Schema 2020-12 IR 验证、导线拓扑和带作用域的网络标签检查。
- `dot_plain`、`dot_bridge`、`plain_bridge` 交叉约定的证据优先解释；无法确定的 X 交叉保留为 `ambiguous`。
- IEEE、IEC、GB/T 候选预设与自定义覆盖。预设只影响输出图元，不改变输入识别。
- 电源显示策略与语义电源网络分离。
- 受限 R/C/L/V/I SPICE 导出，只有 verified、author-confirmed 或 born-digital IR 可用；所有输入经过白名单校验。
- 有限 SVG、CircuiTikZ 和 Schemdraw 源码生成。图元均标记为候选，未作标准认证；生成源码不自动执行。
- Reader 可选调用 DSH 已注册图像模型和原生 Spawn，遵守 Session 路由策略，图片使用 DSH attachment admission。可选用受限 Agent Preset 让 Reader/角色子会话零工具，preset 缺失或未实际绑定时拒绝派发。
- Host 工具与 `/schematic` 命令共享 operation 层；Web 工作台通过已存在的 Remote command 通道调用 Host。

## 命令

```text
/schematic {"action":"status"}
/schematic {"action":"examples","options":{"name":"rc"}}
/schematic {"action":"validate","ir":{...}}
/schematic {"action":"render","ir":{...},"options":{"backend":"svg","preset":"default"}}
/schematic {"action":"netlist","ir":{...}}
```

结果均为 JSON envelope：`{"ok":true,"data":...}` 或 `{"ok":false,"error":{"code","message"}}`。

## 限制

视觉 Reader 不会把模型输出直接标成 verified，也不会自动合并模型提出的 IR。SPICE 不支持任意器件模型、控制语句或仿真运行。没有规范注册来源的当前源图元只按 `generic-unregistered` 候选处理，不能声称 GB/T、IEC 或 IEEE 合规。严格预设仍需逐符号审计。

## 安装

依赖、构建、提交校验和本地安装步骤见仓库根目录 [README.md](../README.md)。安装由 DSH Plugin Manager 执行，不要手工编辑 profile 配置。
