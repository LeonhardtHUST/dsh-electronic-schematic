# IR v1 兼容与修订契约

当前P0语义继续使用原始 `schematic-ir/1.0` Schema，不重命名字段。入口位于 [ir-lifecycle.js](../src/core/ir-lifecycle.js)。未知源版本或迁移目标返回 `IR_VERSION_UNSUPPORTED`；没有规范定义的旧版本不会猜测转换。

## 接口

| API                                   | 行为                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `inspectIRVersion(ir)`                | JSON安全检查后识别唯一受支持版本                                                                                              |
| `validateIRLifecycle(ir)`             | 原Schema、拓扑/引用检查；每个ambiguous交点必须关联uncertainty target（id、crossings.id或observations.crossings.id）           |
| `migrateIR(ir, {targetVersion})`      | 目前仅v1→v1 identity深拷贝；返回冻结IR和版本receipt，不丢弃扩展字段                                                           |
| `canonicalIR(ir)` / `hashIR(ir)`      | 对object key排序的JSON和SHA-256；数组仍保留文档原顺序，拒绝非JSON/原型键                                                      |
| `topologyFingerprint(ir)`             | 带标签电气IR规范化hash，组件/wire/crossing顺序不影响；保留net ID、端子、power/VREF role、scope/labels；忽略输出请求和图形坐标 |
| `createIRRevision(ir)`                | 创建revision=0、hash、冻结IR和空history                                                                                       |
| `applyRenderRevision(state, request)` | expectedRevision+expectedHash匹配后，仅白名单修改preset/backend/crossing_compatibility；验证后返回新revision和追加审计history |

渲染修订须有非空audit note，不能改观察、电气连接或read_status。历史crossing显示仅可用于Custom/Legacy。API目前没有持久化、Host/UI入口或自动人工确认；仍不能把自报verified当用户验证。

## 证据与边界

- fingerprint不是图同构算法，不允许net ID重命名后声称相同；也不是对渲染文件再解析得到的几何网络证明。
- hash用于完整性与过期版本比较，不是签名或访问控制；调用者必须通过Host权限管理真实存储和用户确认。
- unknown扩展字段继续保存在IR，fingerprint按已知语义投影并保守保留组件/net额外属性。新增字段需声明属于电气语义还是纯呈现，再补回归。
- 修改真实crossing resolution必须记录独立用户证据、不覆盖原dot/bridge；这一流程与冲突解决UI尚未实现，不能绕过现有证据校验器。
- Renderer/Host validate/netlist/Reader已复用生命周期检查；错误或未关联uncertainty不返回可接受的成功IR。

验证：`vp exec node --test tests/core/ir-lifecycle.test.js tests/host/host.test.js tests/render/*.test.js`。
