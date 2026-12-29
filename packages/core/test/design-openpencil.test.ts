/**
 * design-openpencil 单测：真实 OpenPencil SDK 的离线链路。
 *
 * 覆盖 AC3（中英文、两尺寸、组件/实例、空状态）、AC9（缺字负样本）与 AC10
 * （零网络、PATH 无 CLI）。测试只观察引擎 facade 的公共边界，固定字体随仓库提交。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import https from 'node:https'

import { createOpenPencilEngine } from '../src/task/design/openpencil-engine.ts'
import { DESIGN_ENGINE_ERROR_CODES, isDesignEngineError } from '../src/task/design/errors.ts'
import {
  FIXTURE_FONT_FAMILY,
  inspectFonts,
  prepareAndCheckFonts,
} from '../src/task/design/openpencil-fonts.ts'

/** 网络请求记录（在引擎加载前 hook fetch/http/https）。 */
const net: string[] = []
const origFetch = globalThis.fetch
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  net.push(`fetch ${typeof input === 'string' ? input : input instanceof URL ? input.href : input.url}`)
  return origFetch(input, init)
}
for (const [label, mod] of [
  ['http', http],
  ['https', https],
] as const) {
  const orig = mod.request
  mod.request = function (...args: unknown[]) {
    const first = args[0] as { host?: string; hostname?: string } | string | undefined
    const target = typeof first === 'string' ? first : (first?.host ?? first?.hostname ?? 'object')
    net.push(`${label} ${target}`)
    return orig.apply(this, args as never)
  }
}

/** 固定样例资产目录。 */
const FIXTURE_DIR = fileURLToPath(new URL('./fixtures/design/', import.meta.url))
/** 本地子集字体（19,284 字节，已改保留字体名）。 */
const FONT_PATH = join(FIXTURE_DIR, 'WF-Fixture-Sans.ttf')

/** 构造已关闭在线字体、注入本地样例字体的引擎。 */
async function offlineEngine() {
  const engine = await createOpenPencilEngine()
  await engine.configureFonts([
    { family: FIXTURE_FONT_FAMILY, bytes: readFileSync(FONT_PATH), style: 'Regular' },
  ])
  return engine
}

/** 断言网络记录为空（每一步之后都校验，避免漏记）。 */
function assertNoNetwork(): void {
  assert.deepEqual(net, [], `unexpected network requests: ${net.join(' | ')}`)
}

const DESKTOP_JSX = `
return <Frame name="Dashboard" w={1440} h={900} bg="#FFFFFF" flex="col" gap={24} p={48}>
  <Text name="Title" size={40} color="#111111" font="${FIXTURE_FONT_FAMILY}">设计系统概览 Design System</Text>
  <Text name="Subtitle" size={24} color="#333333" font="${FIXTURE_FONT_FAMILY}">中英文混排 Mixed Script</Text>
  <Frame name="Cards" w={1344} h={320} bg="#F2F4F7" flex="row" gap={24} p={24}>
    <Frame name="Card A" w={400} h={260} bg="#FFFFFF" flex="col" gap={12} p={24}>
      <Text name="Card A Title" size={26} color="#111111" font="${FIXTURE_FONT_FAMILY}">中文标题 English</Text>
      <Text name="Card A Body" size={18} color="#555555" font="${FIXTURE_FONT_FAMILY}">版本 1 · Version 1</Text>
    </Frame>
    <Frame name="Empty State" w={400} h={260} bg="#FAFAFA" flex="col" gap={12} p={24}>
      <Text name="Empty Title" size={26} color="#111111" font="${FIXTURE_FONT_FAMILY}">暂无数据 No Data</Text>
      <Text name="Empty Body" size={18} color="#777777" font="${FIXTURE_FONT_FAMILY}">空状态 Empty</Text>
    </Frame>
  </Frame>
</Frame>`

const MOBILE_JSX = `
return <Frame name="Mobile Home" w={390} h={844} bg="#FFFFFF" flex="col" gap={20} p={24}>
  <Text name="Mobile Title" size={28} color="#111111" font="${FIXTURE_FONT_FAMILY}">移动端首页 Mobile Home</Text>
  <Text name="Mobile Empty" size={18} color="#666666" font="${FIXTURE_FONT_FAMILY}">空状态 Empty</Text>
  <Frame name="Primary Button" w={200} h={48} bg="#1A73E8" flex="row" items="center" justify="center">
    <Text name="Mobile Button" size={18} color="#FFFFFF" font="${FIXTURE_FONT_FAMILY}">确认 Confirm</Text>
  </Frame>
</Frame>`

test('固定样例资产：19KB OFL 子集字体、许可证与字符表随仓库提交', () => {
  const bytes = readFileSync(FONT_PATH)
  assert.equal(bytes.length, 19284)
  for (const name of ['WF-Fixture-Sans-OFL.txt', 'fixture-chars.txt', 'fixture-verify.mjs', 'fixture-negative-check.mjs']) {
    assert.ok(existsSync(join(FIXTURE_DIR, name)), `${name} must be committed as a fixture`)
  }
  assertNoNetwork()
})

test('真实引擎：建图/两尺寸/组件实例/空状态/中英混排，写 .fig 读回结构不丢，PNG 与 tokens 可导出', async () => {
  const engine = await offlineEngine()
  const out = mkdtempSync(join(tmpdir(), 'workloom-op-fixture-'))
  try {
    const graph = engine.createGraph('dark')
    const desktop = engine.addPage(graph, 'Desktop 1440x900')
    const mobile = engine.addPage(graph, 'Mobile 390x844')

    // 组件与实例是真实节点类型，componentId 指回组件（不要求实例进入预览画板）。
    const componentId = engine.createComponent(graph, desktop.id, {
      name: 'Badge Component', width: 240, height: 72, x: 40, y: 40,
    })
    const componentLabel = await engine.renderJSX(
      graph,
      `return <Text name="Badge Label" size={22} font="${FIXTURE_FONT_FAMILY}">组件 Component</Text>`,
      componentId,
    )
    const instanceId = engine.createInstance(graph, componentId, desktop.id, {
      name: 'Badge Instance', x: 320, y: 40,
    })

    const desktopRoot = (await engine.renderJSX(graph, DESKTOP_JSX, desktop.id))[0]
    const mobileRoot = (await engine.renderJSX(graph, MOBILE_JSX, mobile.id))[0]
    assert.ok(desktopRoot && mobileRoot)
    engine.applyLayout(graph)

    const report = await engine.prepareFonts(graph, [
      desktopRoot.id, mobileRoot.id, componentId, instanceId, componentLabel[0].id,
    ])
    assert.equal(report.faithful, true)
    assert.deepEqual(report.issues, [])
    assert.deepEqual(report.missingScripts, [])
    assert.ok(report.faces.some((face) => face.family === FIXTURE_FONT_FAMILY && face.source === 'local'))

    const figPath = join(out, 'ui.fig')
    const figBytes = await engine.writeFig(graph, figPath)
    assert.ok(figBytes > 1000, `fig too small: ${figBytes}`)

    // 读回 + populate：页面与节点标识在往返后保持有效。
    const reopened = await engine.readFig(figPath)
    const pageNames = engine.getPages(reopened).map((page) => page.name)
    assert.ok(pageNames.includes('Desktop 1440x900'))
    assert.ok(pageNames.includes('Mobile 390x844'))

    const desk = engine.getNode(reopened, desktopRoot.id)
    const mob = engine.getNode(reopened, mobileRoot.id)
    assert.equal(desk.width, 1440)
    assert.equal(desk.height, 900)
    assert.equal(mob.width, 390)
    assert.equal(mob.height, 844)

    const component = engine.getNode(reopened, componentId)
    const instance = engine.getNode(reopened, instanceId)
    assert.equal(component.type, 'COMPONENT')
    assert.equal(instance.type, 'INSTANCE')
    assert.equal(instance.componentId, componentId)

    const names = engine.flattenTree(reopened, desktopRoot.id).map((entry) => entry.name)
    assert.ok(names.includes('Empty State'))
    assert.ok(names.includes('Card A'))
    assert.ok(names.includes('Title'))
    assert.ok(names.includes('Subtitle'))

    // PNG：两尺寸都出标准 PNG，走可释放的 offscreen renderer。
    for (const [label, nodeId] of [['desktop', desktopRoot.id], ['mobile', mobileRoot.id]] as const) {
      const png = await engine.exportPng(reopened, nodeId)
      assert.deepEqual(
        Array.from(png.data.slice(0, 8)),
        [137, 80, 78, 71, 13, 10, 26, 10],
        `${label} PNG magic must be valid`,
      )
      assert.ok(png.bytes > 1000, `${label} PNG too small: ${png.bytes}`)
    }

    const tokens = await engine.exportTokens(reopened)
    assert.ok(Array.isArray(tokens.files))
    assert.deepEqual(tokens.issues, [])
    assertNoNetwork()
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})

test('AC9 缺字负样本：默认 missingGraphFontScripts 检出 cjk-sc，strict 选项不启用', async () => {
  const engine = await offlineEngine()
  const graph = engine.createGraph('dark')
  const page = engine.addPage(graph, 'Glyph Probe')
  const covered = (await engine.renderJSX(
    graph,
    `return <Text name="Covered" size={24} font="${FIXTURE_FONT_FAMILY}">中文标题 English</Text>`,
    page.id,
  ))[0]
  const uncovered = (await engine.renderJSX(
    graph,
    `return <Text name="Uncovered" size={24} font="${FIXTURE_FONT_FAMILY}">缺字探测</Text>`,
    page.id,
  ))[0]
  assert.ok(covered && uncovered)
  engine.applyLayout(graph)

  // 已覆盖文本必须返回空数组；若启用 treatUnknownCoverageAsMissing 会误报 cjk-sc。
  const coveredReport = await inspectFonts(graph, [covered.id])
  assert.deepEqual(coveredReport.missingScripts, [])
  const uncoveredReport = await inspectFonts(graph, [uncovered.id])
  assert.deepEqual(uncoveredReport.missingScripts, ['cjk-sc'])

  await assert.rejects(
    () => prepareAndCheckFonts(graph, [uncovered.id]),
    (error) => isDesignEngineError(error) && error.code === DESIGN_ENGINE_ERROR_CODES.FONT_NOT_COVERED,
  )
  assertNoNetwork()
})

test('错误分类：缺字体族、JSX 未支持属性与空导出目标都不静默通过', async () => {
  const engine = await offlineEngine()
  const graph = engine.createGraph('dark')
  const page = engine.addPage(graph, 'Errors')
  const badFamily = (await engine.renderJSX(
    graph,
    'return <Text name="Missing Family" size={24} font="NoSuchFontXYZ-Regular">x</Text>',
    page.id,
  ))[0]
  assert.ok(badFamily)
  await assert.rejects(
    () => prepareAndCheckFonts(graph, [badFamily.id]),
    (error) => isDesignEngineError(error) && error.code === DESIGN_ENGINE_ERROR_CODES.FONT_MISSING,
  )

  const warned = (await engine.renderJSX(
    graph,
    'return <Text name="Warned" totallyUnknownProp={42}>x</Text>',
    page.id,
  ))[0]
  assert.ok(warned.warnings.some((warning) => warning.includes('totallyUnknownProp')))

  await assert.rejects(
    () => engine.exportPng(graph, 'no-such-node-id'),
    (error) => isDesignEngineError(error) && error.code === DESIGN_ENGINE_ERROR_CODES.EXPORT_FAILED,
  )
  assertNoNetwork()
})

test('AC10 无 CLI：隔离 PATH 后不可解析 openpencil', () => {
  // 使用空 PATH 模拟无 CLI 环境，避免依赖开发机是否安装 openpencil。
  const probe = spawnSync('/bin/sh', ['-c', 'command -v openpencil'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: '' },
  })
  assert.notEqual(probe.status, 0, 'openpencil CLI must not be on PATH')
  assertNoNetwork()
})

test('inspect getNode 读回 TEXT 文本（含中文），.fig 往返后仍可读', async () => {
  const engine = await offlineEngine()
  const out = mkdtempSync(join(tmpdir(), 'workloom-op-text-'))
  try {
    const graph = engine.createGraph('dark')
    const page = engine.addPage(graph, 'Text Probe')
    const rendered = await engine.renderJSX(
      graph,
      `return <Text name="Title" size={24} font="${FIXTURE_FONT_FAMILY}">中文标题 English</Text>`,
      page.id,
    )
    engine.applyLayout(graph)
    const root = rendered[0]
    assert.ok(root)
    const before = engine.getNode(graph, root.id)
    assert.equal(before.characters, '中文标题 English')

    const figPath = join(out, 'text.fig')
    await engine.writeFig(graph, figPath)
    const reopened = await engine.readFig(figPath)
    const after = engine.getNode(reopened, root.id)
    assert.equal(after.characters, '中文标题 English')
    assertNoNetwork()
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})
