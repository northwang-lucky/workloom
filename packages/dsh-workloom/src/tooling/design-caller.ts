/**
 * design-caller：workloom_design 调用者身份解析与 action 授权（adapter 侧 fail closed）。
 *
 * 设计意图：
 * - 完整 caller {role, childId, taskRelPath, stage} 从 exec.agent 推导：主会话由
 *   delegationDepth=0 + 回合任务解析，executor 由 dispatch-scan 按 childId 反查
 *   任务与角色（冷恢复路径），任一环缺失返回 null，不猜身份；
 * - 授权按 PRD R19 权限表逐格实现，叠加任务归属与阶段校验；schema 通过不能绕过
 *   执行授权；未知身份一律拒绝；
 * - 角色归一兼容旧 kind，但对第六角色 ui-designer 保留本地识别（本轮 core dist
 *   尚未重建，published 环境的 core 导出到位后由 core 值域天然覆盖）。
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { WORKLOOM_DIR, resolveTurnTask, tryNormalizeExecutorRole } from '@workloom-ai/core'
import { scanDispatchRecords, type ScannedDispatchRecord } from '../dispatch/dispatch-scan.ts'

/** 调用者身份（授权判定的完整输入）。 */
export interface DesignCaller {
  /** 项目根。 */
  root: string
  /** 主会话为 'main'，其余为归一后的 executor 角色。 */
  role: string
  /** 主会话为 null，executor 为 durable childId。 */
  childId: string | null
  /** 任务目录相对 .workloom 的路径。 */
  taskRelPath: string
  /** 任务当前阶段。 */
  stage: string
}

/** 身份解析源（默认实现从 exec.agent 与项目数据读取，测试可注入）。 */
export interface DesignCallerSource {
  /** 项目根。 */
  root: string
  /** executor 的 agent id（childId）。 */
  agentId?: string | null
  /** 委派深度；0 为主会话，>0 为 executor。 */
  delegationDepth: number
  /** 主会话回合缓存键。 */
  contextKey?: string | null
  /** 派发扫描（冷恢复注入点）。 */
  scan?: () => ScannedDispatchRecord[]
  /** 任务阶段读取（注入点）。 */
  readStage?: (taskRelPath: string) => string | null
  /** 主会话活跃任务解析（注入点）。 */
  resolveTurnTask?: (root: string, contextKey: string) => { taskRelPath?: string; stage?: string } | null
}

/** 稳定授权错误 code。 */
export const DESIGN_AUTH_ERROR_CODES = Object.freeze({
  UNAUTHORIZED: 'DESIGN_UNAUTHORIZED',
  UNKNOWN_IDENTITY: 'DESIGN_UNKNOWN_IDENTITY',
  CROSS_TASK: 'DESIGN_CROSS_TASK',
  STAGE_REJECTED: 'DESIGN_STAGE_REJECTED',
  BASE_REVISION: 'DESIGN_BASE_REVISION',
} as const)

/** 稳定授权错误。 */
export class DesignAuthorizationError extends Error {
  /** 稳定 code。 */
  readonly code: string
  /** 结构化附加信息。 */
  readonly detail?: unknown

  /** @param code 稳定 code @param message 英文文案 @param detail 附加信息 */
  constructor(code: string, message: string, detail?: unknown) {
    super(message)
    this.name = 'DesignAuthorizationError'
    this.code = code
    this.detail = detail
  }
}

/** 已知角色值域（含第六角色；主会话单独用 'main'）。 */
const KNOWN_ROLES = [
  'researcher', 'developer', 'frontend-developer', 'checker', 'judger', 'ui-designer',
] as const

/** 旧 kind 到本地角色的兜底映射（core dist 未重建时仍可识别历史记录）。 */
const LEGACY_ROLES: Readonly<Record<string, string>> = Object.freeze({
  research: 'researcher',
  implement: 'developer',
  frontend: 'frontend-developer',
  check: 'checker',
  review: 'judger',
})

/** PRD R19 权限表（未列角色与 action 组合一律拒绝）。 */
const ALLOWED: Readonly<Record<string, readonly string[]>> = Object.freeze({
  main: ['adopt', 'export', 'inspect'],
  'ui-designer': ['create', 'revise', 'export', 'inspect'],
  'frontend-developer': ['inspect'],
  checker: ['inspect'],
})

/** 各 action 允许的任务阶段（未知阶段一律拒绝）。 */
const ALLOWED_STAGES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  create: ['aligning'],
  revise: ['aligning', 'implementing'],
  adopt: ['aligning'],
  export: ['aligning', 'planning', 'implementing', 'checking'],
  inspect: ['aligning', 'planning', 'implementing', 'checking', 'completed', 'archived', 'orchestrating', 'integrating'],
})

/** 角色归一：优先 core 值域，未命中再走本地第六角色与旧 kind。 */
function normalizeRole(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return null
  const fromCore = tryNormalizeExecutorRole(value)
  if (fromCore !== null) return fromCore
  if ((KNOWN_ROLES as readonly string[]).includes(value)) return value
  return LEGACY_ROLES[value] ?? null
}

/** 默认任务阶段读取（只读 task.json，不经过 core dist 尚未导出的存储符号）。 */
function defaultReadStage(root: string, taskRelPath: string): string | null {
  try {
    const raw = readFileSync(join(root, WORKLOOM_DIR, taskRelPath, 'task.json'), 'utf8')
    const stage = (JSON.parse(raw) as { stage?: unknown }).stage
    return typeof stage === 'string' && stage !== '' ? stage : null
  } catch {
    return null
  }
}

/**
 * 解析调用者身份（失败返回 null，fail closed）。
 * @param source 解析源（含注入缝）
 * @returns 完整 caller 或 null
 */
export function resolveDesignCaller(source: DesignCallerSource): DesignCaller | null {
  const depth = source.delegationDepth ?? 0
  if (depth === 0) {
    const resolver = source.resolveTurnTask ?? ((root: string, contextKey: string) => resolveTurnTask(root, contextKey))
    const task = resolver(source.root, source.contextKey ?? '')
    if (task === null || typeof task.taskRelPath !== 'string' || task.taskRelPath === '') return null
    const stage = task.stage ?? (source.readStage ?? defaultReadStage)(source.root, task.taskRelPath)
    if (typeof stage !== 'string' || stage === '') return null
    return {
      root: source.root,
      role: 'main',
      childId: null,
      taskRelPath: task.taskRelPath,
      stage,
    }
  }

  if (typeof source.agentId !== 'string' || source.agentId === '') return null
  const scan = source.scan ?? (() => scanDispatchRecords(source.root))
  const match = scan().find((record) => record.dispatch.childId === source.agentId)
  if (match === undefined) return null
  const role = normalizeRole(match.dispatch.kind)
  if (role === null) return null
  const stage = (source.readStage ?? ((rel: string) => defaultReadStage(source.root, rel)))(match.taskRelPath)
  if (typeof stage !== 'string' || stage === '') return null
  return {
    root: source.root,
    role,
    childId: source.agentId,
    taskRelPath: match.taskRelPath,
    stage,
  }
}

/**
 * 按 PRD 权限表 + 任务归属 + 阶段校验 action（不通过即抛稳定错误）。
 * @param params caller、action 与工具参数中的 taskPath
 */
export function assertDesignActionAuthorized(params: {
  caller: DesignCaller | null
  action: string
  taskRelPath?: string | undefined
}): void {
  const { caller, action } = params
  if (caller === null || !isKnownCallerRole(caller.role)) {
    throw new DesignAuthorizationError(
      DESIGN_AUTH_ERROR_CODES.UNKNOWN_IDENTITY,
      'unrecognized design caller identity',
    )
  }
  if (!(ALLOWED[caller.role] ?? []).includes(action)) {
    throw new DesignAuthorizationError(
      DESIGN_AUTH_ERROR_CODES.UNAUTHORIZED,
      `role ${caller.role} is not authorized for design action ${action}`,
    )
  }
  if (params.taskRelPath !== undefined && params.taskRelPath !== caller.taskRelPath) {
    throw new DesignAuthorizationError(
      DESIGN_AUTH_ERROR_CODES.CROSS_TASK,
      `caller task ${caller.taskRelPath} does not match requested task ${params.taskRelPath}`,
    )
  }
  if (!(ALLOWED_STAGES[action] ?? []).includes(caller.stage)) {
    throw new DesignAuthorizationError(
      DESIGN_AUTH_ERROR_CODES.STAGE_REJECTED,
      `design action ${action} is not allowed in stage ${caller.stage}`,
    )
  }
}

/** 是否已知 caller 角色。 */
function isKnownCallerRole(role: string): boolean {
  return role === 'main' || (KNOWN_ROLES as readonly string[]).includes(role)
}
