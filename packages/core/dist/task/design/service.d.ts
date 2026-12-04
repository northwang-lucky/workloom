/**
 * task/design/service：五种设计动作的服务编排（create/revise/adopt/export/inspect）。
 *
 * 设计意图：
 * - 全部写入在 per-task 写队列内执行，入队发生在首个 await 之前，队列内重读指针；
 * - 只有本服务物化 stable views 与 versions/manifest；UI Designer 的 write/edit 只能
 *   写 design/authoring/ 输入，create/revise 从 action 输入与 authoring 读取 JSX、
 *   designNotes 与本地 assets；
 * - inspect 只读不可变快照，可与写并行；reference 快照的节点查询返回能力错误；
 * - provider 引擎按需加载，错误统一映射为稳定 code。
 */
import { type DesignManifest, type DesignMode, type DesignScreen } from './model.ts';
import { type DesignArtifactBuilder, type DesignStoreHooks } from './store.ts';
import { type OpenPencilEngine, type TreeEntry } from './openpencil-engine.ts';
export type { DesignArtifactBuilder, DesignArtifacts, DesignStoreHooks } from './store.ts';
/** 服务选项（测试可注入 builder/hooks/engine，生产用默认引擎）。 */
export interface DesignServiceOptions {
    /** 快照产物 builder，缺省用真实 OpenPencil 引擎。 */
    builder?: DesignArtifactBuilder;
    /** 测试注入点（崩溃/物化故障）。 */
    hooks?: DesignStoreHooks;
    /** 已配置字体的引擎（缺省时按需创建）。 */
    engine?: OpenPencilEngine;
    /** 本地字体字节（缺省 builder 必须提供，强制离线）。 */
    fontBytes?: Uint8Array;
    /** 本地字体族名，缺省为固定样例族。 */
    fontFamily?: string;
}
/** 动作公共参数。 */
export interface DesignActionCommonParams {
    /** 任务目录相对 .workloom 的路径。 */
    taskRelPath: string;
    /** 调用方给出的 baseRevision。 */
    baseRevision: number;
}
/** create 参数。 */
export interface CreateDesignParams extends DesignActionCommonParams {
    /** 必须为 required（existing/none 走 adopt）。 */
    mode: DesignMode;
    /** UI Designer childId（写为 ownerSession）。 */
    childId: string;
    /** 设计说明（缺省从 authoring 读取）。 */
    designNotes?: string;
    /** Design JSX（缺省从 authoring 读取）。 */
    jsx?: string;
    /** 画面清单。 */
    screens?: DesignScreen[];
}
/** revise 参数。 */
export interface ReviseDesignParams extends DesignActionCommonParams {
    /** 调用方 childId（须为 ownerSession 或 fallbackOf 链）。 */
    childId: string;
    /** 设计说明。 */
    designNotes?: string;
    /** Design JSX。 */
    jsx?: string;
    /** 画面清单（缺省沿用当前 manifest）。 */
    screens?: DesignScreen[];
    /** mode 仅在崩溃夹具等场景显式传入，不改变已建快照的 kind。 */
    mode?: DesignMode;
}
/** adopt 参数。 */
export interface AdoptDesignParams extends DesignActionCommonParams {
    /** required 保留 ownerSession，existing 置 null。 */
    mode: DesignMode;
    /** 来源（.fig 文件，或含 manifest/design.md/previews/tokens/assets 的设计包目录）。 */
    sourcePath: string;
    /** 设计说明。 */
    designNotes?: string;
    /** 画面清单。 */
    screens?: DesignScreen[];
}
/** export 参数。 */
export type ExportDesignParams = DesignActionCommonParams;
/** inspect 参数。 */
export interface InspectDesignParams {
    /** 任务目录相对 .workloom 的路径。 */
    taskRelPath: string;
    /** 可选节点查询（reference 快照拒绝）。 */
    nodeId?: string;
    /** 可选期望 revision。 */
    baseRevision?: number;
}
/** 写动作结果。 */
export interface DesignActionResult {
    /** 本次 revision（export 不增版）。 */
    revision: number;
    /** 当前 manifest。 */
    manifest: DesignManifest;
    /** 非阻塞警告。 */
    warnings: string[];
}
/** inspect 结果（只读）。 */
export interface DesignInspectResult {
    /** 当前 revision（无 manifest 且未给 baseRevision 时为 0）。 */
    revision: number;
    /** 当前 manifest（无 manifest 时为 null）。 */
    manifest: DesignManifest | null;
    /** 节点子树（仅 nodeId 查询且 editable 时返回）。 */
    node?: TreeEntry[];
    /** 非阻塞警告。 */
    warnings: string[];
}
/** 设计服务（动作入口）。 */
export interface DesignService {
    create(params: CreateDesignParams): Promise<DesignActionResult>;
    revise(params: ReviseDesignParams): Promise<DesignActionResult>;
    adopt(params: AdoptDesignParams): Promise<DesignActionResult>;
    export(params: ExportDesignParams): Promise<DesignActionResult>;
    inspect(params: InspectDesignParams): Promise<DesignInspectResult>;
}
/**
 * 创建设计服务。
 * @param root 项目根
 * @param options 可注入依赖
 * @returns 设计服务
 */
export declare function createDesignService(root: string, options?: DesignServiceOptions): DesignService;
