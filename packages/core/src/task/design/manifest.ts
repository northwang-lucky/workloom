/**
 * task/design/manifest：唯一当前版本指针的读写与快照路径（design 子包内部）。
 *
 * 设计意图：
 * - design/manifest.json 是唯一当前版本指针，design/versions/<rev>/manifest.json
 *   是不可变快照内的同形副本；指针原子替换是唯一逻辑提交点；
 * - 读指针失败（损坏/非法 revision）fail loud，不猜测旧版；
 * - 路径全部由本模块派生，store/service 不自造字符串。
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { writeFileAtomic } from '../../workspace/file-atomic.js'
import { DESIGN_KINDS, DESIGN_PATHS, DESIGN_PROVIDERS, type DesignManifest } from './model.ts'
import { DESIGN_POLICY_ERROR_CODES, DesignServiceError } from './policy.ts'

/** 任务设计目录（绝对路径）。 */
export function designDirOf(taskDir: string): string {
  return join(taskDir, DESIGN_PATHS.dir)
}

/** 顶层唯一指针绝对路径。 */
export function pointerPathOf(taskDir: string): string {
  return join(designDirOf(taskDir), 'manifest.json')
}

/** 版本目录名（相对 design/；DESIGN_PATHS.versionsDir 的末段）。 */
const VERSIONS_DIR_NAME = DESIGN_PATHS.versionsDir.split('/').at(-1) ?? 'versions'

/** 不可变快照目录绝对路径。 */
export function snapshotDirOf(taskDir: string, revision: number): string {
  return join(designDirOf(taskDir), VERSIONS_DIR_NAME, String(revision))
}

/** 快照内 manifest 绝对路径。 */
export function snapshotManifestPathOf(taskDir: string, revision: number): string {
  return join(snapshotDirOf(taskDir, revision), 'manifest.json')
}

/** 序列化 manifest（2 空格缩进 + 结尾换行，确定性）。 */
export function serializeManifest(manifest: DesignManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`
}

/**
 * 校验 manifest 形状（读指针与快照副本共用）。
 * @param value 解析后的 JSON 值
 * @returns 合法 manifest
 */
export function validateManifest(value: unknown): DesignManifest {
  const bad = (message: string): never => {
    throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, `invalid design manifest: ${message}`)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return bad('root must be an object')
  const record = value as Record<string, unknown>
  if (!Number.isInteger(record.revision) || (record.revision as number) <= 0) {
    throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REVISION, 'manifest revision must be a positive integer')
  }
  if (typeof record.provider !== 'string' || !(Object.values(DESIGN_PROVIDERS) as string[]).includes(record.provider)) {
    return bad('unknown provider')
  }
  if (typeof record.kind !== 'string' || !(Object.values(DESIGN_KINDS) as string[]).includes(record.kind)) {
    return bad('unknown kind')
  }
  if (record.ownerSession !== null && typeof record.ownerSession !== 'string') return bad('invalid ownerSession')
  if (record.paths === null || typeof record.paths !== 'object' || Array.isArray(record.paths)) return bad('invalid paths')
  if (!Array.isArray(record.screens)) return bad('screens must be an array')
  if (!Array.isArray(record.warnings)) return bad('warnings must be an array')
  if (typeof record.updatedAt !== 'string') return bad('updatedAt must be a string')
  return value as DesignManifest
}

/**
 * 读取顶层唯一指针（纯读；文件不存在返回 null，损坏/非法则抛错）。
 * @param taskDir 任务目录绝对路径
 * @returns manifest 或 null
 */
export function readManifest(taskDir: string): DesignManifest | null {
  const path = pointerPathOf(taskDir)
  if (!existsSync(path)) return null
  return validateManifest(JSON.parse(readFileSync(path, 'utf8')))
}

/**
 * 稳定视图与不可变快照是否完整（guards 与 doc-review 共用的单一判定）。
 * 只读磁盘、不改状态；reference 快照允许没有 ui.fig。
 * @param taskDir 任务目录绝对路径
 * @param manifest 当前 manifest
 * @returns 齐全时 true
 */
export function readStableViewsPresent(taskDir: string, manifest: DesignManifest): boolean {
  const design = designDirOf(taskDir)
  if (!existsSync(join(design, 'design.md'))) return false
  if (!existsSync(snapshotManifestPathOf(taskDir, manifest.revision))) return false
  if (manifest.kind === DESIGN_KINDS.EDITABLE && !existsSync(join(design, 'ui.fig'))) return false
  return true
}

/**
 * 原子写顶层指针（唯一逻辑提交点）。
 * @param taskDir 任务目录绝对路径
 * @param manifest 待写入 manifest
 */
export function writeManifestAtomic(taskDir: string, manifest: DesignManifest): void {
  writeFileAtomic(pointerPathOf(taskDir), serializeManifest(manifest))
}
