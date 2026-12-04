/**
 * design-model 单测：设计草稿声明三模式解析、重复/非法字段的稳定 issue code、
 * 确认态 revision 正整数校验，以及 manifest 唯一指针与不可变快照路径模型。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  DESIGN_ACTIONS,
  DESIGN_ISSUE_CODES,
  DESIGN_MODES,
  DESIGN_PATHS,
  designSnapshotDir,
  designSnapshotManifest,
  parseConfirmationRevision,
  parseDesignDraft,
} from '../src/task/design/model.ts'
import { collectDraftIssues, readDesignDraft } from '../src/task/design/prd.ts'

/** 取 issue code 列表（断言稳定 code，不依赖文案）。 */
function codes(issues: readonly { code: string }[]): string[] {
  return issues.map((issue) => issue.code)
}

test('parseDesignDraft：required 草稿无 revision 可解析，source 缺省 design/ui.fig', () => {
  const result = parseDesignDraft('Mode: required')
  assert.deepEqual(codes(result.issues), [])
  assert.ok(result.draft)
  assert.equal(result.draft.mode, DESIGN_MODES.REQUIRED)
  assert.equal(result.draft.source, 'design/ui.fig')
  assert.equal(result.draft.reason, null)
  assert.equal(result.draft.revision, null)
})

test('parseDesignDraft：三种模式各自必填字段满足时通过', () => {
  const existing = parseDesignDraft('- Mode: existing\n- Source: ../shared/design')
  assert.deepEqual(codes(existing.issues), [])
  assert.equal(existing.draft?.mode, DESIGN_MODES.EXISTING)
  assert.equal(existing.draft?.source, '../shared/design')

  const none = parseDesignDraft('Mode: none\nReason: text-only change')
  assert.deepEqual(codes(none.issues), [])
  assert.equal(none.draft?.mode, DESIGN_MODES.NONE)
  assert.equal(none.draft?.reason, 'text-only change')
  assert.equal(none.draft?.source, null)

  const required = parseDesignDraft('Mode: required\nSource: design/custom.fig\nRevision: 4')
  assert.deepEqual(codes(required.issues), [])
  assert.equal(required.draft?.source, 'design/custom.fig')
  // 草稿阶段允许 revision 缺省，提供时保留原始串但不校验。
  assert.equal(required.draft?.revision, '4')
})

test('parseDesignDraft：非法 mode 返回 DESIGN_MODE_INVALID', () => {
  const result = parseDesignDraft('Mode: maybe\nSource: design/ui.fig')
  assert.deepEqual(codes(result.issues), [DESIGN_ISSUE_CODES.MODE_INVALID])
  assert.equal(result.draft, null)
})

test('parseDesignDraft：缺 mode 返回 DESIGN_MODE_MISSING，不从标题或正文推断', () => {
  const result = parseDesignDraft('- pages and IA\n- 新增设置页')
  assert.deepEqual(codes(result.issues), [DESIGN_ISSUE_CODES.MODE_MISSING])
  assert.equal(result.draft, null)
})

test('parseDesignDraft：重复字段返回 DESIGN_FIELD_DUPLICATE', () => {
  const result = parseDesignDraft('Mode: required\nMode: none')
  assert.deepEqual(codes(result.issues), [DESIGN_ISSUE_CODES.FIELD_DUPLICATE])
  assert.equal(result.draft, null)
})

test('parseDesignDraft：existing 缺 source 返回 DESIGN_SOURCE_REQUIRED', () => {
  const result = parseDesignDraft('Mode: existing')
  assert.deepEqual(codes(result.issues), [DESIGN_ISSUE_CODES.SOURCE_REQUIRED])
  assert.equal(result.draft, null)
})

test('parseDesignDraft：none 缺 reason 返回 DESIGN_REASON_REQUIRED', () => {
  const result = parseDesignDraft('Mode: none')
  assert.deepEqual(codes(result.issues), [DESIGN_ISSUE_CODES.REASON_REQUIRED])
  assert.equal(result.draft, null)
})

test('parseConfirmationRevision：正整数通过，0/负数/非数字/空返回稳定 issue code', () => {
  assert.deepEqual(parseConfirmationRevision('1').revision, 1)
  assert.deepEqual(parseConfirmationRevision('12').revision, 12)
  assert.equal(parseConfirmationRevision('12').issue, null)
  for (const bad of [undefined, null, '', '0', '-1', '1.5', 'abc', ' 3 ']) {
    const result = parseConfirmationRevision(bad)
    assert.equal(result.revision, null, `revision "${bad}" must be rejected`)
    assert.equal(result.issue?.code, DESIGN_ISSUE_CODES.REVISION_INVALID)
  }
})

test('readDesignDraft/collectDraftIssues：仅从 prd 的 UI Design 小节读取草稿', () => {
  const prd = [
    '# Task',
    '',
    '## Context',
    '',
    '## UI Design',
    '',
    '- Mode: required',
    '- Source: design/ui.fig',
    '',
    '## Notes',
    '',
    '- note',
  ].join('\n')
  const result = readDesignDraft(prd)
  assert.deepEqual(codes(result.issues), [])
  assert.equal(result.draft?.mode, DESIGN_MODES.REQUIRED)
  assert.deepEqual(codes(collectDraftIssues(prd)), [])

  // 无 UI Design 小节：MODE_MISSING，不从标题推断。
  const noSection = readDesignDraft('# Required UI task\n\n## Notes\n\n- Mode: none\n')
  assert.deepEqual(codes(noSection.issues), [DESIGN_ISSUE_CODES.MODE_MISSING])
})

test('manifest 模型：唯一指针、不可变快照路径与五动作常量钉住', () => {
  assert.equal(DESIGN_PATHS.pointer, 'design/manifest.json')
  assert.equal(DESIGN_PATHS.versionsDir, 'design/versions')
  assert.equal(designSnapshotDir(3), 'design/versions/3')
  assert.equal(designSnapshotManifest(3), 'design/versions/3/manifest.json')
  assert.deepEqual(Object.values(DESIGN_ACTIONS), [
    'create',
    'revise',
    'adopt',
    'export',
    'inspect',
  ])
})
