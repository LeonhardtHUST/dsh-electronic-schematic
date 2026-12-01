# 图元记录复核（第四轮）：AND / SPST / 直流电流源

范围：只核 `docs/standards-audit/glyph-records.yaml` 的 3 条；只读，未改 YAML/代码/PDF。页码口径＝`/tmp/standards-text/*.txt` 的 `===== PAGE n =====`（PDF 页序，1-based），与记录既有口径一致。

命令：`awk '/^===== PAGE/{p=$3}{print p"\t"NR"\t"$0}' <分册>` 定位符号号/注释号；`node` 解析 YAML 并调用 `src/render/audit-records.js`；`vp exec node --test tests/render/{glyph-records,glyph-record-count,audit-records}.test.js` → 10/10 通过。

## 1 逐条核对

| 记录                                  | 页码实测                                                                                                                                                                                                            | 原文与措辞                                                                                                                                                                                                            | 可读成「符合标准」                                                                                                                                                  | 结论                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| logic.and.rectangular                 | `S01567` 条目在 PAGE 54、形状类别「字符,矩形」/应用注释/备注在 PAGE 55；`应用注释 A00269` 正文起 PAGE 165，**§4.1/§4.6 在 PAGE 166**；`A00270` 在 PAGE 167（「框架的长宽比是任意的。应用于:S01463,S01464,S01465」） | 无「须」；「需补画 I/O 线」＝原文「要求补加输入线和输出线」；「默认左入右出、为布局可镜像」＝§4.6 原文；「轮廓」为 IEC §4.1 英文 outline（GB/T 作「框」）                                                             | 否：`reviewer`/`license` 均 pending、`runtime_release: false`、`auditedGlyphs('logic_basic.and')` 实测 false；仓内三条 id 与 verified/released/approved/合规 无共现 | **需修正**：`normative` 页码标签 |
| switch.spst.blade                     | `S00227` 全条目在 PAGE 10（名称「动合触点一般符号;开关一般符号」、形状类别「直线」、应用注释 A00061）；`A00061` 正文在 PAGE 75                                                                                      | 无「须」；「12-17A/29 等旧编号」与 IEC 快照 A00061 所列 12-17A-01/02、12-29-09/11、13-17-01/02 一致；「未规定刀片角度或端子圆点」成立；notes 引 4728.1 §4.6（PAGE 7「一般来说元件符号上不必加端子、电刷等符号」）成立 | 否：`auditedGlyphs('switch_control.spst')` 实测 false；render 另标「no standards mapping or compliance claim」                                                      | **可签署**                       |
| energy.dc-current-source.circle-arrow | GB/T 4728.2 PAGE 61（`S00205`「理想电流源」、形状类别「圆,直线」、应用注释 A00054）；IEC 快照 PAGE 193（Ideal current source / Circles, Lines / A00054）；`A00054` 正文 PAGE 76（IEC 快照 PAGE 1666）               | 无「须」；「根据 IEC 60375，补充的说明可附加在 S00205–S00207 上」＝原文（含「应用于:S00205,S00206,S00207」）；「该注未限定为方向或极性」成立                                                                          | 否：同前；render 标「generic-unregistered … no standards mapping or compliance claim」                                                                              | **可签署**                       |

## 2 需修正字段

1. `logic.and.rectangular.normative`（阻塞）：现写「A00269 §4.1/§4.6（PAGE 165 起）」。实测 §4.1/§4.6 起于 **PAGE 166**，PAGE 165 只到 A00269 §3.3（PAGE 165 起只是 `应用注释 A00269` 的正文起点）。建议改为「A00269 §4.1/§4.6（GB/T 4728.12 PAGE 166；A00269 正文自 PAGE 165 起）……」。其余内容（需/默认/可镜像/A00270 限 S01463–S01465）与原文一致，不需改。

## 3 非阻塞建议与限制

- `switch.spst.blade.our_element` 是散文「开关预览（…SPST 候选）」，实测 `auditRecordIds('switch_control.spst')` 返回 `null`：签署也不会进入报告 `audit_records` 或类型放行。若只作证据，notes 宜注明「不参与类型登记」；若要参与，改为 `switch_control.spst` 并同步 `tests/render/glyph-records.test.js` 覆盖清单。
- 该条可在 `normative` 补「A00061 正文 PAGE 75」；勿引 round3 自查的「PAGE 7」——PAGE 7 只是前序条目的「应用注释:A00061」属性行，实测正文在 PAGE 75。
- 图形层（第 54 页体内 `&`、刀片角度、箭头指向）本轮未重比原图；IEC 60375 约定不在本机。本报告只证字段与文本层一致，不构成图形等同或符合标准结论。

统计：可签署 2、需修正 1、无法核对 0。
