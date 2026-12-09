/**
 * task/design/align：align target=design 的目标合法性与设计确认编排。
 *
 * 设计意图：
 * - 本模块把「设计目标能否确认」收在一处：复用共享设计态与当前自治度，
 *   不重算产物或版本；服务层（doc-review）只负责路由与传参；
 * - review 与 confirm 的每次调用只读一次设计态、收集一次问题并共享该聚合结果；
 *   状态机门禁仍在 confirmPrd 内独立读取最新状态，不复用本快照；
 * - 只向下依赖 state/index 的确认窄写口与值域、design/confirmation 的只读投影；
 *   任何 design 文件都不导入 doc-review，避免回边。
 */

import { insideWorkloom } from '../../workspace/locate.js'
import { AUTONOMY, confirmDesign } from '../state/index.ts'
import { readDesignConfirmationState } from './confirmation.ts'
import { DESIGN_MODES } from './model.ts'

import type { AutonomyValue, TaskView } from '../state/index.ts'
import type {
  TaskAlignmentRecord,
  TaskDesignConfirmationRecord,
  TaskPlanConfirmationRecord,
} from '../storage/index.ts'
import type { DesignConfirmationState } from './confirmation.ts'

/** 运行时错误前缀（英文文案）。 */
const ERR_PREFIX = 'workloom design align'

/** 设计目标问题（稳定 code + 英文文案，形状与 doc-review 的结构问题一致）。 */
export interface DesignTargetIssue {
  code: string
  message: string
}

/** collectDesignTargetIssues 入参（共享设计态 + 当前自治度）。 */
export interface CollectDesignTargetIssuesParams {
  state: DesignConfirmationState
  autonomy: AutonomyValue
}

/**
 * 收集 design 目标的问题：直接消费共享设计态的问题列表，再追加目标合法性与
 * autonomy=semi 检查；不重算产物与版本。
 */
export function collectDesignTargetIssues(params: CollectDesignTargetIssuesParams): DesignTargetIssue[] {
  const issues: DesignTargetIssue[] = params.state.issues.map((item) => ({
    code: item.code,
    message: item.message,
  }))
  if (params.autonomy !== AUTONOMY.SEMI) {
    issues.push({
      code: 'DESIGN_TARGET_AUTONOMY',
      message: 'target=design requires autonomy=semi',
    })
  }
  const draft = params.state.draft
  if (draft === null || (draft.mode !== DESIGN_MODES.REQUIRED && draft.mode !== DESIGN_MODES.EXISTING)) {
    issues.push({
      code: 'DESIGN_TARGET_NOT_APPLICABLE',
      message: 'target=design requires a required or existing design task',
    })
  }
  return issues
}

/** design review/confirm 的公共入参（prd 由服务层读一次后传入）。 */
export interface DesignAlignParams {
  root: string
  taskRelPath: string
  view: TaskView
  prd: string | null
}

/** design review 的共享快照（一次 read + collect 的产物）。 */
export interface DesignAlignSnapshot {
  prd: string | null
  issues: DesignTargetIssue[]
  confirmBlockers: string[]
  readyToConfirm: boolean
  state: DesignConfirmationState | null
}

/**
 * design review：只读设计态并收集目标问题（零写盘），一次调用内只 read + collect 一次。
 */
export function reviewDesignAlignment(params: DesignAlignParams): DesignAlignSnapshot {
  if (params.prd === null) {
    const issue = { code: 'PRD_MISSING', message: 'prd.md is missing' }
    return {
      prd: null,
      issues: [issue],
      confirmBlockers: [issue.message],
      readyToConfirm: false,
      state: null,
    }
  }
  const state = readDesignConfirmationState(params.prd, insideWorkloom(params.root, params.taskRelPath))
  const issues = collectDesignTargetIssues({ state, autonomy: params.view.autonomy })
  return {
    prd: params.prd,
    issues,
    confirmBlockers: issues.map((item) => item.message),
    readyToConfirm: issues.length === 0,
    state,
  }
}

/** design confirm 成功结果：设计凭据与当前 PRD/PLAN 凭据一并回给主会话。 */
export interface DesignConfirmResult {
  action: 'confirm'
  target: 'design'
  taskRelPath: string
  designConfirmation: TaskDesignConfirmationRecord
  alignment: TaskAlignmentRecord | null
  planConfirmation: TaskPlanConfirmationRecord | null
}

/** design confirm 入参（在公共入参之上带人工摘要）。 */
export interface ConfirmDesignAlignmentParams extends DesignAlignParams {
  summary?: string
}

/**
 * design confirm：目标就绪后调状态机窄写口写入人工设计确认（失败零写入）。
 * 设计版本由共享快照的当前 manifest 盖章，不复用服务层快照做状态机门禁。
 */
export function confirmDesignAlignment(params: ConfirmDesignAlignmentParams): DesignConfirmResult {
  const snapshot = reviewDesignAlignment(params)
  if (snapshot.issues.length > 0) {
    throw new Error(
      `${ERR_PREFIX}: confirm rejected: design content blockers:\n` +
        snapshot.confirmBlockers.map((blocker) => `- ${blocker}`).join('\n'),
    )
  }
  const summary = typeof params.summary === 'string' ? params.summary.trim() : ''
  if (summary === '') {
    throw new Error(
      `${ERR_PREFIX}: confirm rejected: a non-empty summary is required ` +
        '(record the coverage, key decisions, and the confirmation result)',
    )
  }
  const manifest = snapshot.state?.manifest
  if (manifest === null || manifest === undefined) {
    throw new Error(`${ERR_PREFIX}: confirm rejected: design manifest is missing`)
  }
  const [err, saved] = confirmDesign(params.root, params.taskRelPath, {
    summary,
    designRevision: manifest.revision,
  })
  if (err !== null || saved === null || saved.designConfirmation === null) {
    throw err ?? new Error(`${ERR_PREFIX}: confirm returned no result`)
  }
  return {
    action: 'confirm',
    target: 'design',
    taskRelPath: params.taskRelPath,
    designConfirmation: saved.designConfirmation,
    alignment: saved.alignment,
    planConfirmation: saved.planConfirmation,
  }
}
