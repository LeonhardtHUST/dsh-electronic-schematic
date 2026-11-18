# dsh-schematic 交付开发包（PRD v1.0 + v0.4 原型）

本包包含截至 2026-11-18 的产品讨论凝练成果。它是**开发输入**，不是已实现的 DSH 插件。真实 Host 插件、视觉模型识读、完整的双后端绘图及 ngspice 执行仍需开发。

## 推荐阅读顺序
1. `AGENT-HANDOFF.md`：执行说明与硬约束。
2. `DSH-Schematic-PRD.md`：完整产品方案书与技术验收契约；`DSH-Schematic-PRD.docx` 为人工审阅版。
3. `acceptance.yaml`：T01–T18 的机器友好验收场景；初始状态均为未实现，执行后逐项记录。
4. `prototype-v0.4/README.md`：已有可复用的离线原型及其能力边界。
5. `prototype-v0.4/prompts/`：Reader system/task instructions 与可选 Subagent Prompt Set。
6. `prototype-v0.4/registry/`、`schema/`、`src/`、`tests/`：版本基线和实现参考。

## 原型复核
本次将 `prototype-v0.4/` 重新执行 68 项离线单元测试，全部通过。该结果只验证现有局部解析器和配置逻辑。

```bash
cd prototype-v0.4
python -m pip install PyYAML jsonschema
python -m unittest discover -s tests -v
```

## 版本优先级
产品范围/验收以 PRD v1.0 为准；v0.4 源代码和 Prompt 是技术参考，冲突之处应以 PRD 的明确用户决策为准。任何受宿主版本/标准授权限制的特性应保留清晰状态和 E2E 证据。
