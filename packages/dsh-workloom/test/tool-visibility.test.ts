import { test } from 'node:test'
import assert from 'node:assert/strict'

import type { Agent } from '@deepseek-ai/dsh-agent'

import { listVisibleToolNames } from '../src/dispatch/tool-visibility.ts'

const agent = { id: 'agent-1' } as Agent

test('工具可见性：DSH 0.3 优先使用 getAll', () => {
  const calls: string[] = []
  const names = listVisibleToolNames(
    {
      getAll: (scope) => {
        calls.push(`getAll:${scope.id}`)
        return [{ name: 'read' }, { name: 'apply_patch' }]
      },
      schemas: () => {
        throw new Error('schemas must not run when getAll exists')
      },
    },
    agent,
  )

  assert.deepEqual(names, ['read', 'apply_patch'])
  assert.deepEqual(calls, ['getAll:agent-1'])
})

test('工具可见性：DSH 0.2 回退使用 schemas', () => {
  const calls: string[] = []
  const names = listVisibleToolNames(
    {
      schemas: (scope) => {
        calls.push(`schemas:${scope.id}`)
        return [{ name: 'read' }, { name: 'write' }]
      },
    },
    agent,
  )

  assert.deepEqual(names, ['read', 'write'])
  assert.deepEqual(calls, ['schemas:agent-1'])
})
