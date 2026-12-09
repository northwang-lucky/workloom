/**
 * task/design/confirmation：设计确认态的只读投影（多处共享的单一设计态读取口）。
 *
 * 设计意图：
 * - 只回答「当前设计草稿与产物是什么状态」：草稿声明、唯一 manifest 指针、
 *   stable views 是否齐全，以及该状态下的结构问题；不判断自治度、不写任何字段；
 * - 被 PRD 写口（semi 设计门禁）、align design 目标、版本守卫与 doctor 共用，
 *   避免各处各自解析 PRD/manifest 产生口径漂移；
 * - 只向下依赖 design 子包自身的解析器与 manifest 读取，不导入 state/doc-review，
 *   从而不形成回边；manifest 损坏时由读口 fail loud，调用方决定如何降级。
 */

import { readManifest, readStableViewsPresent } from './manifest.ts'
import { collectConfirmationIssues, readDesignDraft } from './prd.ts'
import { DESIGN_MODES } from './model.ts'

import type { DesignDraft, DesignIssue, DesignManifest } from './model.ts'

/** 设计确认态快照（一次读取的结果，供同一调用内多处消费）。 */
export interface DesignConfirmationState {
  /** PRD UI Design 草稿声明（无小节或草稿非法时为 null）。 */
  draft: DesignDraft | null
  /** 当前 manifest 指针（无快照时为 null）。 */
  manifest: DesignManifest | null
  /** stable views 与不可变快照是否齐全。 */
  stableViewsPresent: boolean
  /** 草稿与确认态的结构问题（空数组 = 设计产物就绪）。 */
  issues: DesignIssue[]
}

/**
 * 读取设计确认态（只读）：非设计任务与 mode=none 只返回草稿层问题，
 * required/existing 才叠加 manifest 与确认态校验。
 * @param prd prd.md 全文
 * @param taskDir 任务目录绝对路径（读取 design/manifest.json）
 * @returns 设计确认态快照
 */
export function readDesignConfirmationState(prd: string, taskDir: string): DesignConfirmationState {
  const parsed = readDesignDraft(prd)
  const base: DesignConfirmationState = {
    draft: parsed.draft,
    manifest: null,
    stableViewsPresent: false,
    issues: parsed.issues,
  }
  const draft = parsed.draft
  if (draft === null) return base
  if (draft.mode !== DESIGN_MODES.REQUIRED && draft.mode !== DESIGN_MODES.EXISTING) return base

  const manifest = readManifest(taskDir)
  if (manifest === null) {
    return {
      ...base,
      issues: [...base.issues, ...collectConfirmationIssues(prd, null, false)],
    }
  }
  const stableViewsPresent = readStableViewsPresent(taskDir, manifest)
  return {
    draft,
    manifest,
    stableViewsPresent,
    issues: [...base.issues, ...collectConfirmationIssues(prd, manifest, stableViewsPresent)],
  }
}
