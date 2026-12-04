/**
 * task/design/policy：设计动作的 baseRevision 规则与稳定错误（design 子包内部）。
 *
 * 设计意图：
 * - 版本规则单点：create=0（且 manifest 不存在）；revise/export=当前正整数；
 *   adopt 在 manifest 不存在时允许 0 并提交 revision=1，已存在时要求当前正整数；
 *   inspect 可省略 baseRevision，提供时仅作期望值校验；
 * - 导出不增版、inspect 不写盘，都返回当前 revision；
 * - 错误带稳定 code，调用方按 code 分支，不解析文案。
 */

import { DESIGN_ACTIONS, type DesignAction } from './model.ts'

/** 稳定服务错误 code。 */
export const DESIGN_POLICY_ERROR_CODES = Object.freeze({
  /** baseRevision 与当前指针不一致（含 create 覆盖已存在 manifest）。 */
  BASE_REVISION_MISMATCH: 'BASE_REVISION_MISMATCH',
  /** revision 不是正整数。 */
  INVALID_REVISION: 'INVALID_REVISION',
  /** 调用子会话不是 ownerSession 且无 fallbackOf 链。 */
  SESSION_REJECTED: 'SESSION_REJECTED',
  /** reference 快照不支持节点查询。 */
  REFERENCE_ONLY: 'REFERENCE_ONLY',
  /** 指针已提交但 stable views 物化失败，可用同版 export 恢复。 */
  MATERIALIZE_FAILED: 'MATERIALIZE_FAILED',
  /** 指针原子提交失败（旧指针不变）。 */
  COMMIT_FAILED: 'COMMIT_FAILED',
  /** 请求本身非法（缺来源、缺 JSX 等）。 */
  INVALID_REQUEST: 'INVALID_REQUEST',
} as const)

/** 稳定服务错误 code 单值类型。 */
export type DesignServiceErrorCode = (typeof DESIGN_POLICY_ERROR_CODES)[keyof typeof DESIGN_POLICY_ERROR_CODES]

/** 设计服务错误（带稳定 code 与可选 detail）。 */
export class DesignServiceError extends Error {
  /** 稳定错误 code。 */
  readonly code: DesignServiceErrorCode
  /** 结构化附加信息。 */
  readonly detail?: unknown

  /**
   * @param code 稳定错误 code
   * @param message 英文可读文案
   * @param detail 结构化附加信息
   */
  constructor(code: DesignServiceErrorCode, message: string, detail?: unknown) {
    super(message)
    this.name = 'DesignServiceError'
    this.code = code
    this.detail = detail
  }
}

/**
 * 是否本模块定义的服务错误。
 * @param value 待判定值
 * @returns 判定结果
 */
export function isDesignServiceError(value: unknown): value is DesignServiceError {
  return value instanceof DesignServiceError
}

/**
 * 校验 baseRevision 并给出动作的提交版本（纯函数）。
 * @param action 设计动作
 * @param current 当前 manifest revision（null = 不存在）
 * @param base 调用方给出的 baseRevision（inspect 可省略）
 * @returns 本次应写/观测的 revision
 */
export function resolveRevision(
  action: DesignAction,
  current: number | null,
  base?: number | undefined,
): number {
  const mismatch = (detail?: unknown): never => {
    throw new DesignServiceError(
      DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH,
      `${action} baseRevision mismatch (current=${String(current)}, base=${String(base)})`,
      detail,
    )
  }

  switch (action) {
    case DESIGN_ACTIONS.CREATE:
      if (current !== null || base !== 0) return mismatch()
      return 1
    case DESIGN_ACTIONS.REVISE:
      if (current === null || current <= 0 || base !== current) return mismatch()
      return current + 1
    case DESIGN_ACTIONS.EXPORT:
      if (current === null || current <= 0 || base !== current) return mismatch()
      return current
    case DESIGN_ACTIONS.ADOPT:
      if (current === null) {
        if (base !== 0) return mismatch()
        return 1
      }
      if (current <= 0 || base !== current) return mismatch()
      return current + 1
    case DESIGN_ACTIONS.INSPECT:
      if (current === null || current <= 0) {
        if (base === undefined || base === 0) return 0
        return mismatch()
      }
      if (base !== undefined && base !== current) return mismatch()
      return current
    default:
      throw new DesignServiceError(
        DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST,
        `unknown design action: ${String(action)}`,
      )
  }
}
