# Changelog

本文件记录 workloom 各版本的主要变更。格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/spec/v2.0.0.html)。

## [Unreleased]

### Added

- 新增 `workloom_task_delete` 与 `workloom_task_batch_delete` 删除工具：只永久删除未开始（status=planning 且 stage 为 aligning/planning）、无子任务、无关联 worktree 的 planning 任务；删除不进回收站、不可恢复，不提供 `force`。删除成功后清理所有指向该任务的会话指针，删除带 `parent` 的子任务时同步移除父 children 中的路径。批量整批预校验，重复路径、批内父子冲突、非法路径或状态在写入前拒绝并返回带 `taskPaths[index]` 的错误；运行时失败按 deleted/failures 如实回执，不承诺跨目录回滚。归档区与其他越界路径一律拒绝。
- 归档新增 `parent-archive-forbidden` 硬守卫：`parent` 非空的任何阶段任务都不能直接归档，`force` 不可绕过，只能通过父任务级联归档；父级联不调用子任务归档入口，顶层任务与普通父容器仍按既有规则归档。
- 新增 `workloom_task_batch_update` 批量资料维护工具：仅开放 title、description、priority、assignee、notes、scope 六个资料字段，生命周期、关系、hooks 与确认字段禁止写入；整批预校验后才写入，任一项失败整批零写入并返回带 `updates[index]` 的错误；归档区只读，title 只改任务记录、不同步 prd.md 的 H1。
- 新增 `workloom_task_batch_create` 批量创建工具：用一组单任务参数一次创建多个 planning 任务；写入前校验整批，任一项非法都整批零写入并返回带 `tasks[index]` 的错误；`parent` 必须已存在，成功后保持当前活跃任务不变。
- 新增 `task.json.designConfirmation` 设计确认凭据，记录人工确认设计稿的时间、摘要、来源、自治度快照与设计版本；历史任务缺字段时读作 null，不迁移、不从旧 PRD 凭据反推。
- `workloom_task_align` 新增 `target=design`（review/confirm）：semi 设计任务先人工确认设计稿，再单独调用 `target=prd` 自动记录 PRD。

### Changed

- 新建任务的默认自治度改为 `semi`；历史任务沿用原值，不迁移既有确认记录与 autonomyLog。
- semi 档的 PRD 与 PLAN 内容确认改为自动记录；manual 仍保留两道人工内容确认，auto 全自动。
- semi 设计任务在 PRD 自动记录前必须已有同版人工设计确认；设计改版后旧确认失效，重新确认后才刷新 PRD，切到 auto 也继续比对版本，force 不可绕过。
- doctor 不再对 semi 任务报告缺失人工 PRD；新流程 semi 自动 PRD 缺设计确认、已有设计确认版本不一致时会给出诊断。
- 工具说明、工作流契约、对齐技能、评测与 README 中英文同步更新三档自治度语义。

## [1.1.2] - 2026-12-08

### Added

- 新增 `handoff` 三方技能：把当前对话整理成交接文档并写入系统临时目录，供新会话、新模型或同事接续；保留上游仅允许用户主动调用的设置。

### Changed

- README 新增“任务交接”章节，说明上下文快满、更换模型等场景的使用步骤、交接文档内容，以及它与 workloom 任务产物的边界。

## [1.1.1] - 2026-12-08

### Added

- 需求对齐新增通用提问准入评测，覆盖继承已有决策、排除实现细节和保留用户可观察规则。

### Fixed

- 需求对齐改为结果优先：先继承父 PRD 和已确认决策，只问会改变用户可观察行为、范围、外部承诺或不可逆成本的问题；时间常量、随机算法、数据结构、API 形式和测试命名等实现细节由 Developer 决定。
- 工作流提问规范同步要求先应用已有决策，并在问题中说明不同选项的可观察影响。

## [1.1.0] - 2026-12-04

本次发版更正版本号语义。上一版 1.0.3 以 patch 号发布了整套 ui-designer 新功能；1.1.0 的包内代码与 1.0.3 相同，没有新增或删除功能。下列条目把这套功能与修复正式归到 minor 版本。

### Added

- 新增第六执行角色 `ui-designer`：基于本地 OpenPencil SDK 在任务目录生成可编辑的 `.fig` 设计稿及其派生产物，文字需求对齐收敛后、PRD 确认之前产出设计，PRD 正文与设计预览在同一次确认里合并提交，Frontend Developer 与 Checker 按同一设计版本交接。
- 新增 `workloom_design` 工具，提供 create/revise/adopt/export/inspect 五种动作，按角色强制校验调用权限；UI Designer 仅可写 `design/authoring/`，稳定产物由工具物化。
- 设计产物采用不可变版本快照与单一 manifest 原子指针，PRD/PLAN/check 三类确认凭据按设计版本盖章，新增不可 force 的设计版本硬守卫。
- CASE 与 CASE Result 模板升级 v2，记录设计基线、画面映射、Runner 选择理由与真实运行证据，兼容历史 v1 数据，运行环境由 Checker 按项目选择，不强制浏览器。
- 新增 `workloom-openpencil` 技能与本地设计流程文档，README 中英文同步更新。

### Changed

- README 中英文同步调整 ui-designer 说明：两张表格把该角色移到首位，建议模型改为旗舰多模态模型，职责只保留「产出设计稿」；修正设计环节的时序表述，流程图补上派发设计与产出设计稿的节点，提示词注入表补上 `ui-designer.md`；删除「三个关键机制」一节，把「设计产物、CASE v2 与人工验收」重写为「设计产物」，说明用 OpenPencil 本地生成设计稿以及用官方桌面端查看设计稿。

### Fixed

- 设计确认态校验接入 PRD review 与 confirm，required/existing 任务在无设计产物时正确拒绝；设计版本守卫在 manifest 缺失时按草稿声明拦截。
- 生产设计工具按任务本地字体供给，缺失时报 `FONT_MISSING`；修复 `getNode` 读取不存在的 `characters` 字段导致的 inspect 文本丢失，改读 `node.text`。
- 归档核验在 rebase 合并后改动行重算为空导致无法归档的问题，改为读取 CASE 执行时已存入 coverage/changed-lines.json 的真实改动行。
- 补全 planReview 非法边错误文案缺失的 `clean→revising` 边。

## [1.0.3] - 2026-12-04

### Added

- 新增第六执行角色 `ui-designer`：基于本地 OpenPencil SDK 在任务目录生成可编辑的 `.fig` 设计稿及其派生产物，PRD 与设计稿在一次确认中合并提交，Frontend Developer 与 Checker 按同一设计版本交接。
- 新增 `workloom_design` 工具，提供 create/revise/adopt/export/inspect 五种动作，按角色强制校验调用权限；UI Designer 仅可写 `design/authoring/`，稳定产物由工具物化。
- 设计产物采用不可变版本快照与单一 manifest 原子指针，PRD/PLAN/check 三类确认凭据按设计版本盖章，新增不可 force 的设计版本硬守卫。
- CASE 与 CASE Result 模板升级 v2，记录设计基线、画面映射、Runner 选择理由与真实运行证据，兼容历史 v1 数据，运行环境由 Checker 按项目选择，不强制浏览器。
- 新增 `workloom-openpencil` 技能与本地设计流程文档，README 中英文同步更新。

### Fixed

- 设计确认态校验接入 PRD review 与 confirm，required/existing 任务在无设计产物时正确拒绝；设计版本守卫在 manifest 缺失时按草稿声明拦截。
- 生产设计工具按任务本地字体供给，缺失时报 `FONT_MISSING`；修复 `getNode` 读取不存在的 `characters` 字段导致的 inspect 文本丢失，改读 `node.text`。
- 归档核验在 rebase 合并后改动行重算为空导致无法归档的问题，改为读取 CASE 执行时已存入 coverage/changed-lines.json 的真实改动行。
- 补全 planReview 非法边错误文案缺失的 `clean→revising` 边。

## [1.0.2] - 2026-12-01

### Added

- DSH 插件管理页支持 Workloom 中英文名称、功能简介和专属图标，并补充初始化入口。
- 新增 mise 工具版本配置，固定 Node.js 26 和 pnpm 9。

### Fixed

- 统一 Git worktree 的真实路径比较，兼容 macOS 临时目录与符号链接项目根。

## [1.0.1] - 2026-11-27

### Added

- 根目录的 README.md 与 README.en.md 随 `@workloom-ai/dsh-workloom` 一起发布。
- 两个包声明仓库地址、包路径、作者、主页与问题反馈地址。

### Changed

- README 的「前置条件」改为「安装插件」，写清 DSH 命令行与界面两种安装方式。
- npm-publish skill 补记首次发布时 npm registry 的 0.0.0-stage 占位阶段。

## [1.0.0] - 2026-11-27

首个正式版本。workloom 以 `@workloom-ai/core` 与 `@workloom-ai/dsh-workloom` 两个包发布，均可从 npm 安装。

### Added

- 任务工作流：三模式（standard、light、parent）状态机、需求对齐与两道内容确认、CASE 设计与执行、覆盖率门禁。
- 角色体系：五类执行角色、失败转移与同类并发轮换，派发链路与工具白名单管控。
- worktree：任务级隔离、setup 依赖准备、rebase 与 merge 清理模式、级联归档。
- 工具与 skill：config 编辑、存量迁移、需求对齐、会话收尾、npm 发版等仓库级 skill。
- 注入机制：纯指针化注入，prd、plan、case 以路径指针下发，控制上下文体积。
- 覆盖率：工具配置驱动、任务增量覆盖率门禁与采集脚本。
- npm 发布：push `v*` tag 自动构建、校验并发布两个包，同时生成 GitHub Release。

### Changed

- 插件适配 DSH 0.2.2-rc.2，子代理启动参数改为扁平结构。
- 中文撰写规范与提问模板统一，README 改为中英双语角色视角。

### Fixed

- 变更行提取补 `maxBuffer`，避免容器级大 diff 触发 ENOBUFS。
- 归档合入核验对缺失基线分支给出修复指引，不再透传 git 原始错误。
