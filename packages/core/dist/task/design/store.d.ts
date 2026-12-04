/**
 * task/design/store：per-task 写队列、不可变快照提交与 stable views 物化。
 *
 * 设计意图：
 * - 每个任务在首个 await 前同步进入写队列；队列内重读当前 revision，整个
 *   staging/提交期间互斥。inspect 只读快照，可与写并行；
 * - staging 写全 → rename 成 versions/<rev> → 原子写顶层 manifest（唯一逻辑提交点）
 *   → 从快照物化 stable views。提交前失败旧指针不变；提交后物化失败返回可恢复
 *   错误，由同 revision 的 export 修复；
 * - 钩子只用于测试注入崩溃点/物化故障，生产路径不传，不改变提交顺序。
 */
import { type DesignManifest } from './model.ts';
/** 测试注入点（生产不传）。 */
export interface DesignStoreHooks {
    /** rename 成版本目录后、指针提交前（崩溃夹具用 process.exit）。 */
    afterSnapshotRename?: () => void;
    /** 指针原子提交后、stable views 物化前（物化故障测试用抛错）。 */
    afterManifestCommit?: () => void;
}
/** 快照产物（由 builder 生成，服务只写盘）。 */
export interface DesignArtifacts {
    /** 可编辑源（reference 包为 null）。 */
    fig: Uint8Array | null;
    /** 设计说明正文。 */
    designDoc: string;
    /** 预览图。 */
    previews: {
        name: string;
        data: Uint8Array;
    }[];
    /** 设计变量文件。 */
    tokens: {
        name: string;
        data: string | Uint8Array;
    }[];
    /** 本地资源文件。 */
    assets: {
        name: string;
        data: Uint8Array;
    }[];
}
/** 产物 builder 入参。 */
export interface BuildArtifactsParams {
    /** Design JSX 文本。 */
    jsx: string;
    /** 设计说明正文。 */
    designNotes: string;
    /** 画面清单。 */
    screens: DesignManifest['screens'];
    /** authoring 目录读入的本地资源。 */
    assets: {
        name: string;
        data: Uint8Array;
    }[];
    /** adopt 的来源 .fig 字节（create/revise 时为 null）。 */
    sourceFig: Uint8Array | null;
}
/** 产物 builder（默认用真实引擎，测试可注入确定性实现）。 */
export type DesignArtifactBuilder = (params: BuildArtifactsParams) => Promise<DesignArtifacts>;
/**
 * 在 per-task 写队列内执行写操作：入队同步发生（首个 await 之前），
 * 上一个写结束后才运行本次，退出时释放队列位。
 * @param key 任务唯一键
 * @param job 队列内执行的写操作
 * @returns 写操作结果
 */
export declare function withTaskLock<T>(key: string, job: () => Promise<T>): Promise<T>;
/**
 * 把快照内容完整物化到稳定视图路径（只由服务调用；UI Designer 不得直写）。
 * @param taskDir 任务目录绝对路径
 * @param revision 当前 revision
 */
export declare function materializeStableViews(taskDir: string, revision: number): void;
/**
 * 提交一个完整快照：staging 写全 → rename → 原子指针 → 物化 stable views。
 * @param taskDir 任务目录绝对路径
 * @param revision 本次 revision
 * @param manifest 已构造好的 manifest
 * @param artifacts 快照产物
 * @param hooks 测试注入点
 * @returns manifest
 */
export declare function commitSnapshot(taskDir: string, revision: number, manifest: DesignManifest, artifacts: DesignArtifacts, hooks?: DesignStoreHooks): DesignManifest;
/**
 * 从快照重建 stable views（export 用，不增版、不改指针）。
 * @param taskDir 任务目录绝对路径
 * @param revision 当前 revision
 */
export declare function restoreStableViews(taskDir: string, revision: number): void;
/** 指针路径（供 service 的只读检查复用）。 */
export declare function pointerOf(taskDir: string): string;
