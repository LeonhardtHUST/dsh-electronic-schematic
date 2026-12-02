# 子智能体模型路由名录

快照日期：2026-12-02（Asia/Shanghai）。范围：本次 DSH 会话的子智能体模型授权和 `default` 档位、`normal` 风险的角色预检。此表是只读快照，不作为运行时配置，也不代表其他会话的授权。

## 可显式选用的模型

| Provider / Model ID                   | 显示名称                 | 可选推理强度                                    |
| ------------------------------------- | ------------------------ | ----------------------------------------------- |
| `openai-codex/gpt-6.1-terra`          | GPT-6.1 Terra            | `low`、`medium`（默认）、`high`、`xhigh`、`max` |
| `openai-codex/gpt-6.2-sol`            | GPT-6.2 Sol              | `low`、`medium`（默认）、`high`、`xhigh`、`max` |
| `dsh-opencode-go/deepseek-v4.1-flash` | DeepSeek V4.1 Flash 1017 | `low`、`high`、`max`（查询未标注默认值）        |

来源：`list_subagent_models`，逐 provider / model 查询。列入模型目录不等于角色已绑定该模型，也不证明图片输入能力。

## 当前角色路由

| 角色        | Provider / Model ID                   | 推理强度 | 预检 |
| ----------- | ------------------------------------- | -------- | ---- |
| `scout`     | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |
| `builder`   | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |
| `architect` | `openai-codex/gpt-6.2-sol`            | `high`   | 通过 |
| `reviewer`  | `dsh-opencode-go/deepseek-v4.1-flash` | `high`   | 通过 |

来源：`team_routes`，使用当前档位逐角色查询。`architect` 本次已解析为 `gpt-6.2-sol`；此前被 Host 拒绝的 `gpt-6.1-sol` 不再是该角色的当前路由。本次仅预检，未派发子智能体；实际派发前按当前会话、角色和风险重新预检。

本名录不替代原理图插件的 [Reader 路由设计](ARCHITECTURE.md#模型路由)：插件仍读取 DSH 的实时模型目录并核对模型能力与会话授权，不从本文读取候选模型。
