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
import { type DesignAction } from './model.ts';
/** 稳定服务错误 code。 */
export declare const DESIGN_POLICY_ERROR_CODES: Readonly<{
    /** baseRevision 与当前指针不一致（含 create 覆盖已存在 manifest）。 */
    readonly BASE_REVISION_MISMATCH: "BASE_REVISION_MISMATCH";
    /** revision 不是正整数。 */
    readonly INVALID_REVISION: "INVALID_REVISION";
    /** 调用子会话不是 ownerSession 且无 fallbackOf 链。 */
    readonly SESSION_REJECTED: "SESSION_REJECTED";
    /** reference 快照不支持节点查询。 */
    readonly REFERENCE_ONLY: "REFERENCE_ONLY";
    /** 指针已提交但 stable views 物化失败，可用同版 export 恢复。 */
    readonly MATERIALIZE_FAILED: "MATERIALIZE_FAILED";
    /** 指针原子提交失败（旧指针不变）。 */
    readonly COMMIT_FAILED: "COMMIT_FAILED";
    /** 请求本身非法（缺来源、缺 JSX 等）。 */
    readonly INVALID_REQUEST: "INVALID_REQUEST";
}>;
/** 稳定服务错误 code 单值类型。 */
export type DesignServiceErrorCode = (typeof DESIGN_POLICY_ERROR_CODES)[keyof typeof DESIGN_POLICY_ERROR_CODES];
/** 设计服务错误（带稳定 code 与可选 detail）。 */
export declare class DesignServiceError extends Error {
    /** 稳定错误 code。 */
    readonly code: DesignServiceErrorCode;
    /** 结构化附加信息。 */
    readonly detail?: unknown;
    /**
     * @param code 稳定错误 code
     * @param message 英文可读文案
     * @param detail 结构化附加信息
     */
    constructor(code: DesignServiceErrorCode, message: string, detail?: unknown);
}
/**
 * 是否本模块定义的服务错误。
 * @param value 待判定值
 * @returns 判定结果
 */
export declare function isDesignServiceError(value: unknown): value is DesignServiceError;
/**
 * 校验 baseRevision 并给出动作的提交版本（纯函数）。
 * @param action 设计动作
 * @param current 当前 manifest revision（null = 不存在）
 * @param base 调用方给出的 baseRevision（inspect 可省略）
 * @returns 本次应写/观测的 revision
 */
export declare function resolveRevision(action: DesignAction, current: number | null, base?: number | undefined): number;
