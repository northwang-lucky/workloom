/**
 * workspace/doctor-confirm-rules：doctor 的确认完整性规则（只读）。
 *
 * 设计意图：
 * - 从 doctor-check-rules 迁出，独立持确认类规则：缺 PRD 告警只保留 manual
 *   （semi 的 PRD 由自动记录提供，不再做事后缺 PRD 告警）；PLAN 缺失、自动
 *   记录审计快照、评审轨道矛盾态三条沿用原语义；
 * - 设计确认走共享设计态读取：旧格式 null 字段零新增告警；新流程标记
 *   （alignment.source=auto 且 autonomy=semi）的设计任务缺设计确认时告警；
 *   已有设计确认与 manifest 版本不符时在任何自治度下都告警；
 * - 设计态/manifest 不可读只产出可判定 issue，不让整个 doctor 崩溃；
 *   doctor 只读报告，不修复、不迁移历史任务。
 */

import { join } from 'node:path'

import { readDesignConfirmationState } from '../task/design/confirmation.ts'
import { DESIGN_MODES } from '../task/design/model.ts'
import { readTaskFileOrNull } from '../task/storage/index.ts'
import { AUTONOMY, MODES, PLAN_REVIEW_PHASES, STAGES } from '../task/state/index.ts'

import { insideWorkloom } from './locate.js'
import { makeIssue } from './doctor-tasks.ts'

import type { TaskStageValue } from '../task/state/index.ts'
import type { DoctorIssue, DoctorTaskNode } from './doctor-types.ts'

/** 已过对齐期的主线阶段（planning 及之后；archived 不追溯）。 */
export const POST_ALIGNING_STAGES: readonly TaskStageValue[] = [
  STAGES.PLANNING,
  STAGES.IMPLEMENTING,
  STAGES.CHECKING,
  STAGES.ORCHESTRATING,
  STAGES.INTEGRATING,
]

/** 确认类 issue 的 task.json 相对路径（doctor 展示用）。 */
function taskJsonRelPath(taskRelPath: string): string {
  return join(taskRelPath, 'task.json')
}

/** 组装一条确认完整性 issue（内部）。 */
function confirmIssue(
  node: DoctorTaskNode,
  title: string,
  message: string,
  hint: string,
): DoctorIssue {
  return makeIssue({
    code: 'confirm-completeness',
    title,
    severity: 'warn',
    task: node.relPath,
    message,
    path: taskJsonRelPath(node.relPath),
    fixable: false,
    hint,
  })
}

/**
 * 检查确认完整性：缺 PRD 只告警 manual；standard 非容器进入实现期缺 PLAN 告警；
 * 自动记录缺 autonomy 快照、PLAN 确认但评审轨道未 clean、新流程设计确认缺失或
 * 版本不一致均告警。归档任务不追溯（历史快照）。
 * @param projectRoot 项目根（读取 prd.md 与 design/manifest.json）
 * @param nodes 任务扫描节点
 * @returns issue 列表
 */
export function checkConfirmCompleteness(
  projectRoot: string,
  nodes: DoctorTaskNode[],
): DoctorIssue[] {
  const issues: DoctorIssue[] = []
  for (const node of nodes) {
    if (node.archived || node.view === null) continue
    const view = node.view
    if (
      view.alignment === null &&
      view.mode !== MODES.LIGHT &&
      view.autonomy === AUTONOMY.MANUAL &&
      POST_ALIGNING_STAGES.includes(view.stage)
    ) {
      issues.push(
        confirmIssue(
          node,
          'Missing PRD confirmation',
          `task passed aligning (stage: ${view.stage}, autonomy: ${view.autonomy}) without a PRD confirmation record`,
          'Record the PRD confirmation via workloom_task_align action=confirm, or inspect task.json overrides for a force bypass.',
        ),
      )
    }
    if (
      view.planConfirmation === null &&
      view.mode === MODES.STANDARD &&
      (view.stage === STAGES.IMPLEMENTING || view.stage === STAGES.CHECKING)
    ) {
      issues.push(
        confirmIssue(
          node,
          'Missing PLAN confirmation',
          `task entered ${view.stage} without a PLAN confirmation record`,
          'Record the PLAN confirmation via workloom_task_align target=plan action=confirm after the Judger review track is clean.',
        ),
      )
    }
    // 自动记录的确认必须携带 autonomy 审计快照（source 缺失属旧记录，容忍）。
    for (const [field, record] of [
      ['alignment', view.alignment],
      ['planConfirmation', view.planConfirmation],
      ['designConfirmation', view.designConfirmation],
    ] as const) {
      if (
        record !== null &&
        record.source === 'auto' &&
        (typeof record.autonomy !== 'string' || record.autonomy === '')
      ) {
        issues.push(
          confirmIssue(
            node,
            'Auto confirmation missing autonomy snapshot',
            `${field} is auto-recorded but carries no autonomy snapshot`,
            'Auto-recorded confirmations must carry source and autonomy audit fields; re-record the confirmation.',
          ),
        )
      }
    }
    if (
      view.planConfirmation !== null &&
      view.planReview !== PLAN_REVIEW_PHASES.NONE &&
      view.planReview !== PLAN_REVIEW_PHASES.CLEAN
    ) {
      issues.push(
        confirmIssue(
          node,
          'PLAN confirmed while review track not clean',
          `planConfirmation is recorded but the plan review track is "${view.planReview}" (expected clean)`,
          'The PLAN confirmation requires the plan-review-clean guard; inspect the planReview track record.',
        ),
      )
    }
    issues.push(...collectDesignConfirmIssues(projectRoot, node))
  }
  return issues
}

/**
 * 设计确认类 issue（内部）：只在能读到设计态时判定；读取失败给一条可判定 issue。
 * 旧格式缺 designConfirmation 字段且无新流程标记时零新增告警。
 */
function collectDesignConfirmIssues(projectRoot: string, node: DoctorTaskNode): DoctorIssue[] {
  const view = node.view
  if (view === null) return []
  const prd = readTaskFileOrNull(projectRoot, node.relPath, 'prd.md')
  if (prd === null) return []

  let state
  try {
    state = readDesignConfirmationState(prd, insideWorkloom(projectRoot, node.relPath))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return [
      confirmIssue(
        node,
        'Design confirmation state unreadable',
        `design confirmation state could not be read: ${message}`,
        'Inspect prd.md and design/manifest.json; doctor reports the problem and never repairs it.',
      ),
    ]
  }
  const draft = state.draft
  const designTask =
    draft !== null && (draft.mode === DESIGN_MODES.REQUIRED || draft.mode === DESIGN_MODES.EXISTING)
  const confirmation = view.designConfirmation

  // 新流程标记：semi 自动 PRD 已记录但设计确认缺失（仅设计任务）。
  if (
    designTask &&
    confirmation === null &&
    view.alignment !== null &&
    view.alignment.source === 'auto' &&
    view.alignment.autonomy === AUTONOMY.SEMI
  ) {
    return [
      confirmIssue(
        node,
        'Missing design confirmation',
        'semi design task auto-recorded the PRD without a human design confirmation',
        'Run workloom_task_align with target=design action=confirm before auto-recording the PRD.',
      ),
    ]
  }
  // 已有设计确认：任何自治度下都与当前 manifest 比对版本。
  if (confirmation !== null && state.manifest !== null && confirmation.designRevision !== state.manifest.revision) {
    return [
      confirmIssue(
        node,
        'Design confirmation revision mismatch',
        `design confirmation revision ${confirmation.designRevision} does not match manifest revision ${state.manifest.revision}`,
        'Re-run workloom_task_align target=design action=confirm against the current design revision.',
      ),
    ]
  }
  return []
}
