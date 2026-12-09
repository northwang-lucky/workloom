/**
 * batch-update：批量资料维护编排（TypeScript）。
 *
 * 设计意图：
 * - 只开放六个资料字段的写入；生命周期、关系、hooks 与确认字段保持原样；
 * - 路径先归一化再判归档与去重：别名形式的归档路径一律拒绝，名称含 archive
 *   的普通任务不受影响；
 * - 整批预校验（字段白名单、类型/取值、路径、状态、重复）全部通过后才写入；
 *   预校验失败整批零写入；写入中途失败保留已完成项与失败索引，不伪报回滚；
 * - 全程不触碰会话指针、不触发 hooks、不同步 prd.md 标题。
 */
import { relative, sep } from 'node:path'

import { ERR_PREFIX } from '../injection/surface.ts'
import { findWorkloomRoot, insideWorkloom } from '../workspace/locate.js'
import { isArchivePath, toTaskView } from './state/index.ts'
import { requireTaskRecord, TaskPriority, TaskStatus, writeTaskRecord } from './storage/index.ts'
import { requireWorkloomCwd } from './task-ops.ts'

import type { TaskView } from './state/index.ts'
import type { TaskRecordWithPath } from './storage/index.ts'

/** 允许写入的六个资料字段（core 强制白名单，schema 只作提示）。 */
const METADATA_FIELDS = ['title', 'description', 'priority', 'assignee', 'notes', 'scope'] as const
type MetadataField = (typeof METADATA_FIELDS)[number]

const METADATA_FIELD_SET = new Set<string>(METADATA_FIELDS)
/** 优先级与原始状态值域取自既有枚举单源。 */
const PRIORITY_SET = new Set<string>(Object.values(TaskPriority))
const ACTIVE_STATUS_SET = new Set<string>(Object.values(TaskStatus))

/** 单项的资料字段覆盖值（调用前已按字段校验类型）。 */
type MetadataPatch = Partial<Record<MetadataField, string>>

/** 批量修改单项：taskPath 加至少一个允许的资料字段。 */
export interface BatchUpdateEntry {
  taskPath: string
  title?: string
  description?: string
  priority?: string
  assignee?: string
  notes?: string
  scope?: string
}

/** executeBatchUpdateTasks 入参。 */
export interface ExecuteBatchUpdateTasksParams {
  updates: BatchUpdateEntry[]
}

/** 批量修改结果：updated 按输入顺序，failures 只含运行时写入失败项。 */
export interface ExecuteBatchUpdateTasksResult {
  updated: { taskRelPath: string; task: TaskView }[]
  failures: { index: number; message: string }[]
}

/** 预校验产物（模块私有）。 */
interface PreparedUpdate {
  taskRelPath: string
  record: TaskRecordWithPath
  patch: MetadataPatch
}

/** 把单项错误包装成带批次索引的可判定错误（模块私有）。 */
function updateItemError(index: number, error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  return new Error(`updates[${index}]: ${message}`)
}

/** 提取运行错误消息（模块私有）。 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 归一化任务路径并判归档：别名解析后只禁真正的 tasks/archive 区。
 * @param root 项目根
 * @param rawPath 原始 taskPath
 * @returns 归一化的 .workloom 相对路径
 */
function normalizeActiveTaskPath(root: string, rawPath: unknown): string {
  if (typeof rawPath !== 'string' || rawPath === '') {
    throw new Error('taskPath must be a non-empty string')
  }
  // insideWorkloom 同时完成越界防护与 ./、//、.. 别名归一。
  const base = insideWorkloom(root, '.')
  const absolute = insideWorkloom(root, rawPath)
  const normalized = relative(base, absolute).split(sep).join('/')
  if (normalized === '') {
    throw new Error('taskPath must point to a task directory')
  }
  if (isArchivePath(normalized)) {
    throw new Error(`archived tasks are read-only: ${rawPath}`)
  }
  return normalized
}

/**
 * 校验单项：字段白名单、至少一个资料字段、类型/取值、路径与原始状态。
 * @param root 项目根
 * @param item 原始批次项
 * @param index 批次下标
 * @returns 完整记录、规范路径与资料字段覆盖
 */
function validateUpdateEntry(root: string, item: unknown, index: number): PreparedUpdate {
  try {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('update item must be an object')
    }
    const raw = item as Record<string, unknown>
    for (const key of Object.keys(raw)) {
      if (key !== 'taskPath' && !METADATA_FIELD_SET.has(key)) {
        throw new Error(`unknown field: ${JSON.stringify(key)}`)
      }
    }
    const patch: MetadataPatch = {}
    let fieldCount = 0
    for (const field of METADATA_FIELDS) {
      if (!(field in raw)) continue
      fieldCount += 1
      const value = raw[field]
      if (field === 'title') {
        if (typeof value !== 'string' || value.trim() === '') {
          throw new Error('title must be a non-empty string')
        }
      } else if (field === 'priority') {
        if (typeof value !== 'string' || !PRIORITY_SET.has(value)) {
          throw new Error(`priority must be one of ${[...PRIORITY_SET].join('/')}`)
        }
      } else if (typeof value !== 'string') {
        throw new Error(`${field} must be a string`)
      }
      Object.assign(patch, { [field]: value })
    }
    if (fieldCount === 0) {
      throw new Error('at least one metadata field is required')
    }
    const taskRelPath = normalizeActiveTaskPath(root, raw['taskPath'])
    const record = requireTaskRecord(root, taskRelPath)
    if (!ACTIVE_STATUS_SET.has(record.status)) {
      throw new Error('task status must be planning/in_progress/completed')
    }
    return { taskRelPath, record, patch }
  } catch (error) {
    throw updateItemError(index, error)
  }
}

/**
 * 批量资料修改：整批预校验 → 逐个写回 → 按输入顺序返回任务视图。
 * @param cwd 会话工作目录（项目根或其子目录）
 * @param params 批量修改参数
 * @returns [err, result]；预校验失败整批零写入，写入中途失败返回部分结果
 */
export async function executeBatchUpdateTasks(
  cwd: string,
  params: ExecuteBatchUpdateTasksParams,
): Promise<[Error | null, ExecuteBatchUpdateTasksResult | null]> {
  try {
    requireWorkloomCwd(cwd)
    if (
      params === null ||
      typeof params !== 'object' ||
      !Array.isArray(params.updates) ||
      params.updates.length === 0
    ) {
      throw new Error(`${ERR_PREFIX.taskTool}: updates must be a non-empty array`)
    }
    const found = findWorkloomRoot(cwd)
    if (found === null) {
      throw new Error(`${ERR_PREFIX.taskTool}: no .workloom directory found (searched up from ${cwd})`)
    }
    const root = found.root
    const prepared: PreparedUpdate[] = []
    const seenPaths = new Set<string>()
    for (let index = 0; index < params.updates.length; index += 1) {
      const entry = validateUpdateEntry(root, params.updates[index], index)
      if (seenPaths.has(entry.taskRelPath)) {
        throw updateItemError(index, new Error(`duplicate taskPath: ${entry.taskRelPath}`))
      }
      seenPaths.add(entry.taskRelPath)
      prepared.push(entry)
    }

    const updated: ExecuteBatchUpdateTasksResult['updated'] = []
    const failures: ExecuteBatchUpdateTasksResult['failures'] = []
    for (const [index, entry] of prepared.entries()) {
      try {
        // 在预校验保留的完整记录上只覆盖声明字段，禁止另造六字段记录。
        const record: TaskRecordWithPath = { ...entry.record, ...entry.patch }
        writeTaskRecord(root, entry.taskRelPath, record)
        updated.push({ taskRelPath: entry.taskRelPath, task: toTaskView(record, entry.taskRelPath) })
      } catch (error) {
        failures.push({ index, message: errorMessage(error) })
        return [null, { updated, failures }]
      }
    }
    return [null, { updated, failures }]
  } catch (error) {
    return [error instanceof Error ? error : new Error(String(error)), null]
  }
}
