#!/usr/bin/env node
// 崩溃夹具：在版本目录 rename 完成、顶层 manifest 原子提交之前终止子进程。
// 父测试据此断言 inspect 仍读到旧指针，且孤儿版本目录可清理。
import { createDesignService } from '../../../src/task/design/service.ts'

const [root, taskRelPath, baseRevision, childId, designNotes] = process.argv.slice(2)
if (root === undefined || taskRelPath === undefined || baseRevision === undefined) {
  console.error('Usage: node store-crash-child.mjs <root> <taskRelPath> <baseRevision> <childId> <designNotes>')
  process.exit(2)
}

const builder = async ({ designNotes: notes, assets }) => ({
  fig: Buffer.from(`FIG-${notes}`),
  designDoc: notes,
  previews: [{ name: 'preview.png', data: Buffer.from(`PNG-${notes}`) }],
  tokens: [{ name: 'tokens.json', data: '{}' }],
  assets,
})

const service = createDesignService(root, {
  builder,
  hooks: { afterSnapshotRename: () => process.exit(7) },
})

await service.revise({
  taskRelPath,
  baseRevision: Number(baseRevision),
  childId: childId ?? 'child-crash',
  designNotes: designNotes ?? 'crash attempt',
  mode: 'required',
})
process.exit(0)
