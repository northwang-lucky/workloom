/**
 * dsh-workloom 的受限写执行器 write/edit 范围守卫（机制强制面）。
 *
 * 设计意图：
 * - 受限写角色（WRITE_GUARDED_ROLES：researcher/judger）只允许写 `<cwd>/.workloom/`
 *   内路径：插件激活时经 ctx.tools.guard 注册一次守卫，按派发登记的子会话身份
 *   识别（executor.ts 派发成功时加入，不移除）；
 * - dsh 重启后内存身份集为空：任一触发点（守卫判定或派发登记）按项目懒
 *   重建——遍历非归档任务全部受守卫角色的 dispatches（记录值经兼容读归一，
 *   历史旧 research/review 记录同样识别），不区分活跃/已结算；
 *   登记路径缺失集合时先重建再加入新 id，防止新派发先到以空集占位导致
 *   旧子会话失守（等价「插件激活时重建」的持久化语义）；
 * - write/edit 均判 execution.arguments.file_path（DSH 文件工具参数名）；
 *   越界返回英文拒绝串（含路径与允许域，ERR_PREFIX.executor 前缀），其余
 *   调用返回 undefined（放行）；bash 路径绕过记为已知边界，不根治。
 */

import { join, resolve, sep } from 'node:path'

import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-tools'

import {
  ERR_PREFIX,
  EXECUTOR_ROLES,
  findWorkloomRoot,
  tryNormalizeExecutorRole,
  WORKLOOM_DIR,
} from '@workloom-ai/core'
import { scanDispatchRecords } from './dispatch-scan.ts'

/** 受守卫约束的工具名（DSH 文件工具；其余工具一律放行）。 */
const WRITE_TOOL = 'write'
const EDIT_TOOL = 'edit'

/** 守卫侧角色归一：core 值域优先，未命中再认第六角色。 */
function normalizeGuardRole(value: unknown): string | null {
  const normalized = tryNormalizeExecutorRole(value)
  if (normalized !== null) return normalized
  return value === EXECUTOR_ROLES.UI_DESIGNER ? EXECUTOR_ROLES.UI_DESIGNER : null
}

/** 受写守卫的角色集合（researcher 写调研产物、judger 写审查报告，均限 .workloom/ 内）。 */
export const WRITE_GUARDED_ROLES: readonly string[] = Object.freeze([
  EXECUTOR_ROLES.RESEARCHER,
  EXECUTOR_ROLES.JUDGER,
])

/** 守卫入参（官方 ToolExecution；agent 携带会话 cwd 供项目根定位）。 */
export type WriteGuardExecution = ToolExecution

/** UI Designer 写守卫条目（按派发 taskRelPath 收敛到主任务 design/authoring/）。 */
export interface DesignGuardChild {
  /** 项目根。 */
  root: string
  /** 派发时记录的任务相对路径。 */
  taskRelPath: string
}

/** 守卫状态：项目根 → 受限写子代理 id 集；UI Designer childId → 任务归属。 */
export interface WriteGuardState {
  byRoot: Map<string, Set<string>>
  byChild: Map<string, DesignGuardChild>
}
/** 创建空的守卫状态（每插件激活一份；重启后按项目懒重建）。 */
export function createWriteGuardState(): WriteGuardState {
  return { byRoot: new Map(), byChild: new Map() }
}

/**
 * 从项目 task.json dispatches 重建受限写子代理 id 集（纯函数，可单测）。
 * 扫描经 dispatch-scan 共享实现（非归档任务全量派发记录，坏 JSON 与缺字段
 * 防御内置），收集角色（经兼容读归一，历史旧 research/review 记录同样识别）
 * ∈ WRITE_GUARDED_ROLES 且 childId 非空的 childId；归一落空的脏值不入结果集
 * （过滤重建面语义分面 R3-4：跳过并加 WARNING，单条脏记录不中断全项目重建）。
 * @param root 项目根
 * @returns 重建的受限写子代理 id 集（可能为空集）
 */
export function rebuildWriteGuardChildIds(root: string): Set<string> {
  const ids: Set<string> = new Set()
  for (const { dispatch } of scanDispatchRecords(root)) {
    const role = normalizeGuardRole(dispatch.kind)
    if (role === null) {
      if ('kind' in dispatch) {
        console.warn(
          `${ERR_PREFIX.executor}: WARNING: write-guard rebuild skipped a dispatch record ` +
            `with an unknown executor role: ${String(dispatch.kind)}`,
        )
      }
      continue
    }
    const childId = dispatch.childId
    if (WRITE_GUARDED_ROLES.includes(role) && typeof childId === 'string' && childId !== '') {
      ids.add(childId)
    }
  }
  return ids
}

/**
 * 从项目任务 dispatches 重建 UI Designer 写守卫归属（childId → taskRelPath）。
 * 角色经兼容读归一，历史旧 kind 记录同样识别；冷重启后无任何内存登记时据此恢复。
 * @param root 项目根
 * @returns childId → taskRelPath 映射
 */
export function rebuildDesignGuardChildren(root: string): Map<string, string> {
  const rebuilt = new Map<string, string>()
  for (const { taskRelPath, dispatch } of scanDispatchRecords(root)) {
    const role = normalizeGuardRole(dispatch.kind)
    const childId = dispatch.childId
    if (role !== EXECUTOR_ROLES.UI_DESIGNER || typeof childId !== 'string' || childId === '') continue
    rebuilt.set(childId, taskRelPath)
  }
  return rebuilt
}

/**
 * 登记一次 UI Designer 派发成功的子代理（不移除）；冷重启后首个判定先重建再补登。
 */
export function registerDesignGuardChild(
  state: WriteGuardState,
  root: string,
  childId: string,
  taskRelPath: string,
): void {
  if (!state.byChild.has(childId)) {
    for (const [id, rel] of rebuildDesignGuardChildren(root)) {
      if (!state.byChild.has(id)) state.byChild.set(id, { root, taskRelPath: rel })
    }
  }
  state.byChild.set(childId, { root, taskRelPath })
}

/**
 * 登记一次受限写角色派发成功的子代理 id（不移除）。
 * 集合缺失时先按任务记录重建再加入新 id——防止重启后新派发先到、
 * 以仅含新 id 的空集占位导致懒重建永不触发（旧子会话失守）。
 */
export function registerWriteGuardChild(
  state: WriteGuardState,
  root: string,
  childId: string,
): void {
  let ids = state.byRoot.get(root)
  if (ids === undefined) {
    ids = rebuildWriteGuardChildIds(root)
    state.byRoot.set(root, ids)
  }
  ids.add(childId)
}

/**
 * 组装受限写执行器的 write/edit 守卫（ToolGuard 形状）：仅当 execution.name ∈
 * {write, edit} 且 execution.agent.id 属于该项目受限写子代理集时判定；
 * file_path 按子会话 cwd resolve 后必须落在 `<cwd>/.workloom/` 内，否则返回
 * 英文拒绝串；其余调用返回 undefined（放行）。
 * @param state 守卫状态
 * @returns ToolGuard 形状函数
 */
export function confinedWriteGuard(
  state: WriteGuardState,
): (execution: Readonly<WriteGuardExecution>) => string | undefined {
  return (execution) => {
    if (execution.name !== WRITE_TOOL && execution.name !== EDIT_TOOL) return undefined
    const agentId = execution.agent?.id
    if (agentId === undefined || agentId === '') return undefined
    const cwd = execution.agent?.session?.header?.cwd
    if (cwd === undefined || cwd === '') return undefined
    // 按 cwd 定位项目根：取不到（非 workloom 项目）不判定（放行，非本项目场景）。
    const found = findWorkloomRoot(cwd)
    if (found === null) return undefined
    const root = found.root
    // UI Designer：写/edit 仅限派发任务 design/authoring/；冷重启按 dispatches 懒重建。
    if (!state.byChild.has(agentId)) {
      for (const [id, rel] of rebuildDesignGuardChildren(root)) {
        if (!state.byChild.has(id)) state.byChild.set(id, { root, taskRelPath: rel })
      }
    }
    const designEntry = state.byChild.get(agentId)
    if (designEntry !== undefined) {
      const filePath = (execution.arguments as { file_path?: unknown } | null | undefined)?.file_path
      if (typeof filePath !== 'string' || filePath === '') {
        return `${ERR_PREFIX.executor}: write/edit requires a file_path argument; paths outside design/authoring/ are denied`
      }
      const resolved = resolve(cwd, filePath)
      const domain = resolve(root, WORKLOOM_DIR, designEntry.taskRelPath, 'design', 'authoring')
      if (resolved !== domain && !resolved.startsWith(domain + sep)) {
        return `${ERR_PREFIX.executor}: write/edit denied for this workloom executor: ${resolved} is outside the allowed ${domain}/ directory`
      }
      return undefined
    }
    // 重启存活：项目身份集缺失时按任务记录懒重建（不区分活跃/已结算）。
    let ids = state.byRoot.get(root)
    if (ids === undefined) {
      ids = rebuildWriteGuardChildIds(root)
      state.byRoot.set(root, ids)
    }
    if (!ids.has(agentId)) return undefined
    // 越界判定：file_path 按子会话 cwd resolve，必须落在 <cwd>/.workloom/ 内。
    const filePath = (execution.arguments as { file_path?: unknown } | null | undefined)?.file_path
    if (typeof filePath !== 'string' || filePath === '') {
      return `${ERR_PREFIX.executor}: write/edit requires a file_path argument; paths outside the project .workloom/ directory are denied`
    }
    const resolved = resolve(cwd, filePath)
    const domain = join(cwd, WORKLOOM_DIR)
    if (resolved !== domain && !resolved.startsWith(domain + sep)) {
      return `${ERR_PREFIX.executor}: write/edit denied for this workloom executor: ${resolved} is outside the allowed ${domain}/ directory`
    }
    return undefined
  }
}

/* ---- 插件激活时注册一次（模块级状态；executor.ts 接线） ---- */

/** 插件级守卫状态（模块单例；重启后按项目懒重建，不移除登记）。 */
const pluginGuardState = createWriteGuardState()

/** 插件激活时注册受限写守卫（一次；卸载由 ctx.tools.guard 的 disposer 处理）。 */
export function registerWriteGuard(ctx: Context): void {
  ctx.tools.guard(confinedWriteGuard(pluginGuardState))
}

/** 受限写角色派发成功时登记子会话 id（executor.ts 派发路径；不移除）。 */
export function registerWriteGuardChildId(root: string, childId: string): void {
  registerWriteGuardChild(pluginGuardState, root, childId)
}

/** UI Designer 派发成功时登记其任务归属（executor.ts 派发路径；不移除）。 */
export function registerDesignGuardChildId(root: string, childId: string, taskRelPath: string): void {
  registerDesignGuardChild(pluginGuardState, root, childId, taskRelPath)
}
