# 真实 Reader 负例：text-only 模型

本目录保存一次使用真实目录中**不支持图像**的已注册模型调用 Reader 的结果。Host 在派发前返回明确错误，未创建 Reader 子代理；没有使用回退模型。

## 输入与调用

- 模型：`dsh-opencode-go` / `deepseek-v4-pro`，目录声明 `modalities=["text"]`，reasoning efforts `high`/`max`。
- 请求：聊天命令 `/schematic {"action":"reader","prompt":"Reject this request because the selected model cannot accept images.","options":{"config":{"provider":"dsh-opencode-go","model":"deepseek-v4-pro","reasoningEffort":"high"},"maxImages":1}}`，附带测试 PNG。
- 结果：`{"ok":false,"error":{"code":"ROUTE_ERROR","message":"Image capability not declared for dsh-opencode-go/deepseek-v4-pro"}}`。

## 观测与校验

- `dispatch.json`：命令 `run` seq 38 与 `done` seq 39 之间没有事件，`subagent_catalog_events=0`；没有 Reader 子代理、没有实际模型派发。
- `model.json` 是目录中该模型的投影，不是完整目录；`result.json` 是 Host 错误 envelope。
- [verify.json](verify.json) 复跑：`vp exec node docs/evidence/reader-unsupported-model/verify.mjs`。

## 边界

- 只验证一个 text-only 已注册模型；未验证用户配置的回退模型或其他 provider 的错误文案。
- 没有发送图片到该模型，也没有启动子代理；这是 fail-closed 证据，不是图像能力或质量测试。
- T12 仅按本样本升为限定 `PASS`。
