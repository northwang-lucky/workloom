tasks/12-03-ui-designer-openpencil:mx8hyp5cibibvci0

# OpenPencil 固定样例与本地字体：实测事实

> Scope: 仅研究 AC3/AC9/AC10 的本地字体与固定样例；只读 SDK 验证，不修改实现代码。
> 运行时：macOS arm64，Node `v22.23.5`（`mise install node@22`），`@open-pencil/*@0.17.0` 安装在 `/tmp/op-sdk`（与 `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md:233-252` 同一环境）。上游源码路径以 `/tmp/op-verify/repo/`（tag `v0.17.0`，commit `8524f1a`）为根；仓库内路径相对 workloom 根。
> 产物：`.workloom/tasks/12-03-ui-designer-openpencil/research/` 下的 `WF-Fixture-Sans.ttf`、`WF-Fixture-Sans-OFL.txt`、`fixture-chars.txt`、`fixture-verify.mjs`、`fixture-negative-check.mjs`。

## 结论：19 KB 的 OFL 子集字体加一份固定样例，在 Node 22 下可离线跑通 AC3/AC9/AC10 的机器可检部分。

| AC | 覆盖方式 | 实测结论 |
| --- | --- | --- |
| AC3 | 两页、1440×900 与 390×844、COMPONENT+INSTANCE、空状态、中英混排 | 全部生成；PNG 目视确认中文与英文可见 — `research/fixture-verify.mjs:47-77` |
| AC9 | 用子集未覆盖字符 `缺字探测` 做负样本 | 默认 `missingGraphFontScripts` 与 `textNeededFallbackScripts` 检出 `cjk-sc`；SDK 自身 `faithful:true`/`issues:[]` 漏报 — `research/fixture-negative-check.mjs:19-30` |
| AC10 | 关闭在线字体 + 本地字体加载 + hook `fetch`/`http`/`https` | 请求数 0；PATH 无 `openpencil` — `research/fixture-verify.mjs:15-27`、`research/fixture-verify.mjs:39-41` |

- 指标：字体 19,284 字节；桌面 PNG 53,412 字节；移动 PNG 18,614 字节；`.fig` 约 98 KB；全程零网络请求。
- 不可提交的是源字体（LXGW WenKai Regular 24 MB），可提交的是重命名后的 19 KB 子集及其许可证。

## 字体来源是 LXGW WenKai（SIL OFL 1.1），但子集必须改名以避开保留字体名 LXGW。

| 事实 | 来源 |
| --- | --- |
| 本机源文件 `LXGWWenKai-Regular.ttf` 24 MB，name ID 13/14 明示 SIL OFL 1.1 | `/Users/bytedance/Library/Fonts/LXGWWenKai-Regular.ttf`（本机实测，非仓库内文件） |
| 官方 OFL 文本首行声明版权归 LXGW 与 Klee Project，保留字体名含 `LXGW`、`霞鹜` 等 | <https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/OFL.txt>（已抓取，HTTP 200） |
| 该许可证的附加许可只覆盖“从原版无源码修改重编译”或“仅用于 web font 交付的子集/格式转换”，不覆盖本方案的二进制子集 | 同上；法律解释未由专业审查确认（unverified） |
| 子集内部 family 已改为 `WF Fixture Sans`，PostScript 名 `WFFixtureSans-Regular`，name ID 13/14 保留 | `.workloom/tasks/12-03-ui-designer-openpencil/research/WF-Fixture-Sans.ttf`（fontTools 读取 name 表实测） |
| 随附许可证文本含原始版权行、修改说明与完整 OFL 1.1 | `.workloom/tasks/12-03-ui-designer-openpencil/research/WF-Fixture-Sans-OFL.txt:1-99` |

- 结论：改名是必要条件，不是美化。若直接提交保留 `LXGW` 名字的子集，会踩 OFL 条件 3。
- 备选来源：上游 OpenPencil 仓库自带 `tests/fixtures/fonts/NotoSansCJK-Test.otf`（17,208 字节，cmap 30 字符，name ID 13 明示 OFL）和同目录 `OFL.txt`。实测其字符仅 `' OPceilnp·かなカナ世中你好文日本界繁語體녕세안요하'`，不足以覆盖 `设计系统概览` 等样例文本，故只作许可证与格式先例，不作本方案主字体（`/tmp/op-verify/repo/tests/fixtures/fonts/`，上游路径）。

## 子集生成命令已实测复现，产物可提交，CI 不必安装 fontTools。

```bash
# 源字体：LXGW WenKai Regular（24 MB，不入库）；CI 可从项目 release 下载并锁定版本。
SRC="$HOME/Library/Fonts/LXGWWenKai-Regular.ttf"

# 1) 固定字符表（67 个字符，含中英混排、空状态、版本行、·与数字）
python3 - <<'PY'
texts = [
 "设计系统概览 Design System", "中英文混排 Mixed Script", "暂无数据 No Data",
 "组件 Component", "移动端首页 Mobile Home", "空状态 Empty", "确认 Confirm",
 "版本 1 · Version 1", "Dashboard Overview", "Cards Layout", "Loading...", "中文标题 English",
]
open('fixture-chars.txt','w',encoding='utf-8').write(''.join(sorted(set(''.join(texts)))))
PY

# 2) 子集化（/usr/bin/python3 自带 fontTools 4.60.2；保留许可证 name ID）
/usr/bin/python3 -m fontTools.subset "$SRC" \
  --text-file=fixture-chars.txt \
  --output-file=WF-Fixture-Sans.ttf \
  --no-hinting --layout-features='' \
  --name-IDs=0,1,2,4,6,13,14

# 3) 改掉保留字体名（fontTools 直接改 name 表；ID 1/4/16→"WF Fixture Sans"，
#    2/17→"Regular"，3/18→"WF Fixture Sans Regular"，6→"WFFixtureSans-Regular"，
#    0 追加 "Modified: subsetted for workloom fixed design fixture..."）
```

- 实测字符表：` .1CDEHLMNOSVabcdefghilmnoprstuvwxy·中件动态据排数文无暂本标概混版状确移空端系组统英览计认设页题首` — `.workloom/tasks/12-03-ui-designer-openpencil/research/fixture-chars.txt:1`。
- 实测产物：19,284 字节，SHA-256 `eda47f18fd466e5a42936e83838beb4fbbcb5d1add76003ea8bab515bd73d45e`。
- `fontTools` 在本机 `/usr/bin/python3` 为 4.60.2；默认 `python3`/`/opt/homebrew/bin/python3` 没有该模块。CI 若只跑验证而不重生成子集，无需 fontTools（unverified：本仓库 CI 环境未实测）。

## 固定样例结构覆盖 AC3 要求的全部维度，且组件/实例是真实节点类型。

| 维度 | 实现位置与实测值 |
| --- | --- |
| 多页面 | `graph.addPage` 建 `Desktop 1440x900` 与 `Mobile 390x844`；SDK 还自带 `Page 1`，共 3 页 — `research/fixture-verify.mjs:44-45` |
| 桌面尺寸 | `w={1440} h={900}`，读回 `width=1440,height=900` — `research/fixture-verify.mjs:55` |
| 移动尺寸 | `w={390} h={844}`，读回 `width=390,height=844` — `research/fixture-verify.mjs:71` |
| 组件/实例 | `graph.createNode('COMPONENT', …)` 得到 `type: "COMPONENT"`；`graph.createInstance` 得到 `type: "INSTANCE"` 且 `componentId` 指回组件 — `research/fixture-verify.mjs:47-51` |
| 空状态 | 桌面 `Empty State` 卡片含「暂无数据 No Data / 空状态 Empty」；移动页含「空状态 Empty」 — `research/fixture-verify.mjs:63-66`、`research/fixture-verify.mjs:73` |
| 中英混排 | 标题「设计系统概览 Design System」「中英文混排 Mixed Script」「移动端首页 Mobile Home」 — `research/fixture-verify.mjs:56-57`、`research/fixture-verify.mjs:72` |
| 设计变量/令牌 | 已有上游脚本验证 `exportDesignTokens`，本聚焦验证未重复 — `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md:136-142` |

- 视觉确认：导出的两张 PNG 已人工查看，中文与英文都清晰可见，移动页按钮可见。
- 注意：`bg` 直接放在 `<Text>` 上不会产生可见按钮底色；应把文本放进带 `bg` 的 `<Frame>`（本脚本已修正，`research/fixture-verify.mjs:74-76`）。

## 离线加载实测为零请求，关键在于同时关闭在线字体提供者和注入本地字体字节。

```js
// research/fixture-verify.mjs:39-41
fontManager.setOnlineFontProviders({ google: false, fontsource: false, bunny: false, fontshare: false })
fontManager.setHostFontCatalog([{ family: FAM, faces: [{ style: 'Regular', weight: 400, italic: false }] }])
fontManager.setHostFontLoader(async (family, style) => (family === FAM && style === 'Regular' ? ab.slice(0) : null))
```

| 观测项 | 实测值 |
| --- | --- |
| `faces` | `[{ family: "WF Fixture Sans", source: "local", status: "available" }]` |
| `faithful` / `issues` | `true` / `[]` |
| `networkRequests` | `[]`（`fetch` 与 `http.request`/`https.request` 均被 hook） — `research/fixture-verify.mjs:15-27`、`research/fixture-verify.mjs:115` |
| PATH 中的 `openpencil` | 不存在（Node 22 PATH 下 `command -v openpencil` 返回非零） |
| 产物 | 桌面 PNG 53,412 B（1440×900）、移动 PNG 18,614 B（390×844）、`.fig` 约 98 KB |
| PNG SHA-256 | 桌面 `d15927c598d25a14b6eb3aeb4ced02cb88ffe71600289bdeb6cd99e1d63b2455`；移动 `8c7f68516f168dbbd8c393eb3e290b8f44baa6b9b91dd5ed5058c44f5fc61221` |
| `.fig` SHA-256 | `5b76db45f3a24d56a0e2e210c1baf4a502ba04f47cd313853c7c508533b496b2`（单次结果） |

- 结论：`.fig` 字节含随机节点 id 与时间戳，重复运行大小在 98,425/98,426 字节间波动；CI 断言应校验 PNG 或结构读回，不能断言 `.fig` 字节相等（unverified：仅两次运行样本）。
- 与先前研究一致：默认配置会联网拉 Google 字体，必须显式关闭 — `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md:161-177`。

## AC9 缺字检测必须靠 requirements API，SDK 的 font status 会漏报，strict 选项会误报。

```js
// research/fixture-negative-check.mjs:19-30（同一子集字体，两种文本）
const covered   = '中文标题 English'   // 全部在 67 字符表内
const uncovered = '缺字探测'           // 四字均不在子集内
```

| 检测口 | 覆盖文本 | 未覆盖文本 | 结论 |
| --- | --- | --- | --- |
| `textNeededFallbackScripts(node)` / 默认 `missingGraphFontScripts(req)` | `[]` | `['cjk-sc']` | 正确的判定口 |
| `missingGraphFontScripts(req, { treatUnknownCoverageAsMissing: true })` | `['cjk-sc']` | `['cjk-sc']` | 误报：该选项只按“文本含 CJK 脚本”判定，不看字形覆盖 — 上游 `/tmp/op-verify/repo/packages/core/src/text/coverage.ts:75-86` |
| `prepareGraphFonts` 的 `faithful` / `issues` | `true` / `[]` | `true` / `[]` | 漏报：字体族存在且可解析，SDK 不检查字符覆盖 |

- 结论：适配器应在 `prepareGraphFonts` 之后额外调用 `collectGraphFontRequirements` + 默认 `missingGraphFontScripts`，把非空结果当作 `FONT_NOT_COVERED` 错误上报；不要用 strict 选项做门禁。
- 上游依据：`textNeededFallbackScripts` 只在 `fontGlyphCoverageSync(...) === 'missing'` 时报错 — 上游 `/tmp/op-verify/repo/packages/core/src/text/coverage.ts:88-105`、`/tmp/op-verify/repo/packages/core/src/text/font/glyphs.ts:229`。

## CI 复现路径是“提交子集与脚本 + Node 22 运行”，依赖只需 npm 包与固定版本。

```bash
# 与 SDK 报告同一安装方式：公开 registry（内部镜像缺 whaticon）
cd /tmp/op-sdk && printf 'registry=https://registry.npmjs.org/\n' > .npmrc
npm install --no-audit --no-fund     # @open-pencil/core|scene-graph|design-jsx@0.17.0

PATH="$HOME/.local/share/mise/installs/node/22.23.5/bin:$PATH" \
  node --input-type=module < .workloom/tasks/12-03-ui-designer-openpencil/research/fixture-verify.mjs

PATH="$HOME/.local/share/mise/installs/node/22.23.5/bin:$PATH" \
  node --input-type=module < .workloom/tasks/12-03-ui-designer-openpencil/research/fixture-negative-check.mjs
```

- 脚本用 `process.cwd()` 找 `fixture/WF-Fixture-Sans.ttf`，所以从 `/tmp/op-sdk` 运行；实施时把字体与脚本移到 `packages/core/test/fixtures/design/` 后可改为相对仓库路径（unverified：未改动仓库测试布局）。
- 内部镜像缺传递依赖 `whaticon` 的实测结论见 `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md:40-63`。
- 本仓库 Node 基线 `>=22.18.0` — `package.json:24-26`（经前一份 SDK 报告核对）。

## 未决与阻塞项如下，均已标注为未验证。

1. 本仓库 CI 的 Python/fontTools 可用性未验证；建议直接提交 19 KB 子集，CI 只做验证不重生成。
2. LXGW OFL 的附加许可对“二进制子集”的适用性未做法律审查；本方案以改名规避保留字体名，仍建议实施前由维护者确认（unverified）。
3. 桌面应用打开该 `.fig`、人工修改文本后再由 SDK 读回未验证（与 SDK 报告的 AC4 缺口相同） — `.workloom/tasks/12-03-ui-designer-openpencil/research/openpencil-sdk.md:225-227`。
4. 组件/实例节点当前挂在页面层而非导出的 PNG 画板内，节点存在性由 `.fig` 图结构断言；若 AC3 要求实例出现在预览 PNG 中，需把实例放进画板（unverified：未确认验收口径）。
5. 中文预览的字体外观属于人工验收项；本方案只保证“有字形、无网络、可复现”，不保证视觉评判通过。
