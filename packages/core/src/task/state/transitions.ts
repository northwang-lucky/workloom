/**
 * state/transitions：三模式主线迁移表（唯一事实源）与守卫键值域。
 *
 * 设计意图：
 * - TRANSITIONS 是三模式主线允许迁移与守卫条件的冻结迁移表，条目为
 *   {mode, from, to, guards}；轨道值（casePhase/planReview）不入主线表，由
 *   tracks 的 recordCasePhase/recordPlanReview 各自携带合法边表；
 * - GUARD_KEYS 是守卫注册表（guards.ts）与迁移表共用的键值域单源；
 * - 本文件只持表与键，不持守卫实现（实现在 guards.ts）。
 */

import type { TaskModeValue, TaskStageValue } from './values.ts'
import { MODES, STAGES } from './values.ts'

/** 守卫注册表键值域（守卫函数注册表在 guards.ts）。 */
export const GUARD_KEYS = Object.freeze([
  'prd-confirmed',
  'plan-confirmed',
  'plan-review-clean',
  'start-ready',
  'check-ready',
  'archive-ready',
  'light-dispatch',
  'ui-dispatch-ready',
  'case-approved',
  'case-execution-ready',
  'case-outcome-ready',
  'children-archived',
  'integration-case-passed',
  'design-version-ready',
  'parent-archive-forbidden',
] as const)

/** 守卫键类型。 */
export type GuardKey = (typeof GUARD_KEYS)[number]

/** 主线迁移表条目：{mode, from, to, guards}（冻结数组，唯一事实源）。 */
export interface TaskTransition {
  mode: TaskModeValue
  from: TaskStageValue
  to: TaskStageValue
  guards: readonly GuardKey[]
}

/** 迁移表守卫键列表的冻结辅助（表条目共用，保证 guards 数组不可变）。 */
function guards(...keys: GuardKey[]): readonly GuardKey[] {
  return Object.freeze(keys)
}

/**
 * 三模式主线迁移表：
 * - standard：aligning→planning→implementing→checking→completed→archived，
 *   completed→implementing 回边无守卫（集成期打回返工）；
 * - light：无 CASE 轨道，implementing→completed→archived（无 checking 边），
 *   completed→implementing 回边无守卫；
 * - parent：aligning→planning→orchestrating→integrating→archived（无 completed 边）。
 * completed-not-archived：completed 是"完成未归档"主线阶段，子任务在此停留等待
 * 父任务级联归档（standard/light 通用）；completed→archived 守卫与归档边一致。
 * 归档出口边（每模式归档前各阶段直达 archived）：保留旧 archiveTask 的逃生
 * 语义——任意在档阶段可归档（archive-ready 拦截无 check 凭据，force 豁免留痕；
 * case-outcome-ready 硬拦 RESULT 不成立），任务做大的出口是做完或归档重建。
 * 全部归档边另挂 parent-archive-forbidden 硬守卫：带 parent 的子任务只能随父
 * 级联归档，force 也不放行（父级联不调用子任务归档入口，不受影响）。
 * 轨道值不入本表；守卫实现在 GUARDS 注册表。
 */
export const TRANSITIONS: readonly TaskTransition[] = Object.freeze([
  { mode: MODES.STANDARD, from: STAGES.ALIGNING, to: STAGES.PLANNING, guards: guards('prd-confirmed') },
  { mode: MODES.STANDARD, from: STAGES.PLANNING, to: STAGES.IMPLEMENTING, guards: guards('prd-confirmed', 'plan-confirmed', 'start-ready', 'design-version-ready') },
  { mode: MODES.STANDARD, from: STAGES.IMPLEMENTING, to: STAGES.CHECKING, guards: guards('case-approved', 'check-ready', 'ui-dispatch-ready', 'case-outcome-ready') },
  { mode: MODES.STANDARD, from: STAGES.CHECKING, to: STAGES.COMPLETED, guards: guards('archive-ready', 'case-outcome-ready') },
  { mode: MODES.STANDARD, from: STAGES.CHECKING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'design-version-ready', 'parent-archive-forbidden') },
  { mode: MODES.STANDARD, from: STAGES.COMPLETED, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'design-version-ready', 'parent-archive-forbidden') },
  { mode: MODES.STANDARD, from: STAGES.COMPLETED, to: STAGES.IMPLEMENTING, guards: guards() },
  { mode: MODES.STANDARD, from: STAGES.ALIGNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'design-version-ready', 'parent-archive-forbidden') },
  { mode: MODES.STANDARD, from: STAGES.PLANNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'design-version-ready', 'parent-archive-forbidden') },
  { mode: MODES.STANDARD, from: STAGES.IMPLEMENTING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'design-version-ready', 'parent-archive-forbidden') },
  { mode: MODES.LIGHT, from: STAGES.ALIGNING, to: STAGES.PLANNING, guards: guards('prd-confirmed') },
  { mode: MODES.LIGHT, from: STAGES.PLANNING, to: STAGES.IMPLEMENTING, guards: guards('prd-confirmed', 'plan-confirmed', 'start-ready') },
  { mode: MODES.LIGHT, from: STAGES.IMPLEMENTING, to: STAGES.COMPLETED, guards: guards('archive-ready', 'case-outcome-ready') },
  { mode: MODES.LIGHT, from: STAGES.IMPLEMENTING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.LIGHT, from: STAGES.COMPLETED, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.LIGHT, from: STAGES.COMPLETED, to: STAGES.IMPLEMENTING, guards: guards() },
  { mode: MODES.LIGHT, from: STAGES.ALIGNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.LIGHT, from: STAGES.PLANNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.PARENT, from: STAGES.ALIGNING, to: STAGES.PLANNING, guards: guards('prd-confirmed') },
  { mode: MODES.PARENT, from: STAGES.PLANNING, to: STAGES.ORCHESTRATING, guards: guards('prd-confirmed', 'plan-confirmed', 'start-ready') },
  { mode: MODES.PARENT, from: STAGES.ORCHESTRATING, to: STAGES.INTEGRATING, guards: guards('children-archived') },
  { mode: MODES.PARENT, from: STAGES.INTEGRATING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'integration-case-passed', 'parent-archive-forbidden') },
  { mode: MODES.PARENT, from: STAGES.ALIGNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.PARENT, from: STAGES.PLANNING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
  { mode: MODES.PARENT, from: STAGES.ORCHESTRATING, to: STAGES.ARCHIVED, guards: guards('archive-ready', 'case-outcome-ready', 'parent-archive-forbidden') },
])
