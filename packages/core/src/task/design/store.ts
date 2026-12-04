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

import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

import { writeFileAtomic } from '../../workspace/file-atomic.js'
import {
  designDirOf,
  pointerPathOf,
  serializeManifest,
  snapshotDirOf,
  writeManifestAtomic,
} from './manifest.ts'
import { DESIGN_PATHS, type DesignManifest } from './model.ts'
import { DESIGN_POLICY_ERROR_CODES, DesignServiceError } from './policy.ts'

/** 版本目录名（相对 design/）。 */
const VERSIONS_DIR_NAME = DESIGN_PATHS.versionsDir.split('/').at(-1) ?? 'versions'

/** 测试注入点（生产不传）。 */
export interface DesignStoreHooks {
  /** rename 成版本目录后、指针提交前（崩溃夹具用 process.exit）。 */
  afterSnapshotRename?: () => void
  /** 指针原子提交后、stable views 物化前（物化故障测试用抛错）。 */
  afterManifestCommit?: () => void
}

/** 快照产物（由 builder 生成，服务只写盘）。 */
export interface DesignArtifacts {
  /** 可编辑源（reference 包为 null）。 */
  fig: Uint8Array | null
  /** 设计说明正文。 */
  designDoc: string
  /** 预览图。 */
  previews: { name: string; data: Uint8Array }[]
  /** 设计变量文件。 */
  tokens: { name: string; data: string | Uint8Array }[]
  /** 本地资源文件。 */
  assets: { name: string; data: Uint8Array }[]
}

/** 产物 builder 入参。 */
export interface BuildArtifactsParams {
  /** Design JSX 文本。 */
  jsx: string
  /** 设计说明正文。 */
  designNotes: string
  /** 画面清单。 */
  screens: DesignManifest['screens']
  /** authoring 目录读入的本地资源。 */
  assets: { name: string; data: Uint8Array }[]
  /** adopt 的来源 .fig 字节（create/revise 时为 null）。 */
  sourceFig: Uint8Array | null
}

/** 产物 builder（默认用真实引擎，测试可注入确定性实现）。 */
export type DesignArtifactBuilder = (params: BuildArtifactsParams) => Promise<DesignArtifacts>

/** 二进制原子写（同目录临时文件 + rename，失败清理且不触碰原文件）。 */
function writeBinaryAtomic(absPath: string, data: Uint8Array): void {
  const tempPath = join(dirname(absPath), `.${basename(absPath)}.${randomUUID()}.tmp`)
  try {
    writeFileSync(tempPath, data)
    renameSync(tempPath, absPath)
  } catch (error) {
    try {
      if (existsSync(tempPath)) rmSync(tempPath, { force: true })
    } catch {
      // 清理失败不掩盖原始错误。
    }
    throw error
  }
}

/** 任务写队列（key = root + taskRelPath）。 */
const queues = new Map<string, Promise<void>>()

/**
 * 在 per-task 写队列内执行写操作：入队同步发生（首个 await 之前），
 * 上一个写结束后才运行本次，退出时释放队列位。
 * @param key 任务唯一键
 * @param job 队列内执行的写操作
 * @returns 写操作结果
 */
export async function withTaskLock<T>(key: string, job: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  queues.set(key, gate)
  await previous
  try {
    return await job()
  } finally {
    release()
    if (queues.get(key) === gate) queues.delete(key)
  }
}

/** 写一组二进制文件到目录。 */
function writeBinaryFiles(dir: string, files: readonly { name: string; data: Uint8Array }[]): void {
  mkdirSync(dir, { recursive: true })
  for (const file of files) {
    writeFileSync(join(dir, file.name), file.data)
  }
}

/** 写一组文本文件到目录。 */
function writeTextFiles(dir: string, files: readonly { name: string; data: string | Uint8Array }[]): void {
  mkdirSync(dir, { recursive: true })
  for (const file of files) {
    writeFileSync(join(dir, file.name), file.data)
  }
}

/**
 * 把快照内容完整物化到稳定视图路径（只由服务调用；UI Designer 不得直写）。
 * @param taskDir 任务目录绝对路径
 * @param revision 当前 revision
 */
export function materializeStableViews(taskDir: string, revision: number): void {
  const source = snapshotDirOf(taskDir, revision)
  const design = designDirOf(taskDir)
  for (const [relative, file] of [
    [DESIGN_PATHS.fig, 'ui.fig'],
    [DESIGN_PATHS.designDoc, 'design.md'],
  ] as const) {
    const from = join(source, file)
    const to = join(design, relative.replace('design/', ''))
    if (existsSync(from)) writeBinaryAtomic(to, readFileSync(from))
  }
  for (const folder of [DESIGN_PATHS.previews, DESIGN_PATHS.tokens, DESIGN_PATHS.assets]) {
    const from = join(source, folder.replace('design/', ''))
    const to = join(design, folder.replace('design/', ''))
    if (!existsSync(from)) continue
    rmSync(to, { recursive: true, force: true })
    mkdirSync(dirname(to), { recursive: true })
    cpSync(from, to, { recursive: true })
  }
}

/**
 * 提交一个完整快照：staging 写全 → rename → 原子指针 → 物化 stable views。
 * @param taskDir 任务目录绝对路径
 * @param revision 本次 revision
 * @param manifest 已构造好的 manifest
 * @param artifacts 快照产物
 * @param hooks 测试注入点
 * @returns manifest
 */
export function commitSnapshot(
  taskDir: string,
  revision: number,
  manifest: DesignManifest,
  artifacts: DesignArtifacts,
  hooks?: DesignStoreHooks,
): DesignManifest {
  const design = designDirOf(taskDir)
  const versions = join(design, VERSIONS_DIR_NAME)
  const staging = join(design, `.staging-${randomUUID()}`)
  const target = snapshotDirOf(taskDir, revision)
  mkdirSync(staging, { recursive: true })
  try {
    // 快照内 manifest 与顶层指针同形。
    writeFileAtomic(join(staging, 'manifest.json'), serializeManifest(manifest))
    writeFileAtomic(join(staging, 'design.md'), artifacts.designDoc)
    if (artifacts.fig !== null) writeBinaryAtomic(join(staging, 'ui.fig'), artifacts.fig)
    writeBinaryFiles(join(staging, 'previews'), artifacts.previews)
    writeTextFiles(join(staging, 'tokens'), artifacts.tokens)
    writeBinaryFiles(join(staging, 'assets'), artifacts.assets)

    mkdirSync(versions, { recursive: true })
    if (existsSync(target)) {
      throw new DesignServiceError(
        DESIGN_POLICY_ERROR_CODES.COMMIT_FAILED,
        `snapshot version already exists: ${revision}`,
      )
    }
    renameSync(staging, target)
    hooks?.afterSnapshotRename?.()

    // 唯一逻辑提交点：旧指针在原子替换前保持有效。
    writeManifestAtomic(taskDir, manifest)
  } catch (error) {
    if (existsSync(staging)) rmSync(staging, { recursive: true, force: true })
    if (error instanceof DesignServiceError) throw error
    throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.COMMIT_FAILED, String(error), error)
  }

  try {
    hooks?.afterManifestCommit?.()
    materializeStableViews(taskDir, revision)
  } catch (error) {
    throw new DesignServiceError(
      DESIGN_POLICY_ERROR_CODES.MATERIALIZE_FAILED,
      `snapshot ${revision} committed but stable views are stale; re-run export with baseRevision ${revision}`,
      error,
    )
  }
  return manifest
}

/**
 * 从快照重建 stable views（export 用，不增版、不改指针）。
 * @param taskDir 任务目录绝对路径
 * @param revision 当前 revision
 */
export function restoreStableViews(taskDir: string, revision: number): void {
  try {
    materializeStableViews(taskDir, revision)
  } catch (error) {
    throw new DesignServiceError(
      DESIGN_POLICY_ERROR_CODES.MATERIALIZE_FAILED,
      `failed to restore stable views for revision ${revision}`,
      error,
    )
  }
}

/** 指针路径（供 service 的只读检查复用）。 */
export function pointerOf(taskDir: string): string {
  return pointerPathOf(taskDir)
}
