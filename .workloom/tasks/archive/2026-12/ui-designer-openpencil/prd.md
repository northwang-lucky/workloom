# 引入 UI Designer 与本地 OpenPencil 设计流程

## Context

workloom 当前通过 PRD 的七类 UI 要求约束前端展示，并要求相关任务派发 Frontend Developer。该流程只传递文字要求，不生成可查看、可编辑的设计稿。对于新页面、新布局、复杂组件和新视觉方案，Frontend Developer 仍需自行决定视觉效果，Checker 也缺少独立的设计依据。

现有 CASE 模板支持任意运行命令和证据，但没有统一记录设计版本、设计画面和实际运行环境。设计验收需要覆盖网页、APP、小程序、桌面客户端等不同目标，不能限定某一种运行工具。

## Goal

为 workloom 增加 `ui-designer` 执行器。对需要新视觉方案的任务，UI Designer 在 1.1 需求对齐中使用 OpenPencil SDK 生成可编辑的 `.fig` 及其派生产物，用户一次确认 PRD 与设计稿，再由 Frontend Developer 按稿开发、Checker 按稿验收。设计文件和设计工具不依赖第三方账户或在线设计服务，运行验收方式由 Checker 按目标平台选择。

## Scope

In scope:

- 新增 `ui-designer` 角色及其模型配置、上下文注入、写入范围和同会话修改规则。
- 在 1.1 内条件化生成和修改设计，将 PRD 与关键设计预览合并为同一次用户确认。
- 在 1.1 准备 `design.jsonl`，向 UI Designer 提供设计规范、现状调查和设计资源；深层技术研究及 implement/check 上下文仍沿用现有顺序。
- 使用 OpenPencil JavaScript SDK 创建、读取、修改、渲染和检查本地设计。
- 新增单一 `workloom_design` 工具及五种 action，按调用角色、任务、路径和阶段强制校验 action 权限。
- 在任务目录保存设计源文件、预览图、设计变量、交互说明和机器可读清单。
- 向 Frontend Developer 和 Checker 提供设计上下文及版本信息。
- 更新 CASE 与 CASE Result 模板，记录设计版本、设计画面映射、Checker 选择的运行工具和实际证据。
- 明确设计返工、失败处理、启动限制、核心路径 test-first 和任务归档规则。
- 验证 Node 22、中英文文本、本地字体和设计重新打开。

Non-goals:

- 第一期不验收 Figma 导入或往返兼容性。
- 不接入 OpenPencil CLI 作为运行时依赖，不接入 OpenPencil MCP、Vue SDK 或 CanvasKit 直接接口。
- 不在 DSH 页面嵌入设计编辑器。
- 不接入 OpenDesign、Vitra、Penpot、pen.dev 或 Figma 服务。
- 不生成 Figma 式原型连线，不把设计工具生成的代码直接写入产品源码。
- 不改变 workloom 现有模型提供方，不要求模型调用离线。
- 不新增专用浏览器工具，不把浏览器指定为所有项目的验收环境。

## Assumptions, Constraints and Dependencies

- OpenPencil 是第一期唯一设计引擎，所有 `@open-pencil/*` 依赖锁定同一版本并整体升级，首次设计使用时加载。
- OpenPencil 官方桌面应用是设计稿的默认查看和人工编辑工具；人工编辑后的 `.fig` 必须能被后续 SDK 流程读取。
- 正式任务执行只使用 OpenPencil SDK。CLI 仅用于开发诊断和人工排查。
- 设计生成与导出不得要求 OpenPencil、Figma 或其他设计服务账户。
- 官方应用的匿名遥测必须关闭；模型调用沿用项目现有网络与账户配置。
- 根项目当前 Node 基线为 `>=22.18.0`。已有 SDK 本机验证使用 Node 26.13.1，Node 22 兼容性由本任务复验。
- 设计所需字体和图片必须来自本地资源；字体差异需要显式检测和报告。
- 无论执行器是否位于任务 worktree，都通过主会话提供的绝对路径读取主任务目录中的同一份设计产物，不在 worktree 创建第二份设计源文件。
- 工作流 1.1 的步骤集合和顺序不变，仅扩充其中的条件化设计活动与内容检查。
- 真实运行环境由项目目标决定，可以是浏览器、模拟器、真机、小程序开发者工具、桌面运行时或项目已有的其他可执行环境。

## Requirements

### Role and applicability

- R1: workloom 必须新增 `ui-designer` 执行器，并为其提供独立的模型配置、角色说明、派发记录和同会话修改能力。
- R2: UI Designer 只能写任务设计目录及该目录内的生成脚本；现有代码、组件和设计系统只能读取。
- R3: 每个含 UI 展示要求的任务必须在需求对齐中显式确认 `required`、`existing` 或 `none`。`required` 用于仍存在视觉决策的新页面、新布局、复杂组件或新视觉方案；`existing` 必须记录覆盖全部视觉决策的已有设计来源；`none` 必须记录无需新设计的理由。运行时不根据任务标题自行推断设计方式。

### Local design production

- R4: UI Designer 必须通过 OpenPencil SDK 生成可编辑的 `.fig`，不得在正式流程中调用 OpenPencil CLI、连接桌面 MCP 或访问在线设计服务。
- R5: 每个 `required` 任务必须在 `.workloom/tasks/<task>/design/` 中保存 `ui.fig`、`manifest.json`、`design.md`、关键画面的 PNG、设计变量及所用本地资源。
- R6: `.fig` 是可编辑设计源文件；预览图、设计变量和清单必须能从同一设计版本重新生成。Design JSX 只作为生成记录或评审材料，不作为第二份独立设计源文件。
- R7: 设计稿必须覆盖 PRD 指定的页面、目标平台、画面尺寸和关键状态。`manifest.json` 必须记录画面标识、关联需求、节点标识、目标平台、尺寸、状态、预览路径和递增的设计版本号。

### Alignment and lifecycle

- R8: `required` 任务只有在目标、范围、页面、布局、视觉风格、状态和目标尺寸要求稳定后才能派发 UI Designer。设计反馈必须同步修正 PRD 或设计稿，直至二者一致。
- R9: PRD 内容检查必须把设计产物完整性和版本一致性纳入 `readyToConfirm`。用户在同一次确认中接受 PRD、关键设计预览和设计版本；不新增第三种固定内容确认记录。
- R10: 所有视觉修改必须继续原 UI Designer 会话并递增设计版本。PRD 确认后的可见修改必须刷新 PRD 与设计确认；PLAN 已确认时还必须暂停受影响的前端工作、更新 PLAN、重新经过 Judger 审阅和用户 PLAN 确认。用户主动提出的修改视为该次修改确认，系统发现的修改必须先由用户决定。只修复导出或补齐预览且不改变可见设计时保持设计版本且无需重新确认。
- R11: 设计引擎不可用、字体缺失、渲染失败或产物不完整时，PRD 确认或任务启动必须被拒绝并报告具体原因。用户可以修复后重试，也可以通过 PRD 变更显式改用 `existing` 或 `none`；系统不得自动退回文字需求开发，且必须保留最近一份完整设计。

### Design tool authorization

- R18: workloom 必须提供单一 `workloom_design` 工具，以 `create`、`revise`、`adopt`、`export`、`inspect` 五种动作覆盖设计生命周期。修改操作必须校验 `baseRevision`、串行写入并原子替换；返回结果只包含版本、路径、警告、错误和按需节点信息，不返回完整场景树或 base64 图片。
- R19: 工具执行入口必须按调用者身份、角色、任务、路径和阶段校验 action 权限，未识别身份一律拒绝。权限表如下，不能仅依赖提示词、schema 或工具可见性：

| action | UI Designer | Frontend Developer | Checker | 主会话 | 其他角色 |
| --- | --- | --- | --- | --- | --- |
| `create` | 允许 | 拒绝 | 拒绝 | 拒绝 | 拒绝 |
| `revise` | 允许 | 拒绝 | 拒绝 | 拒绝 | 拒绝 |
| `adopt` | 拒绝 | 拒绝 | 拒绝 | 允许 | 拒绝 |
| `export` | 允许 | 拒绝 | 拒绝 | 允许 | 拒绝 |
| `inspect` | 允许 | 允许 | 允许 | 允许 | 拒绝 |

- R20: UI Designer 默认只获得读取、搜索、图片查看、skill、受限 write/edit 和 `workloom_design`，默认移除 bash、任务管理和再次派发能力。write/edit 与设计工具写入均限定当前任务的 `design/`，防止通过 shell 或其他路径绕过纯 SDK 路线。
- R21: 设计版本检查必须扩展现有 execute/align/start/case/check/archive 工具，不新增平行的设计派发、确认或检查工具。

### Development and check handoff

- R12: Frontend Developer 必须读取设计清单、交互说明、相关预览图和设计变量，并可使用 `inspect` 查询局部图层；必须使用项目现有技术栈实现，设计导出代码只能作为参考，PLAN 引用的设计版本与已确认版本不一致时不得开始前端实现。
- R13: Checker 必须按同一设计版本检查关键画面、目标平台、画面尺寸、状态、交互和视觉差异，不能以整图像素完全相等作为唯一通过条件。
- R14: 设计歧义必须返回主会话处理。用户直接编辑 `.fig` 造成的版本变化必须由主会话通过 `adopt` 接收并完成设计审查和相应确认，再由 Frontend Developer 或 Checker 使用。

### CASE and runtime evidence

- R22: `case.md` 与 `case-result.md` 必须沿用现有 SR/C 体系，增加 Design Baseline、设计版本、设计画面映射、Checker 选择的 runner、运行目标、实际环境和证据，不新增独立 D 类用例。模板结构变化必须提升模板版本，并按现有初始化机制刷新项目模板副本。
- R23: 每个需要验收的设计画面至少由一个运行时 C 项覆盖。Checker 必须根据项目实际目标选择合适工具并记录选择理由、可重跑命令、运行目标和环境；浏览器只是可选 runner 之一，工具不得强制指定。
- R24: 视觉 C 项必须保存来自实际实现运行环境的截图或平台等效的可观察证据、执行退出码和运行报告。设计预览、静态代码检查或设计文件截图不能代替实现运行证据；目标环境不可用时应记为 blocked，不能记为通过。

### Reproducibility and retention

- R15: 设计生成必须报告缺失字体、字体替换、未支持特性和导出失败，不得将这些情况静默记为成功。
- R16: 设计环境必须固定 OpenPencil 与字体资源版本，在 Node 22 上通过固定样例，并在官方应用或 SDK 提供遥测开关时显式关闭遥测。
- R17: 任务归档必须保留设计源文件、派生产物和版本记录，归档后仍能使用 OpenPencil 打开设计源文件。

## Acceptance Criteria

核心路径采用 test-first。确认的测试边界为：执行器派发与同角色继续接口、`workloom_design` 的 action 授权与适配器公共接口、`workloom_task_align(action=review)`、`workloom_task_start`、`workloom_task_case`、`workloom_task_check` 以及现有 executor prompt 组装入口。测试只观察这些公共边界，不进入内部函数；桌面编辑和视觉效果使用固定样例人工验收。

- AC1（覆盖 R1、R2）: `ui-designer` 可被合法派发、获得自身配置并受写入范围限制，既有五角色行为保持不变。验证方法：在执行器公共边界先写失败测试，再实现并运行 `pnpm -r test`；越权写入夹具必须被拒绝。
- AC2（覆盖 R3）: 只有 `required` 触发设计活动，`existing`、`none` 和小修改任务沿用相应现有流程。验证方法：构造四类任务夹具并运行 `pnpm -r test`，核对设计方式来自需求对齐记录而非标题推断。
- AC3（覆盖 R4、R5、R6、R7）: 生成包含中英文、组件、桌面客户端尺寸、移动设备尺寸及空状态的完整固定样例。验证方法：先写适配器公共接口失败测试，再在不含 `openpencil` 的 PATH 下运行 `pnpm -r test`；随后用 SDK 读回 `.fig` 并校验清单中的文件、需求、节点、平台、尺寸、状态和版本引用。
- AC4（覆盖 R6、R17）: AC3 的 `.fig` 可编辑且人工修改可被 SDK 读取。验证方法：用 OpenPencil 桌面应用打开文件，修改一个文本图层并保存，再由主会话调用 `adopt`；预期修改可见、版本递增、派生产物更新。
- AC5（覆盖 R8、R9）: 完整样例才能同时确认 PRD 与设计。验证方法：对设计缺失、产物不完整、版本不一致、需求未稳定和完整样例分别调用 `workloom_task_align(action=review)` 并运行 `pnpm -r test`；前四者返回 `readyToConfirm: false` 及具体原因，完整样例返回 `true`，确认展示包含 PRD、关键预览和设计版本。
- AC6（覆盖 R10、R14）: 各类修改遵守版本递增、确认刷新、前端暂停和 PLAN 复审规则，纯导出修复不增加版本。验证方法：在临时任务中依次执行确认前修改、用户主动修改、系统发现修改、PLAN 已确认后的修改、纯导出修复和用户直接编辑 `.fig`，运行 `pnpm -r test` 并核对任务记录与工具结果。
- AC7（覆盖 R11）: 设计失败被明确阻止，最近完整设计保持不变，并支持重试或显式改变设计方式。验证方法：模拟引擎不可用、字体缺失、渲染失败和产物不完整，调用 PRD review 或 start 并运行 `pnpm -r test`；随后执行重试及经 PRD 变更改用 `existing` 或 `none` 三条路径。
- AC8（覆盖 R12、R13、R14）: Frontend Developer 与 Checker 使用同一已确认设计版本，版本不一致时前端不得启动，设计疑问返回主会话。验证方法：先在 executor prompt 组装入口写失败测试，再运行 `pnpm -r test`，并核对两者的实际读取记录和样例执行记录。
- AC9（覆盖 R15）: 缺失字体和未支持特性均产生可识别报告，不生成成功记录。验证方法：在缺少指定字体和包含未支持特性的夹具上运行 `pnpm -r test`，检查适配器错误类型、警告和设计状态。
- AC10（覆盖 R4、R16）: 固定样例在 Node 22 上无需 CLI 和外部设计服务即可生成。验证方法：在 Node 22、无 `openpencil` 的 PATH 和关闭遥测的环境下运行 AC3 测试；用本地网络记录器观察运行，预期无 OpenPencil Cloud、Figma 或遥测请求。
- AC11（覆盖 R17）: 归档后的设计源文件和派生产物完整可用。验证方法：在临时仓库运行 `workloom_task_archive` 归档测试，从生成的归档路径执行适配器读取并用 OpenPencil 桌面打开 `.fig`；预期所有文件和路径引用有效。
- AC12（覆盖 R18、R19、R20、R21）: 五种 action 均按权限表执行，越权、跨任务、跨目录、错误阶段和过期版本均被拒绝，UI Designer 无 bash 时仍能完成设计。验证方法：在 `workloom_design` 公共边界先写角色×action 失败测试，再运行 `pnpm -r test`；同时检查 execute/align/start/case/check/archive 的扩展行为。
- AC13（覆盖 R22、R23、R24）: CASE 能按不同平台记录真实运行证据且不强制浏览器，缺少有效运行环境时不能通过。验证方法：分别构造网页、APP、小程序和桌面客户端 CASE 夹具，由 Checker 选择不同 runner 并运行 `pnpm -r test`；核对 case review 的版本与画面映射、case result 的实际命令/环境/退出码/运行证据，以及 blocked 和证据缺失路径。

## Edge Cases and Failure Paths

- `required` 设计失败时保留最近完整设计及其版本，失败尝试不得覆盖该版本；用户可以重试或显式变更设计方式。
- `existing` 的设计来源缺失或无法读取时同样阻止确认，必须修复来源或改变设计方式。
- `none` 必须记录理由；后续新增视觉决策时重新进入需求对齐并改变设计方式。
- 可见设计修改在 PLAN 确认后发生时，只暂停受影响的前端工作，其他独立工作可以继续；恢复前必须完成设计与 PLAN 的版本更新和相应确认。
- 用户直接编辑 `.fig` 后，主会话通过 `adopt` 将其接收为新版本，并重新生成派生产物；旧 Design JSX 仅保留为历史记录。
- 目标平台没有可用 runner 或运行环境时，Checker 将相关 C 项记为 blocked 并报告缺失条件，由主会话组织补充环境或请用户调整验收基线。
- OpenPencil 是 0.x 项目且 Figma 不保证第三方 `.fig` 兼容，升级前必须运行固定样例并保留旧版本回退能力。

## Risks and Open Questions

Risks:

- `.fig` 是二进制文件，普通 Git diff 不可读；需要结构比较和预览图辅助评审。
- OpenPencil SDK 发版较快，公开接口仍可能变化；版本锁定与固定样例验证是必要条件。
- 不同机器的字体集合会改变文本布局，必须固定资源并报告替换。
- OpenPencil 对 Figma 原型流和部分高级图层能力支持有限，第一期只用已验证能力。
- 公司内网 npm 镜像曾缺少 OpenPencil 的传递依赖，依赖安装必须使用可复现的锁文件并显式报告缺包。
- CASE 能检查可重跑命令和实际证据，但仍依赖 Checker 真实执行；主会话应保持对 CASE 与证据的实际复核，必要时抽查重跑。

Open questions: none。流程插入、合并确认、返工、失败处理、工具权限、CASE 结构和跨平台运行验收均已确定；Node 22 与实际渲染属于待验证事实，由 AC10 验收，不是未决需求。

## Alignment Decisions

- 采用本地 OpenPencil SDK，设计文件直接保存到任务目录；不依赖设计云服务或第三方设计账户。
- 第一期只验收 OpenPencil 桌面应用的打开、编辑和导出，Figma 兼容不进入验收基线。
- 只有仍存在视觉决策的新页面、新布局、复杂组件和新视觉方案使用 `required`；小修改和已有设计任务可以跳过。
- 正式流程只使用 SDK，CLI 只作开发诊断和人工排查。
- UI Designer 在 1.1 内、UI 需求稳定后参与；PRD 正文与关键设计预览一起确认，不新增独立设计阶段或第三种固定内容确认记录。
- 可见设计返工沿用原 UI Designer 会话，并按影响刷新 PRD 和 PLAN；非视觉派生修复保持版本且无需重新确认。
- 设计失败阻止确认或启动，由用户显式选择重试或改变设计方式，不自动退回文字需求开发。
- 只新增一个 `workloom_design` 工具，以五种 action 覆盖设计生命周期；工具执行入口必须校验 action 权限。
- 动作权限采用最小授权：UI Designer 可 create/revise/export/inspect，Frontend Developer 与 Checker 仅可 inspect，主会话可 adopt/export/inspect；其他角色默认拒绝。
- UI Designer 默认移除 bash、任务管理和再次派发能力；write/edit 与设计工具写入只允许当前任务的 `design/`。
- 设计版本检查扩展现有 execute/align/start/case/check/archive 工具，不新增平行的设计确认或检查工具。
- OpenPencil SDK 作为内置固定版本依赖，首次设计使用时加载，不要求用户另装提供者或在运行时下载。
- CASE 沿用现有 SR/C 体系，增加 Design Baseline、设计画面映射、CASE Result 设计版本与视觉证据，不新增独立 D 类用例。
- 每个设计画面由合适的运行时 C 项覆盖，runner 由 Checker 按项目选择并说明理由；浏览器只是可选环境之一，实际证据可以来自 APP、小程序、桌面客户端或其他项目运行环境。
- 仅核心路径采用 test-first，测试公共派发、设计 action、确认、启动、CASE、适配器和 prompt 边界；视觉效果采用固定样例人工验收。

## References

- OpenPencil Native JavaScript APIs: https://openpencil.dev/developers/native-api
- OpenPencil Design JSX: https://openpencil.dev/developers/jsx-renderer
- OpenPencil 文件格式与兼容风险: https://openpencil.dev/reference/file-format
- OpenPencil 文件打开与保存: https://openpencil.dev/user-guide/files
- OpenPencil CLI 参考（仅作诊断能力依据）: https://openpencil.dev/reference/cli
- Figma 本地副本及专有格式警告: https://help.figma.com/hc/en-us/articles/8403626871063-Save-a-local-copy-of-files
- 本仓库角色单源: `packages/core/src/dispatch/executor-roles.ts`
- 本仓库执行器工具白名单: `packages/dsh-workloom/src/dispatch/executor-dispatch.ts`
- 本仓库写入守卫: `packages/dsh-workloom/src/dispatch/executor-guard.ts`
- 本仓库现有 UI 要求: `packages/core/resources/skills/workloom-alignment/references/ui-design.md`
- 本仓库 CASE 模板: `packages/core/resources/templates/case.md`
- 本仓库 CASE Result 模板: `packages/core/resources/templates/case-result.md`
- 本仓库 worktree 约束: `.workloom/spec/repo/worktree-setup/index.md`

## Notes

- 已完成的调研表明，OpenPencil 0.17.0 的 SDK 在 Node 26.13.1 上可生成并读回 `.fig`，可无界面渲染 PNG；这些结果仍需在 workloom 的 Node 22 基线上复验。
- 本任务按一个纵向完整流程交付。SDK 适配、角色与流程、前端与检查衔接存在先后依赖，不拆成可独立验收的子任务。
