import { test } from 'node:test'
import assert from 'node:assert/strict'

import { translateForkContinueError } from '../src/dispatch/executor-receipt.ts'

test('fork 续用拒绝：新旧 DSH 文案均转译为重新派发提示', () => {
  const fragments = [
    'belongs to another parent session',
    'target belongs to another subagent tree',
    'is not a member of this subagent tree',
  ]

  for (const fragment of fragments) {
    const upstream = new Error(`upstream rejected: ${fragment}`)
    const translated = translateForkContinueError(upstream)
    assert.ok(translated instanceof Error)
    assert.match(translated.message, /Dispatch a fresh executor instead/)
    assert.equal(translated.cause, upstream)
  }
})

test('fork 续用拒绝：其他错误原样透传', () => {
  const upstream = new Error('executor child session is busy')
  assert.equal(translateForkContinueError(upstream), upstream)
})
