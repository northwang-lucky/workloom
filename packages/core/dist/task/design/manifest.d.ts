/**
 * task/design/manifest：唯一当前版本指针的读写与快照路径（design 子包内部）。
 *
 * 设计意图：
 * - design/manifest.json 是唯一当前版本指针，design/versions/<rev>/manifest.json
 *   是不可变快照内的同形副本；指针原子替换是唯一逻辑提交点；
 * - 读指针失败（损坏/非法 revision）fail loud，不猜测旧版；
 * - 路径全部由本模块派生，store/service 不自造字符串。
 */
import { type DesignManifest } from './model.ts';
/** 任务设计目录（绝对路径）。 */
export declare function designDirOf(taskDir: string): string;
/** 顶层唯一指针绝对路径。 */
export declare function pointerPathOf(taskDir: string): string;
/** 不可变快照目录绝对路径。 */
export declare function snapshotDirOf(taskDir: string, revision: number): string;
/** 快照内 manifest 绝对路径。 */
export declare function snapshotManifestPathOf(taskDir: string, revision: number): string;
/** 序列化 manifest（2 空格缩进 + 结尾换行，确定性）。 */
export declare function serializeManifest(manifest: DesignManifest): string;
/**
 * 校验 manifest 形状（读指针与快照副本共用）。
 * @param value 解析后的 JSON 值
 * @returns 合法 manifest
 */
export declare function validateManifest(value: unknown): DesignManifest;
/**
 * 读取顶层唯一指针（纯读；文件不存在返回 null，损坏/非法则抛错）。
 * @param taskDir 任务目录绝对路径
 * @returns manifest 或 null
 */
export declare function readManifest(taskDir: string): DesignManifest | null;
/**
 * 稳定视图与不可变快照是否完整（guards 与 doc-review 共用的单一判定）。
 * 只读磁盘、不改状态；reference 快照允许没有 ui.fig。
 * @param taskDir 任务目录绝对路径
 * @param manifest 当前 manifest
 * @returns 齐全时 true
 */
export declare function readStableViewsPresent(taskDir: string, manifest: DesignManifest): boolean;
/**
 * 原子写顶层指针（唯一逻辑提交点）。
 * @param taskDir 任务目录绝对路径
 * @param manifest 待写入 manifest
 */
export declare function writeManifestAtomic(taskDir: string, manifest: DesignManifest): void;
