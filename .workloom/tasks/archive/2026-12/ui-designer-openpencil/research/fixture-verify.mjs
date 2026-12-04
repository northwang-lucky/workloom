// 固定样例验证脚本：在 /tmp/op-sdk 下用 `node --input-type=module < <path>` 运行。
// 目的：AC3/AC9/AC10 的本地字体、离线、多尺寸、组件/实例、空状态与缺字检测。
import { mkdir, readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import http from 'node:http'
import https from 'node:https'

const net = []
const origFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  net.push(['fetch', String(typeof input === 'string' ? input : input?.url)])
  return origFetch(input, init)
}
for (const [label, mod] of [['http', http], ['https', https]]) {
  const orig = mod.request
  mod.request = function (...args) {
    const a = args[0]
    net.push([label, typeof a === 'string' ? a : a?.host ?? a?.hostname ?? 'object'])
    return orig.apply(this, args)
  }
}

const OUT = resolve(process.cwd(), 'fixture/out')
await mkdir(OUT, { recursive: true })

const { SceneGraph } = await import('@open-pencil/scene-graph')
const { IORegistry, BUILTIN_IO_FORMATS } = await import('@open-pencil/core/io')
const { renderJSX } = await import('@open-pencil/core/design-jsx')
const { computeAllLayouts } = await import('@open-pencil/core/layout')
const {
  fontManager, prepareGraphFonts, collectGraphFontRequirements,
  missingGraphFontScripts, textFallbackScriptsWithoutCoverage,
} = await import('@open-pencil/core/text')
const { writeFileAtomic } = await import('@open-pencil/core/node/fs')

const FAM = 'WF Fixture Sans'
const buf = await readFile(resolve(process.cwd(), 'fixture/WF-Fixture-Sans.ttf'))
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
fontManager.setOnlineFontProviders({ google: false, fontsource: false, bunny: false, fontshare: false })
fontManager.setHostFontCatalog([{ family: FAM, faces: [{ style: 'Regular', weight: 400, italic: false }] }])
fontManager.setHostFontLoader(async (family, style) => (family === FAM && style === 'Regular' ? ab.slice(0) : null))
const io = new IORegistry(BUILTIN_IO_FORMATS)
const graph = new SceneGraph()
const desktop = graph.addPage('Desktop 1440x900')
const mobile = graph.addPage('Mobile 390x844')

const comp = graph.createNode('COMPONENT', desktop.id, {
  name: 'Badge Component', width: 240, height: 72, x: 40, y: 40,
})
await renderJSX(graph, `return <Text name="Badge Label" size={22} color="#111111" font="${FAM}">组件 Component</Text>`, { parentId: comp.id })
const inst = graph.createInstance(comp.id, desktop.id, { name: 'Badge Instance', x: 320, y: 40 })

const FONT = `font="${FAM}"`
const d = await renderJSX(graph, `
return <Frame name="Dashboard" w={1440} h={900} bg="#FFFFFF" flex="col" gap={24} p={48}>
  <Text name="Title" size={40} color="#111111" ${FONT}>设计系统概览 Design System</Text>
  <Text name="Subtitle" size={24} color="#333333" ${FONT}>中英文混排 Mixed Script</Text>
  <Frame name="Cards" w={1344} h={320} bg="#F2F4F7" flex="row" gap={24} p={24}>
    <Frame name="Card A" w={400} h={260} bg="#FFFFFF" flex="col" gap={12} p={24}>
      <Text name="Card A Title" size={26} color="#111111" ${FONT}>中文标题 English</Text>
      <Text name="Card A Body" size={18} color="#555555" ${FONT}>版本 1 · Version 1</Text>
    </Frame>
    <Frame name="Empty State" w={400} h={260} bg="#FAFAFA" flex="col" gap={12} p={24}>
      <Text name="Empty Title" size={26} color="#111111" ${FONT}>暂无数据 No Data</Text>
      <Text name="Empty Body" size={18} color="#777777" ${FONT}>空状态 Empty</Text>
    </Frame>
  </Frame>
</Frame>`, { parentId: desktop.id })

const m = await renderJSX(graph, `
return <Frame name="Mobile Home" w={390} h={844} bg="#FFFFFF" flex="col" gap={20} p={24}>
  <Text name="Mobile Title" size={28} color="#111111" ${FONT}>移动端首页 Mobile Home</Text>
  <Text name="Mobile Empty" size={18} color="#666666" ${FONT}>空状态 Empty</Text>
  <Frame name="Primary Button" w={200} h={48} bg="#1A73E8" flex="row" items="center" justify="center">
    <Text name="Mobile Button" size={18} color="#FFFFFF" ${FONT}>确认 Confirm</Text>
  </Frame>
</Frame>`, { parentId: mobile.id })

graph.applyDerivedLayoutDuring(() => computeAllLayouts(graph))
const ids = [d[0].id, m[0].id, comp.id, inst.id]
const status = await prepareGraphFonts(graph, ids)
const requirements = collectGraphFontRequirements(graph, ids)

const report = {
  pages: graph.getPages().map((p) => ({ id: p.id, name: p.name, children: p.childIds.length })),
  component: { id: comp.id, type: graph.getNode(comp.id)?.type, name: graph.getNode(comp.id)?.name },
  instance: { id: inst.id, type: graph.getNode(inst.id)?.type, componentId: graph.getNode(inst.id)?.componentId },
  sizes: {
    desktop: [graph.getNode(d[0].id)?.width, graph.getNode(d[0].id)?.height],
    mobile: [graph.getNode(m[0].id)?.width, graph.getNode(m[0].id)?.height],
  },
  fonts: {
    faithful: status.faithful,
    issues: status.issues,
    faces: status.faces?.map((f) => ({ family: f.family, source: f.source, status: f.status })),
  },
  missingScripts: missingGraphFontScripts(requirements),
  missingScriptsStrict: missingGraphFontScripts(requirements, { treatUnknownCoverageAsMissing: true }),
  perTextNode: requirements.nodes.filter((n) => n.type === 'TEXT').map((n) => ({
    name: n.name, chars: n.characters?.slice(0, 40), needed: textFallbackScriptsWithoutCoverage(n),
  })),
}

for (const [label, id] of [['desktop', d[0].id], ['mobile', m[0].id]]) {
  const res = await io.exportContent('png', { graph, target: { scope: 'node', nodeId: id } }, { scale: 1 })
  const p = resolve(OUT, `fixture-${label}.png`)
  await writeFileAtomic(p, res.data, { symlink: 'follow' })
  report[label + 'Png'] = { bytes: (await stat(p)).size, warnings: res.warnings ?? [] }
}
const fig = await io.writeDocument('fig', graph, { renderThumbnail: true })
const figPath = resolve(OUT, 'ui.fig')
await writeFileAtomic(figPath, fig.data, { symlink: 'follow' })
report.fig = { bytes: (await stat(figPath)).size }
report.fontBytes = buf.length
report.networkRequests = net.map((n) => n.join(' '))
console.log(JSON.stringify(report, null, 2))
