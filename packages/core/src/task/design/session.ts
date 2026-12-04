/**
 * task/design/session：UI Designer 可编辑快照的 ownerSession 与 fallbackOf 链校验。
 *
 * 设计意图：
 * - ownerSession 专指 UI Designer childId，与 case.designSession 无关；
 * - revise 只认同 childId 或 task.json dispatches 中经 fallbackOf 可达 ownerSession 的
 *   会话（与 CASE 设计会话链同一哲学），无链一律拒绝；
 * - existing/reference 快照没有 ownerSession，不参与可编辑会话校验。
 */

import { tryNormalizeExecutorRole } from '../../dispatch/executor-roles.ts'
import { EXECUTOR_ROLES } from '../../dispatch/executor-roles.ts'
import { readTaskRecord } from '../storage/index.ts'
import type { TaskRecord } from '../storage/index.ts'
import type { DesignManifest } from './model.ts'
import { DESIGN_POLICY_ERROR_CODES, DesignServiceError } from './policy.ts'

/** 链路上承认的角色（归一后比较，兼容旧 kind 值）。 */
const UI_DESIGNER_ROLE = EXECUTOR_ROLES.UI_DESIGNER

/**
 * 读取任务记录（会话链的唯一数据来源）。
 * @param root 项目根
 * @param taskRelPath 任务相对路径
 * @returns 任务记录，或 null（读取失败由调用方 fail loud）
 */
export function readTaskForSession(root: string, taskRelPath: string): TaskRecord | null {
  const [err, task] = readTaskRecord(root, taskRelPath)
  if (err !== null || task === null) return null
  return task
}

/**
 * 从 from 会话沿 dispatches 的 fallbackOf 链是否能到达 target 会话。
 * @param task 任务记录
 * @param from 起始 childId
 * @param target 目标 childId（ownerSession）
 * @returns 可达时 true
 */
export function sessionChainReaches(task: TaskRecord, from: string, target: string): boolean {
  if (from === target) return true
  const seen = new Set<string>()
  let current = from
  while (current !== '' && !seen.has(current)) {
    seen.add(current)
    const link = task.dispatches.find(
      (entry) =>
        tryNormalizeExecutorRole(entry.kind) === UI_DESIGNER_ROLE &&
        entry.childId === current &&
        typeof entry.fallbackOf === 'string' &&
        entry.fallbackOf !== '',
    )
    if (link === undefined || link.fallbackOf === undefined) return false
    if (link.fallbackOf === target) return true
    current = link.fallbackOf
  }
  return false
}

/**
 * 校验 revise 的子会话身份：必须等于 ownerSession 或经 fallbackOf 链可达。
 * @param task 任务记录
 * @param manifest 当前 manifest
 * @param childId 调用方 childId
 */
export function assertReviseSession(
  task: TaskRecord,
  manifest: DesignManifest,
  childId: string | undefined,
): void {
  if (typeof childId !== 'string' || childId.trim() === '') {
    throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.SESSION_REJECTED, 'revise requires a non-empty childId')
  }
  if (manifest.ownerSession === null) {
    throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.SESSION_REJECTED, 'manifest has no editable ownerSession')
  }
  if (!sessionChainReaches(task, childId, manifest.ownerSession)) {
    throw new DesignServiceError(
      DESIGN_POLICY_ERROR_CODES.SESSION_REJECTED,
      'childId is neither the ownerSession nor linked by fallbackOf',
    )
  }
}
