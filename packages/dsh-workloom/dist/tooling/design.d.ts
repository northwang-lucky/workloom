/**
 * design：单一 workloom_design 工具的宿主注册与执行投影（dsh-workloom 薄适配层）。
 *
 * 设计意图：
 * - 五 action 条件 schema 固定 baseRevision 形状（create=0、revise/export 正整数、
 *   adopt>=0、inspect 可选），additionalProperties:false；schema 只是入口过滤，
 *   执行授权由 design-caller 的 caller/action/任务/阶段判定，不能绕过；
 * - adopt 的 sourcePath 仅限主会话（权限表已限定），inspect 可并发，其余动作由
 *   core 服务自带的 per-task 写队列串行化；
 * - 输出只含版本、路径、warnings/errors 与有界节点，不返回完整场景树或 base64。
 */
import type { Context } from '@deepseek-ai/cordis';
import { type DesignCaller, type DesignCallerSource } from './design-caller.ts';
declare const TOOL_NAME: "workloom_design";
/** 服务公共面（结构类型；由 core createDesignService 满足）。 */
export interface DesignServiceLike {
    create(params: Record<string, unknown>): Promise<{
        revision: number;
        manifest: unknown;
        warnings?: string[];
    }>;
    revise(params: Record<string, unknown>): Promise<{
        revision: number;
        manifest: unknown;
        warnings?: string[];
    }>;
    adopt(params: Record<string, unknown>): Promise<{
        revision: number;
        manifest: unknown;
        warnings?: string[];
    }>;
    export(params: Record<string, unknown>): Promise<{
        revision: number;
        manifest: unknown;
        warnings?: string[];
    }>;
    inspect(params: Record<string, unknown>): Promise<{
        revision: number;
        manifest: unknown;
        node?: unknown;
        warnings?: string[];
    }>;
}
/** 工具执行依赖（注入 caller 解析与服务工厂，测试用）。 */
export interface DesignToolDeps {
    resolveCaller?: (source: DesignCallerSource) => DesignCaller | null;
    createService?: (root: string, taskRelPath: string) => DesignServiceLike;
}
/** 工具执行上下文（DSH ToolRunContext 的最小结构）。 */
export interface DesignExecContext {
    agent?: {
        id?: string;
        session?: {
            header?: {
                cwd?: string;
            };
        };
    } | null;
}
/** 工具 canonical 结果（不含完整图/base64）。 */
export interface DesignToolResult {
    /** 成功/失败。 */
    kind: 'ok' | 'error';
    /** 本次 action。 */
    action: string;
    /** 成功时的 revision。 */
    revision?: number;
    /** 成功时的产物路径（manifest 的 paths 投影）。 */
    paths?: unknown;
    /** 有界节点（仅 inspect 带 nodeId）。 */
    node?: unknown;
    /** 非阻塞警告。 */
    warnings: string[];
    /** 失败时的稳定错误。 */
    error?: {
        code: string;
        message: string;
    };
}
/** 构造条件 schema（导出供测试钉住约束）。 */
export declare function buildDesignSchema(): Record<string, unknown>;
/**
 * 执行设计动作（公共边界）：授权 → 参数校验 → core 服务 → 有界投影。
 * @param args 工具参数
 * @param exec 工具执行上下文
 * @param deps 注入依赖
 * @returns canonical 结果
 */
export declare function executeDesignAction(args: unknown, exec: DesignExecContext, deps?: DesignToolDeps): Promise<DesignToolResult>;
/** 注册单一 workloom_design 工具（inspect 可并发，其余走 core 写队列）。 */
export declare function registerDesignTools(ctx: Context, deps?: DesignToolDeps): void;
/** 工具名导出（与 core TOOL_NAMES.design 对齐）。 */
export { TOOL_NAME as DESIGN_TOOL_NAME };
