# dsh-schematic · Delivery Agent 启动说明

**阅读顺序**：`DSH-Schematic-PRD.md`（完整产品规范）→ `acceptance.yaml`（测试契约）→ `prototype-v0.4/README.md` → `prototype-v0.4/docs/` → 现有 `schema/`、`src/`、`tests/`、`prompts/`。

## 任务

实现一款**实际可安装到 DeepSeek Harness 的电路原理图双向读写插件**，并在目标版本的 DSH 中执行端到端测试。产品方案书的第 0、3、4、5、6、7、8、9、12、13、15 节是不可削减的关键要求。

## 必须保留的产品决策

1. Default = `IEEE 91/91a logic + GB/T other symbols`；**只控制画图**。
2. 识图逐元件自动判断 IEEE/IEC/GB/T/混合/不明符号；绝不受 Default 影响。
3. 所有流程共享 Schematic IR。视觉证据与电气推断分离；不明交叉必须显式保留。
4. 三种交点处理约定，严格式跟随标准；Legacy/Custom 允许单独选画法。
5. 电源端省略独立配置；视觉隐藏不会删除网络；OC/OD 上拉和 VREF 分别处理。
6. 双绘图后端 CircuiTikZ + Schemdraw，产出机械代码与可渲染矢量图。
7. Reader 模型 follow-main / DSH Catalog / custom registered route，effort 按模型能力动态约束。
8. DSH 原生能力优先，常规对话零**重型**绘图上下文，Subagent 可选且默认关闭。
9. 输出网表和 ngspice 需经过验证与模型/激励门槛，失败时 fail closed。
10. 标准符合性区分 `verified`、`pending`，不得凭绘图库样式开关自称严格国标。

## 立即执行

1. 检测目标环境：DSH 版本/commit、插件 SDK、Node/Python、图像输入模型、LaTeX、ngspice、OS。
2. 运行现有 68 项离线测试，评估原型缺口和可移植性，建立 Git 项目与 CI。
3. 定义并冻结 IR v1 兼容接口和 schema migration；构建真实 DSH Host Plugin 骨架。
4. 优先实现：文本/结构化 IR → CircuiTikZ 或 Schemdraw → SVG；图片 → Reader → provisional IR → 交点复核 → 重绘。
5. 建立目标版本真实 E2E 测试，依次实现配置、动态装载、双后端、网表、仿真、可选 Subagent。

## 完成报告格式

- **Environment**：OS、DSH commit/tag、Python/Node、Renderer / ngspice 版本。
- **Feature Matrix**：按 PRD P0/P1/P2 逐项说明已实现 / 部分 / 未实现 / 阻断。
- **Acceptance Matrix**：`T01`–`T18` 逐项 `PASS / FAIL / NOT IMPLEMENTED / BLOCKED` + 文件路径、日志、命令。
- **Reproduction**：安装、运行、测试、重绘、图片识别、网表、仿真命令。
- **Risks**：标准版权与未核验图元、Host API 版本差异、用户数据提供商路由、能耗/Token。
- **Evidence**：只报告实际运行的测试与指标；不要把原型已有 68 个单测等同于集成完成。

**禁止项**：不在没有证据时“自动修复”图片电路的连接；不 silently fallback 到其他标准符号或视觉模型；不把所有读图图片发送到未经用户配置的提供商；不公开密钥；不将一张截图视作真实电路网络正确性的唯一验收依据。
