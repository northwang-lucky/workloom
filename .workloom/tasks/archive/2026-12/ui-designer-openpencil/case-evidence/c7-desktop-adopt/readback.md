# C7 桌面编辑读回验证记录

- 源文件：SDK 生成 `desktop-verify/ui.fig`（Node 26，@open-pencil/core 0.17.0）。
- 桌面操作：OpenPencil 桌面应用打开，编辑 Badge 文本「待编辑」→「已编辑」，Cmd+S 保存。
- 保存路径边界：`.workloom` 隐藏目录保存被拒（forbidden path，桌面 fs scope 限制），改用 `~/Desktop/openpencil-verify/ui.fig` 保存成功。
- 读回：Node SDK `io.readDocument` + `populateAllFigPages` 读取桌面保存的 .fig，文本节点 Title/Body/BadgeText 完整，BadgeText 内容为「状态 Status: 已编辑」。
- 截图：open-edit-save.webp（含打开画布、图层结构、编辑后状态）。
