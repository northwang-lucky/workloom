# OpenPencil SDK: code facts

Research report for task `12-03-ui-designer-openpencil`. The implementer consumes this file directly; every conclusion must be anchored.

> Injection marker: `tasks/12-03-ui-designer-openpencil:mx8hyp5b3enhkew0`
>
> 冲突声明（按执行器契约要求）：任务提示要求写入仓库根的 `research/openpencil-sdk.md`，但本次执行器的写权限被限制在 `.workloom/` 内，故文件落在 `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md`（与历史任务 `research/` 目录约定一致，见 `.workloom/tasks/archive/2026-11/full-task-case-coverage/research/adapter-case-integration.md`）。另一处口径差异：任务提示要“无 CLI、无桌面应用、无设计云服务的证据”，而 PRD 要求官方桌面应用作为人工编辑工具；本报告分别给出「SDK 流程不需要它们」的证据，以及「它们各自是独立产物」的证据。
>
> Scope: `packages/core`、`packages/dsh-workloom`（只读）；上游 `github.com/open-pencil/open-pencil` tag `v0.17.0`（克隆到 `/tmp/op-verify/repo`，commit `8524f1a`）；npm 包 `@open-pencil/*@0.17.0`（安装到 `/tmp/op-sdk`、`/tmp/op-pnpm`）。research output is read-only, not an implementation.
> Format: `##` headings with one-sentence takeaways; anchors `path:line` relative to the task repo root（上游路径以 `/tmp/op-verify/repo/` 为根并显式标注）；key code in fenced blocks; unverified conclusions stay in the report, marked as such.

## 结论速览：只需 `@open-pencil/core@0.17.0` 一个直接依赖，就能在 Node 22 上完成建图、写 `.fig`、读回、出 PNG、导设计变量，全链路无 CLI、无桌面应用、无云服务。

| 能力 | 公开入口（包子路径） | 关键符号 | 验证结论 |
| --- | --- | --- | --- |
| 建图 | `@open-pencil/core` | `createDocumentGraph('design', 'dark')` | 已验证 |
| 渲染设计 | `@open-pencil/core/design-jsx` | `renderJSX(graph, jsxString, { parentId })` | 已验证 |
| 布局 | `@open-pencil/core/layout` | `computeAllLayouts(graph)` | 已验证 |
| 字体准备 | `@open-pencil/core/text` | `prepareGraphFonts(graph, nodeIds)` | 已验证 |
| 读写 `.fig` | `@open-pencil/core/io` | `new IORegistry(BUILTIN_IO_FORMATS)` → `readDocument` / `writeDocument('fig', graph, { renderThumbnail: true })` | 已验证 |
| 页面懒加载 | `@open-pencil/core/io/formats/fig` | `populateAllFigPages(graph)` | 已验证 |
| PNG 导出 | `@open-pencil/core/io` | `exportContent('png', { graph, target: { scope: 'node', nodeId } }, { scale })` | 已验证 |
| 设计变量导出 | `@open-pencil/core/io/formats/design-tokens` | `exportDesignTokens(graph)` → `{ files, issues }` | 已验证 |
| 原子写 | `@open-pencil/core/node/fs` | `writeFileAtomic(path, data, { symlink: 'follow' })` | 已验证（失败不破坏旧文件） |
| 字体来源控制 | `@open-pencil/core/text` | `fontManager.setOnlineFontProviders`、`setHostFontLoader`、`setHostFontCatalog` | 已验证 |
| 可释放渲染器 | `@open-pencil/core/canvas` | `withOffscreenRenderer(ck, job)` | 已验证 |
| 节点巡检 | 不需要单独入口（`graph` 上的方法） | `graph.getNode(id)`、`graph.flattenTree(parentId)` | 已验证 |

- 版本固定：`@open-pencil/core@0.17.0` 的全部 `@open-pencil/*` 传递依赖实测都落在 `0.17.0`（`/tmp/op-sdk/package-lock.json` 解析结果），`^0.17.0` 在 0.x 语义下不会跨到 `0.18`。
- 唯一硬阻塞风险：**默认配置会联网拉 Google 字体**（`fonts.googleapis.com` / `fonts.gstatic.com`），中文必须处理，否则会违反 PRD 的“本地资源”约束，或在离线环境下渲染出空白文字。
- 建议（未实现，属计划范畴）：设计适配器放在 `packages/core` 内的新子包，依赖用精确版本 `@open-pencil/core: "0.17.0"`，运行时用动态 `import()` 按需加载。

## 运行环境：Node 22.23.5 与 Node 26.13.1 行为一致，仓库基线是 `>=22.18.0`，PRD 的 Node 22 复验条件成立。

- 仓库根声明 Node 基线 `>=22.18.0` — `package.json:24-26`。
- 本次实测装了 Node 22.23.5（`mise install node@22`），`node -v` 输出 `v22.23.5`；同一套脚本在默认 Node `v26.13.1` 上输出结构一致（`.fig` 字节数 73358 vs 73360，差异来自节点 id 随机化与时间戳，不影响结构）。
- `@open-pencil/*` 各包 `package.json` 均无 `engines` 限制（实测 `@open-pencil/core`、`@open-pencil/canvaskit`、`@open-pencil/scene-graph`、`@open-pencil/design-jsx`、`@open-pencil/fig` 的 `engines` 均为 `{}`），因此 Node 22 不会被引擎检查拦下。
- 仓库 `mise.toml:1-3` 固定 `node = "26"`、`pnpm = "9"`；仓库 `.npmrc` 指向 `registry.npmjs.org/`，而家目录 `~/.npmrc` 指向公司镜像 `https://bnpm.byted.org`。

## 安装：内部镜像缺传递依赖 `whaticon`，用公开 registry 安装可解，pnpm 9 与 npm 11 都验证通过。

实测命令与结果：

```bash
# 1) 公司镜像下失败（缺 whaticon）
cd /tmp/op-sdk && npm install --no-audit --no-fund
# npm error code ETARGET
# npm error notarget No matching version found for whaticon@^0.4.0.

# 2) 显式使用公开 registry 成功
cd /tmp/op-sdk && printf 'registry=https://registry.npmjs.org/\n' > .npmrc
npm install --no-audit --no-fund
# added 186 packages in 6s   → node_modules 138M

# 3) pnpm 9（仓库使用的版本）成功，只装一个直接依赖
cd /tmp/op-pnpm && printf 'registry=https://registry.npmjs.org/\n' > .npmrc
~/.local/share/mise/installs/pnpm/9.15.9/pnpm install --ignore-scripts
# Packages: +186 → node_modules 138M，node_modules/@open-pencil 下只有 core
```

- `@open-pencil/core@0.17.0` 的依赖清单里含 `whaticon@^0.4.0`，公司镜像 `bnpm.byted.org` 没有该包（`npm view @open-pencil/core` 失败信息中的 registry 名为 `bnpm.byted.org`），公开 registry 正常。
- 仓库根 `.npmrc` 已把 registry 指向 `registry.npmjs.org/`，因此在本仓库内安装不受镜像缺包影响；但**用户在别处复现**时需要同样的 registry 设置，这条要写进实施说明。
- pnpm 的严格依赖布局下，只把 `@open-pencil/core` 声明为直接依赖即可：`@open-pencil/scene-graph`、`@open-pencil/design-jsx` 都在 core 的依赖树里，但**不能**从业务代码直接 `import '@open-pencil/scene-graph'`（pnpm 下解析不到）。已验证：不加该直接依赖时，`@open-pencil/core/design-jsx`、`@open-pencil/core/io` 等子路径导入全部可用（`/tmp/op-pnpm/minimal.mjs` 跑通，输出 `{"figBytes":42500,"pngBytes":5377,"fonts":true,"tokenFiles":[]}`）。

## 固定版本与按需加载：全部 `@open-pencil/*` 实测锁在 0.17.0，冷导入约 0.6 秒，适合按需加载。

- 实测安装结果（`/tmp/op-sdk` 锁文件解析）：`@open-pencil/canvaskit`、`core`、`design-jsx`、`dom-css`、`drawio`、`emit`、`fig`、`html-engine`、`kiwi`、`mermaid`、`pen`、`scene-graph`、`std`、`taffy` **全部为 0.17.0**，没有跨版本漂移。
- npm 上 `@open-pencil/core` 的 `dist-tags` 是 `latest=0.17.0`、`next=0.18.0-beta.1`；0.17 系列只有 `0.17.0` 一个正式版，`0.17.0-beta.*` 是预发布。锁 `0.17.0` 精确版本即可。
- 体积：`@open-pencil/core` 27M、`@open-pencil/canvaskit` 9.4M（含 `canvaskit.wasm`）、`scene-graph` 6.1M、`design-jsx` 1.5M，整棵依赖树 138M。
- 冷导入耗时（实测，`/tmp/op-sdk/misc.mjs`）：`import('@open-pencil/core/io')` 529ms、`@open-pencil/core/design-jsx` 61ms、`@open-pencil/core/io/formats/raster` 2ms。首次设计时才动态导入，可以把这段开销从插件启动路径上挪开。
- CanvasKit 的 wasm 由包内文件读取，不走网络：`packages/core/src/canvaskit.ts:23-27`（Node 下 `new URL(file, import.meta.resolve('@open-pencil/canvaskit')).href`）、`packages/core/src/canvaskit.ts:57-66`（`getCanvasKit` 只加载一次）。

```ts
// packages/core/src/canvaskit.ts:23-27（上游 v0.17.0）
let locator: CanvasKitLocator = (file) =>
  IS_BROWSER ? `/${file}` : new URL(file, import.meta.resolve('@open-pencil/canvaskit')).href
```

- 建议（未实现）：在 `packages/dsh-workloom/package.json` 或 `packages/core/package.json` 中以精确版本声明 `@open-pencil/core: "0.17.0"`，并提交 `pnpm-lock.yaml`；`packages/core/package.json:28-30` 目前只有 `yaml` 一个运行时依赖，`packages/dsh-workloom/package.json:36-38` 目前只有 `@workloom-ai/core`，新增依赖会改变插件安装体积，需要在计划里确认落点。

## 最小调用链：create / revise / adopt / export / inspect 五种动作都能用同一组公开符号完成，不需要 CLI。

以下代码在 Node 22.23.5 上真实跑通（`/tmp/op-sdk/verify.mjs`、`/tmp/op-sdk/minimal.mjs`）：

```js
// create：建图 → 渲染 JSX → 布局 → 准备字体 → 原子写 .fig
import { createDocumentGraph } from '@open-pencil/core'
import { IORegistry, BUILTIN_IO_FORMATS } from '@open-pencil/core/io'
import { renderJSX } from '@open-pencil/core/design-jsx'
import { computeAllLayouts } from '@open-pencil/core/layout'
import { prepareGraphFonts } from '@open-pencil/core/text'
import { writeFileAtomic } from '@open-pencil/core/node/fs'

const io = new IORegistry(BUILTIN_IO_FORMATS)
const graph = createDocumentGraph('design', 'dark')
const page = graph.getPages()[0]
const rendered = await renderJSX(graph, jsxString, { parentId: page.id })
graph.applyDerivedLayoutDuring(() => computeAllLayouts(graph))
const fonts = await prepareGraphFonts(graph, [rendered[0].id])
const fig = await io.writeDocument('fig', graph, { renderThumbnail: true })
await writeFileAtomic(figPath, fig.data, { symlink: 'follow' })

// revise：读回 → 改节点 → 重新布局 → 重新写
const { graph: g2 } = await io.readDocument({ name: figPath, data: bytes })
populateAllFigPages(g2)                       // @open-pencil/core/io/formats/fig
g2.updateNode(textId, { characters: '新标题' })
g2.applyDerivedLayoutDuring(() => computeAllLayouts(g2))
const fig2 = await io.writeDocument('fig', g2, { renderThumbnail: true })

// export：出 PNG + 设计变量
const png = await io.exportContent('png', { graph: g2, target: { scope: 'node', nodeId } }, { scale: 1 })
const tokens = exportDesignTokens(g2)        // @open-pencil/core/io/formats/design-tokens

// inspect：按节点 id 取子树
const subtree = g2.flattenTree(nodeId).map(e => ({ depth: e.depth, id: e.node.id, type: e.node.type, name: e.node.name }))
```

关键锚点：

- 建图入口 `createDocumentGraph(kind, theme)` — `packages/core/src/editor/document-settings.ts:15-33`（经 `@open-pencil/core` 顶层导出，顶层只 `export * from './editor'`，见 `packages/core/src/index.ts:1`）。
- 渲染入口 `renderJSX(graph, jsx, placement)` — `packages/core/src/design-jsx/renderer.ts:69-79`。
- 读写的错误与返回结构 — `packages/core/src/io/registry.ts:52-79`、`packages/core/src/io/types.ts:68-119`。
- 读 `.fig` 后必须 populate 页面，否则页面是空的 — `packages/core/src/io/formats/fig/index.ts:13-20`（`populateFigPage` / `populateAllFigPages`）。
- CLI 的无头链路可以当参照实现看，但正式流程不需要它 — `packages/cli/src/headless.ts:76-89`（读）、`packages/cli/src/headless.ts:99-111`（装文本测量器）、`packages/cli/src/headless.ts:134-140`（写 `.fig`）。
- **节点 id 在 `.fig` 往返后保持不变**：建图时根节点 id `1737669751:9`，读回后同一 id 仍指向同一画面（实测 `read.fig` 步骤输出 `screen.id = 1737669751:9`）。这让 `manifest.json` 里记录的节点标识在重开文件后继续有效（R7 的关键前提，已验证）。

## PNG 导出：headless 可出图，无需浏览器与桌面应用，`.fig` 读回后直接能导。

- 导出请求结构 `ExportRequest = { graph, target, fileName }`，`target.scope` 支持 `document | page | selection | node` — `packages/core/src/io/types.ts:43-72`。
- PNG 适配器在无宿主渲染器时走 headless 渲染 — `packages/core/src/io/formats/raster/adapter.ts:11-37`；导出结果带 `format/mimeType/extension/data` — `packages/core/src/io/formats/raster/adapter.ts:66-83`。
- 实测：`io.exportContent('png', { graph, target: { scope: 'node', nodeId } }, { scale: 1 })` 返回 34721 字节，头部魔数 `137,80,78,71,13,10,26,10`，即标准 PNG。
- 导出目标必须落在某个页面上，否则报 `Nothing to export`：解析逻辑在 `packages/core/src/io/targets.ts:21-49`（`node` 目标会转成 `selection`，再由 `findPageId` 找祖先 `CANVAS`）。**实测踩坑**：误把文档根 `Document` 帧（宽高 0）当导出目标，直接抛 `Nothing to export`；改成真实画面节点即成功。
- 渲染器有两种取法：模块级缓存的 `headlessRenderer()`（进程内不释放，见下一节），或可释放的 `withOffscreenRenderer(ck, job)` — `packages/core/src/io/formats/raster/headless.ts:22-34`、`packages/core/src/canvas/renderer/offscreen.ts:27-38`。后者实测能出图（2401 字节 PNG）并在结束后 `renderer.destroy()`。
- 文本测量：`renderJSX` 内部已经按需准备字体；改动已有文档后建议照 CLI 的做法补一次 `prepareGraphFonts` + 尺寸刷新（`packages/cli/src/headless.ts:119-125`、`packages/cli/src/headless.ts:237-249`）。实测：只读回不重排也能出图，但重新写回的 `.fig` 里文本尺寸可能沿用旧值。

## 设计变量导出：`exportDesignTokens` 产出 DTCG 风格 token 文件与解析描述文件，可直接落盘。

- 入口 `exportDesignTokens(graph)` 返回 `{ files, issues }` — `packages/core/src/io/formats/design-tokens/index.ts:1`、实现 `packages/core/src/io/formats/design-tokens/export.ts:25-28`。
- 实测：设计里定义了 `Theme` 集合（`Surface`/`Ink`/`Accent` 三个 COLOR 变量），导出得到两个文件：`Theme/Light.tokens.json`（619 字节）与 `tokens.resolver.json`（134 字节），`issues` 为空数组。文件清单常量在 `packages/core/src/io/formats/design-tokens/export.ts:31-33`（`RESOLVER_FILE = 'tokens.resolver.json'`、`STYLES_FILE = 'styles.tokens.json'`）。
- 变量本身在图里可枚举：`graph.getVariablesByType('COLOR' | 'FLOAT')` — `packages/scene-graph/src/graph.ts:327-334`；pnpm 严格布局下这些是 `graph` 对象上的方法，不需要直接 `import '@open-pencil/scene-graph'`。
- 建议（未实现）：`design/` 目录里同时保存 `tokens/`（token 文件）与一份扁平化的变量清单 JSON，供 Frontend Developer 与 Checker 直接读；前者用 SDK 导出，后者可用 `getVariablesByType` 自己序列化。

## `.fig` 文件本身：ZIP 容器 + Kiwi 二进制，Node 侧写入用 deflate，桌面端用 Zstd，两者 Figma 都能读。

- 实测产物结构：`unzip -l out/ui.fig` → `canvas.fig`（72732）、`thumbnail.png`（70）、`meta.json`（302）；`canvas.fig` 内部以 `fig-kiwi` 开头。
- 官方格式说明（`.fig` 是 ZIP，含压缩后的 Kiwi schema 与消息块）— <https://openpencil.dev/reference/file-format>。
- Node（非 Bun）侧压缩走 deflate，桌面端/Tauri 走 Zstd — `packages/fig/src/archive/index.ts:34-35`（“Compresses the document data; Bun's zstd or deflate when omitted.”）。
- 缩略图来自名为 `Cover` 的页面，没有就用第一页 — `packages/core/src/io/formats/fig/index.ts:10`（`figThumbnailPageId`），官方规则见 <https://openpencil.dev/reference/file-format>。
- Figma 往返保真度官方明确不保证 — <https://openpencil.dev/reference/file-format>（“Complex Figma documents can lose visual fidelity …”）。第一期不做 Figma 兼容验收，PRD 已有对应约束。

## 原子写入与资源释放：原子写有官方函数可用；渲染器可以按次释放，CanvasKit 没有公开的释放接口。

- 原子写：`writeFileAtomic(path, data, options?)`，先写临时文件再整体替换，失败时旧文件保持不变 — `packages/core/src/node/fs.ts:46`。实测：写入 `out/missing-dir/x.txt` 失败，错误码 `ENOENT`，同目录 `atomic.txt` 内容仍是 `old-content`。
- `symlink` 选项语义：`'replace'`（默认）把新文件放在链接原处，`'follow'` 写链接指向的文件 — `packages/core/src/node/fs.ts:9-14`；实现先写同目录临时文件再 `rename` — `packages/core/src/node/fs.ts:41-60`。文档保存场景用 `'follow'`（CLI 也是这么用的，`packages/cli/src/headless.ts:139`）。
- 渲染器释放：`withOffscreenRenderer` 在 finally 里 `renderer.destroy()` — `packages/core/src/canvas/renderer/offscreen.ts:27-38`；`SkiaRenderer` 有 `destroy`，没有 `dispose`（实测 `hasDispose: false`，可用方法 `['isDestroyed','destroy']`）。
- 模块级 headless 渲染器是进程内单例，字体常驻，官方注释明确说“第二个渲染器会让字体内存翻倍” — `packages/core/src/io/formats/raster/headless.ts:11-21`。适配器应优先用 `withOffscreenRenderer` 按次创建。
- CanvasKit 实例是模块级单例，没有 `disposeCanvasKit` 之类的公开释放函数（实测 `@open-pencil/core/canvaskit` 只导出 `getCanvasKit`、`setCanvasKitLocator`）— `packages/core/src/canvaskit.ts:57-66`。
- 编辑器路线（如果走 `createEditor`）有 `editor.dispose()` 与 `editor.releaseGraphResources(graph)`，后者会终止 `.fig` 读档 worker 并释放原始归档 — `packages/core/src/editor/create.ts:333-346`、`packages/core/src/editor/create.ts:387-388`。
- 在 Node 下没有残留 worker 线程：worker 由宿主注册才创建（`packages/core/src/kiwi/fig/population/client.ts:51-71`），实测脚本结束后进程正常退出。

## 字体：默认会联网拉 Google 字体，中文必须显式处理；缺字体与替换能被报告，但“字符没有覆盖”这件事 SDK 默认不报。

这一节是本任务最容易踩坑的地方，实测三组场景：

| 场景 | 配置 | 网络请求 | 渲染结果 | 字体报告 |
| --- | --- | --- | --- | --- |
| 默认 | 不动 | 14 次（fonts.googleapis.com / fonts.gstatic.com / fonts.google.com / api.fontsource.org） | 中文正常显示 | `faithful: true`，faces `source: "bundled"`（Inter） |
| 关闭在线字体 | `fontManager.setOnlineFontProviders({google:false,fontsource:false,bunny:false,fontshare:false})` | 0 次 | **中文整段不画**（PNG 仅 2215 字节，画面全白） | 仍然 `faithful: true`，无 issues |
| 提供本地字体文件 | 再加 `fontManager.setHostFontLoader(async (family) => 本地字体字节)` | 0 次 | 中文正常显示（7245 字节 PNG，可见「中文标题与 English」） | `faithful: true`，faces `source: "local"` |

- 在线字体默认开启，来源是 Google Fonts 与 Fontsource — `packages/core/src/text/web-font/resolver.ts:24-39`（`WEB_FONT_PROVIDER_IDS`、`DEFAULT_WEB_FONT_PROVIDER_SETTINGS`）。
- CJK 缺字时的远程回退族（`Noto Sans SC` 等）写在回退清单里 — `packages/core/src/text/fallbacks.ts:186-218`；本机没有可用的 CJK 本地族，于是走了远程回退。
- 关闭远程与注入本地字体的开关都在 `fontManager` 上 — `packages/core/src/text/font/manager.ts:251`（`setHostFontLoader`）、`:257`（`setBundledFontLocator`）、`:261`（`setOnlineFontProviders`）、`:267`（`setHostFontCatalog`）。
- 字体状态对象 `DocumentFontStatus = { faithful, faces, issues }` — `packages/core/src/text/font/status.ts:26-30`；`prepareGraphFonts` 返回它 — `packages/core/src/text/prepare.ts:183-195`。
- **显式缺失字体**（把 `fontFamily` 改成 `NoSuchFontXYZ-Regular`）会被识别为替换：实测 `faithful: false`，issue 为 `{ family: 'NoSuchFontXYZ-Regular', status: 'substituted', substituteFamily: 'Inter' }`。
- **字符覆盖盲区**：字体族存在但不含中文字形时，SDK 不会报 issue。实测用 Inter 渲染中文：`faithful: true`、issues 为空，但 `textNeededFallbackScripts(node)` 返回 `['cjk-sc']`，`missingGraphFontScripts(requirements)` 返回 `['cjk-sc']` — `packages/core/src/text/requirements/resolved.ts:9-22`、`packages/core/src/text/requirements/collect.ts:87`；字符级检查入口 `missingGlyphCharacters(text, lines)` — `packages/core/src/text/resolver/coverage.ts:85-90`。
- 结论（对 PRD R15 的直接影响）：适配器**必须**在生成前额外调用 `collectGraphFontRequirements` + `missingGraphFontScripts`，把“字体族可用但字形未覆盖”当成字体错误上报，否则会出现“报告成功但画面空白”的静默失败。上面第二行表格就是这种静默失败的实例。
- 字体轮廓格式不支持时抛 `UnsupportedFontFormatError`（`reason: 'unsupported-format'`）— `packages/core/src/text/font/sources.ts:30-37`；实测 TTC（`Hiragino Sans GB.ttc`）被 Skia 正常加载，未触发该错误。

## 未支持特性与错误分类：SDK 的错误以普通 `Error` 为主，编辑器侧有 5 个专用错误类，导出侧用 `warnings` 表达。

| 类别 | 载体 | 锚点 / 实测 |
| --- | --- | --- |
| 格式不支持 | `Error('Unsupported document format: X')` | `packages/core/src/io/registry.ts:53-57` |
| 格式不可写 | `Error('Format does not support writeDocument: X')` | `packages/core/src/io/registry.ts:60-66` |
| 没有可导出内容 | `Error('Nothing to export')` | `packages/core/src/io/formats/raster/adapter.ts:76` |
| 导出丢弃效果 | `ExportResult.warnings`（`ExportEffectWarning[]`） | `packages/core/src/io/types.ts:108-118` |
| 设计变量问题 | `DesignTokenExport.issues`（`DesignTokenIssue[]`） | `packages/core/src/io/formats/design-tokens/export.ts:25-28` |
| JSX 不支持的属性 | 渲染结果 `warnings: string[]` | `packages/design-jsx/src/render/index.ts:79` |
| JSX 渲染失败 | 普通 `Error`，且**不留残留图层** | `packages/design-jsx/src/render/roots.ts:97-105` |
| 编辑器只读/越权 | `FixedLayersError`、`MoveOnlyLayersError`、`ReadOnlyDocumentError`、`ReadOnlyLibraryDefinitionError`、`RefusedEditError` | `packages/core/src/editor/index.ts:1-13` |
| 字体格式不支持 | `UnsupportedFontFormatError` | `packages/core/src/text/font/sources.ts:30-37` |

- 实测 JSX 不支持属性：渲染 `<Text totallyUnknownProp={42}>` 返回 `warnings: ['Unsupported prop "totallyUnknownProp" on <text> is ignored.']`。
- 实测 JSX 渲染失败：属性定义冲突时报 `Error: Component property X in text takes a string default`，且渲染后父节点子节点数仍为 0（渲染是原子的，`packages/design-jsx/src/render/roots.ts:101-105`）。
- `DesignTokenIssue` 有 `designTokenIssueMessage` 生成人类可读说明 — `packages/core/src/io/formats/design-tokens/index.ts:1-13`。
- 未支持特性还有一类**不是错误而是已知能力边界**：官方说明 JSX 导出暂不写富文本混合样式、矢量路径、布局网格、共享样式、组件属性定义，实例导出为普通帧 — <https://openpencil.dev/developers/jsx-renderer>。这属于 PRD 已知风险（“OpenPencil 对 Figma 原型流和部分高级图层能力支持有限”）。
- 建议（未实现）：适配器把上面这些映射成固定的几类，例如 `ENGINE_UNAVAILABLE` / `UNSUPPORTED_FORMAT` / `FONT_MISSING` / `FONT_NOT_COVERED` / `RENDER_FAILED` / `EXPORT_FAILED` / `INVALID_REQUEST`，并在 `workloom_design` 的返回里区分“错误”与“警告”。

## 无 CLI、无桌面应用、无设计云服务：SDK 流程三者都不需要，实测全程零请求打向 openpencil.dev。

- `@open-pencil/core` 的 `package.json` **没有 `bin` 字段**（实测 `bin=null`），CLI 是独立包 `@open-pencil/cli`，其 `package.json` 声明 `bin: { openpencil: './bin/openpencil.js' }` — `packages/cli/package.json:10-12`。
- 本机 PATH 中没有 `openpencil`（`which openpencil` 返回非零），本次全部验证脚本都只 import npm 包，没有起过子进程。
- 桌面应用是独立下载产物（macOS/Windows/Linux，版本 0.17.0），官方同时给出 `npm install -g @open-pencil/cli` 与浏览器版 `cloud.openpencil.dev` 作为另外两条获取途径 — <https://openpencil.dev/download>。它们都不是 SDK 生成 `.fig` 的前提。
- 设计云服务是独立包 `@open-pencil/cloud`（“Self-hostable OpenPencil Cloud”），**不在 `@open-pencil/core` 的依赖里**（实测 core 的 dependencies 中没有 cloud），实测网络记录里也没有任何指向 `openpencil.dev` / `cloud.openpencil.dev` 的请求。
- 遥测：全仓 `packages/` 内检索 `telemetry`，只有渲染器内部事件与 shaders.com 代码导出里的 `disable-telemetry` 属性，**没有 SDK 级遥测上报**，因此不存在需要关闭的 SDK 遥测开关（`packages/dom-css/src/export/components/vue.ts:278` 注释：“a shader playing behind the layer's content, with telemetry off, as every export has it”）。
- 唯一的出网是 Web 字体提供商，属于可选功能，可通过 `fontManager.setOnlineFontProviders` 关闭 — 见上一节。

## 与 PRD 条款的对照

| PRD 条款 | 本次验证结论 |
| --- | --- |
| R4 正式流程只用 SDK | 成立：全部能力都有 SDK 公开入口，CLI/桌面应用/云服务都不是前提 |
| R6 `.fig` 可编辑且派生产物可重生成 | 成立：读回 `.fig` → 重新导 PNG 与 token 已验证；节点 id 往返不变 |
| R15 报告缺字体/替换/未支持特性/导出失败 | **需要适配器补一层**：字体族缺失可报（`faithful:false` + `issues`），但字形未覆盖只能靠 `missingGraphFontScripts` 检出；JSX 不支持属性靠 `warnings`；导出失败是普通 `Error` |
| R16 固定版本、Node 22、关闭遥测 | 成立：版本锁 0.17.0 实测一致；Node 22.23.5 跑通；SDK 无遥测；字体联网需显式关闭 |
| R17 归档后仍能打开 | 部分验证：`.fig` 读回已验证；**桌面应用打开未验证**（本机未安装桌面应用） |
| AC10 无 CLI、无外部设计服务 | 成立：PATH 无 `openpencil`；实测唯一出网是字体提供商（需显式关闭）；无 openpencil.dev 请求 |
| AC4 桌面应用人工编辑后 SDK 能读 | **未验证**（需要桌面应用 + 人工操作） |
| AC3 中英文、组件、多尺寸、空状态 | 部分验证：本次样例含中英文与变量绑定、桌面尺寸 1440×900；组件/实例、多平台尺寸、空状态未做固定样例 |
| PRD 风险“内部镜像缺传递依赖” | 复现：镜像缺 `whaticon`，公开 registry 正常 |

## 仍未验证项（不得当作已知事实使用）

1. 桌面应用打开 `.fig` 并人工改文本后，SDK 能否读回修改（AC4）。本机没有安装桌面应用，无法在本次研究中验证。
2. 桌面应用保存的 `.fig`（Bun/Zstd 压缩）能否被 Node 侧 SDK 读回。本次只验证了 Node 自己写的 `.fig`（deflate）读回。
3. `manifest.json` 里记录的画面→节点映射在“桌面应用保存后 id 是否保持”。本次只验证了 Node 侧写读后 id 不变。
4. 多页、多尺寸（手机 390×844、桌面 1440×900）、组件/实例、空状态等固定样例的完整渲染结果。
5. 长时间运行的资源表现：多次导出后的 CanvasKit 内存曲线，以及 `withOffscreenRenderer` 反复创建是否有已知泄漏。
6. `@open-pencil/mcp`、`@open-pencil/harness`（“Optional OpenPencil companion CLI for coding-agent Harness sessions”）的行为，本次未研究（PRD 已明确不接入）。
7. 遥测开关在**官方桌面应用**层面的现状：桌面应用代码不在本仓库内（`/tmp/op-verify/repo/packages` 下只有 core/cli/cloud/…，没有应用壳），无法核实。

## 复现方式

环境：macOS（arm64）、Node `v22.23.5`（`mise install node@22`）、pnpm `9.15.9`、npm `11.20.0`；上游源码 clone 自 `https://github.com/open-pencil/open-pencil.git` tag `v0.17.0`（commit `8524f1a`），路径 `/tmp/op-verify/repo`；npm 包安装于 `/tmp/op-sdk`（npm + 公开 registry）与 `/tmp/op-pnpm`（pnpm 9）。

```bash
# 依赖
cd /tmp/op-sdk && printf 'registry=https://registry.npmjs.org/\n' > .npmrc
npm install --no-audit --no-fund          # @open-pencil/core|scene-graph|design-jsx@0.17.0

# 主验证（建图 → 写 .fig → 读回 → 出 PNG → 导 token → 改写 → 字体缺失 → 网络记录）
cd /tmp/op-sdk && PATH="$HOME/.local/share/mise/installs/node/22.23.5/bin:$PATH" node verify.mjs

# 离线字体三场景
cd /tmp/op-sdk && PATH="$HOME/.local/share/mise/installs/node/22.23.5/bin:$PATH" node offline-fonts.mjs

# 单依赖最小链路（pnpm 严格布局）
cd /tmp/op-pnpm && PATH="$HOME/.local/share/mise/installs/node/22.23.5/bin:$PATH" node minimal.mjs
```

验证脚本位于 `/tmp/op-sdk/`（`verify.mjs`、`offline.mjs`、`offline-fonts.mjs`、`misc.mjs`、`warn.mjs`、`debug1-3.mjs`），产物位于 `/tmp/op-sdk/out/`（`ui.fig`、`ui-v2.fig`、`ui.png`、`tokens.json`、`result.json`）。这些临时目录不在仓库内，实施时需要把固定样例落到仓库（例如 `packages/core/test/fixtures/design/`）。
