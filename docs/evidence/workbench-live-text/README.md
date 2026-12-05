# 已认证的 DSH 工作台：结构化文本到图与下载

2026-11-30 在现有 WSL DSH Web（rc.5）由用户在代理浏览器完成本地认证；未改 profile、未安装或重启。随后从工作区打开空白测试会话，核对工作台选择的会话 ID 与空白会话匹配，没有使用正在运行的会话。实际工作台显示结构化文本制图入口；由于未读取运行中包摘要，本次只绑定可观察行为与产物，**不声称运行包就是隔离测试的候选 tarball**。

1. 打开工作台 **Draw from structured text**，填入[固定 RLC 文本](../../../tests/fixtures/rlc-series-parallel.txt)，选择 **SVG + CircuiTikZ source (.tex)**，点击 **Preview text circuit**。真实页面返回 `Action completed`，内置 SVG 成功解码为 760×741；预览时 IR 编辑器仍为空。
2. 实际点击 **Download source** 和 **Download generated IR**。下载文件与本地固定文本路径的候选 TeX 和序列化 IR **逐字节一致**。手录分组交叉核对为 8 个端子、3 个网络、1 个参考地；拓扑指纹为 `aa9f3d33f00b818c3765bcf384bb26564817774a403a2c08364b7a2a120dd883`。
3. 点击 **Use generated IR** 后，IR 才进入空白编辑器。随后点击 **Validate**，实际 Host 回复 `valid: true`、无错误，`safe_for_full_netlist: true`，拓扑指纹不变。

| 证据                                                                                       |   字节 | SHA-256                                                            |
| ------------------------------------------------------------------------------------------ | -----: | ------------------------------------------------------------------ |
| [浏览器预览截图](preview.png)（仅图面）                                                    | 13,473 | `c027781f88e3134d8d9408ff35ae43fdd7a10972706c016cc7920729e384b9e0` |
| [实际下载的 IR](downloaded-ir.txt)（原名 `schematic.ir.json`，仅换扩展名保留原始下载字节） |  1,279 | `561aa7dfefe03a20375a10d51a079044124523d17bfd31017417918a81a16595` |
| [实际下载的 TeX 源](schematic.tex)                                                         |    892 | `a8c8f9c22c581d073eb53ca82d05cfee46680925ea2ea65be869ff4fa51dfaac` |

## 补充实测：Schemdraw 源与非空编辑器保护

在同一专用会话用同一 RLC 文本改选 **SVG + Schemdraw source (.py)**，实际下载 [1,344 字节的源码](schematic.py.txt)（浏览器下载名 `schematic.py`，归档仅改扩展名），SHA-256 `d191822bee29b70ea115f80306b69c48b75eb3d2b6f2ab9afe1056919a10fdf1`。回执为 `format: py`、`source_execution: not-executed`，拓扑指纹与 TeX 相同。按钮只提供预览、IR 与源码，不提供已执行产物。

此时编辑器里保留[历史照片的临时测试稿](../workbench-live-photo-archive/README.md)。首次点击 **Replace editor IR** 只出现二次确认，随后取消；取消后旧稿字节摘要不变。修改文本清除已成功结果；追加第二份格式头和无效参考网声明后提交，真实 Host 返回 `PASSIVE_TEXT_UNSUPPORTED`，无预览、下载或采用按钮，旧稿仍不变。未实际完成非空稿替换；正向采用只在上面的空编辑器中执行。

```sh
vp exec node --test scripts/verify-live-text-evidence.test.mjs
```

[复验测试](../../../scripts/verify-live-text-evidence.test.mjs)锁定三份实际下载的字节，比较同一 IR 生成的两种源码，并单独核对 8 个端子的分组与参考网。Schemdraw 仍与归档逐字节一致；当前 CircuiTikZ 仅允许 [V1 的独立极性注记](../rlc-backends/README.md#电压源极性标记的后端差异) 替换历史相对定位，其他行须与下载原件一致。这是本地源码重放，不是当前版本的实际工作台下载。测试不重新访问浏览器或运行外部渲染器；有意修改渲染模板时，应独立复验两种下载，不直接替换历史回执。

范围：真实浏览器与 Host、结构化文本、内置 SVG，以及两种**未执行**源码。不包含自然语言请求、同一次真图 Reader 与人工复核、新版 Token 对照、外部渲染或求解器运行。
