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
import { type ScannedDispatchRecord } from '../dispatch/dispatch-scan.ts';
/** 调用者身份（授权判定的完整输入）。 */
export interface DesignCaller {
    /** 项目根。 */
    root: string;
    /** 主会话为 'main'，其余为归一后的 executor 角色。 */
    role: string;
    /** 主会话为 null，executor 为 durable childId。 */
    childId: string | null;
    /** 任务目录相对 .workloom 的路径。 */
    taskRelPath: string;
    /** 任务当前阶段。 */
    stage: string;
}
/** 身份解析源（默认实现从 exec.agent 与项目数据读取，测试可注入）。 */
export interface DesignCallerSource {
    /** 项目根。 */
    root: string;
    /** executor 的 agent id（childId）。 */
    agentId?: string | null;
    /** 委派深度；0 为主会话，>0 为 executor。 */
    delegationDepth: number;
    /** 主会话回合缓存键。 */
    contextKey?: string | null;
    /** 派发扫描（冷恢复注入点）。 */
    scan?: () => ScannedDispatchRecord[];
    /** 任务阶段读取（注入点）。 */
    readStage?: (taskRelPath: string) => string | null;
    /** 主会话活跃任务解析（注入点）。 */
    resolveTurnTask?: (root: string, contextKey: string) => {
        taskRelPath?: string;
        stage?: string;
    } | null;
}
/** 稳定授权错误 code。 */
export declare const DESIGN_AUTH_ERROR_CODES: Readonly<{
    readonly UNAUTHORIZED: "DESIGN_UNAUTHORIZED";
    readonly UNKNOWN_IDENTITY: "DESIGN_UNKNOWN_IDENTITY";
    readonly CROSS_TASK: "DESIGN_CROSS_TASK";
    readonly STAGE_REJECTED: "DESIGN_STAGE_REJECTED";
    readonly BASE_REVISION: "DESIGN_BASE_REVISION";
}>;
/** 稳定授权错误。 */
export declare class DesignAuthorizationError extends Error {
    /** 稳定 code。 */
    readonly code: string;
    /** 结构化附加信息。 */
    readonly detail?: unknown;
    /** @param code 稳定 code @param message 英文文案 @param detail 附加信息 */
    constructor(code: string, message: string, detail?: unknown);
}
/**
 * 解析调用者身份（失败返回 null，fail closed）。
 * @param source 解析源（含注入缝）
 * @returns 完整 caller 或 null
 */
export declare function resolveDesignCaller(source: DesignCallerSource): DesignCaller | null;
/**
 * 按 PRD 权限表 + 任务归属 + 阶段校验 action（不通过即抛稳定错误）。
 * @param params caller、action 与工具参数中的 taskPath
 */
export declare function assertDesignActionAuthorized(params: {
    caller: DesignCaller | null;
    action: string;
    taskRelPath?: string | undefined;
}): void;
