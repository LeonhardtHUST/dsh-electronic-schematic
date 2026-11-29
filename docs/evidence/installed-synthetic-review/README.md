# rc.5 隔离安装：合成识图、修订与重绘

本次固定候选源码 `e6d6dd902f543e2f5c5d2a0bf094b4678c24b5e2`；Linux/WSL2、Node `26.13.1`、Vite+ CLI `1.8.0`（项目 `1.6.0`）、DSH `0.2.2-rc.5`。从该提交的 `git archive` 在新临时目录构建。离线全新依赖安装因缺少开发依赖 `argue-cli@3.2.1` 的缓存快照失败；改用此前已用于回归的本机依赖树，先确认仓库清单和锁文件字节均相同。本次不证明全新离线依赖安装可用。

- 归档 `dsh-electronic-schematic-0.1.0.tgz`：154,527 字节，76 个成员，SHA-256 `bbdf95bd03058cdfd3bb8a8fc919cfbdf42c83caf282dd9667a45039434bed7a`。本机临时副本 `/tmp/schematic-release-r29.4TACbW/archives/dsh-electronic-schematic-0.1.0.tgz`。无测试、验收交付目录或私有证据目录；仍含产品自带的示例 IR。
- 在新 `DSH_HOME` 的 `schematic-release-probe` profile 经官方 `dsh plugin add` 安装；`--from` 的四项检查通过，内置 Client 摘要对照按设计跳过。另行逐字节对照了归档、Git 导出的构建树及安装后的 Host 关键文件和 Client；安装后 Client SHA-256 `92e3c284c0302dd12985988f670418969dfcaa56be1d6e799413afc2dea6f9ca`。
- 运行 [原生探针](../../../scripts/probe-dsh-agent-loop.mjs) 的 `--native-reader --installed-from <临时 profile 绝对路径>`；[探针摘要输出](probe.json)（仅改排版） 中 `host_entry` 为 `isolated-profile-installed-package`，有十次配对命令。固定合成 PNG 的宿主附件字节一致，原生 Spawn 由假适配器返回预设 IR。预览仍是 `x1` 待定、网表拒绝；在同一 IR 上，修改草稿后使用旧校验状态得到 `IR_HASH_MISMATCH`，随后带合成说明的人工复核请求使修订 0→1。只改变指定决议及审计字段，端子、观测线迹及来源不变。Default SVG 重绘标为 `disconnected`；IR 仍 `provisional`，网表仍拒绝。另保留伪造人工复核拒绝、子作业取消注销和 23 个合成输出 Token 的检查。
- 官方 `dsh plugin remove` 成功，安装路径不再存在。卸载前后的恢复核验以**安装前**与**卸载后**两份 `--dump-config` 逐字节比较，二者 SHA-256 均为 `eb87c329f8dfbeff22153996bcedcb3a6afac5b7a7b1161f8168aa866c11504a`。

未启动 Web 服务器、未使用用户 profile、未加载浏览器页面、未发真实模型请求。合成确认只测试修订契约，不是人工像素判读，不改变真实照片闭环、T16 或后端执行验收结论。
