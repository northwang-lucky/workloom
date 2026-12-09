/**
 * task/delete：任务永久删除编排（未开始任务专用）。
 *
 * 设计意图：
 * - 单删与批量共用同一套“整批预校验、随后同步写盘”的两段式计划：所有异步读
 *   （记录、视图、git worktree 列表）集中在预校验阶段完成，写盘阶段零 await，
 *   避免门禁判定与受保护动作之间出现 await 间隙；
 * - 可删条件照搬 archive 的权限口径（不新增主会话限制），但更严：原始 status
 *   为 planning、兼容读 stage 为 aligning/planning、无 children、无关联 worktree，
 *   且路径只接受相对 .workloom 的规范 tasks/ 路径（拒绝归档区与其他越界输入）；
 * - 运行时文件系统异常按实际结果报告（deleted/failures/directoryDeleted），不承诺
 *   跨目录回滚；预校验失败零删除、零父写、零指针变化。
 */

import { existsSync } from 'node:fs'

import { ERR_PREFIX } from '../injection/surface.ts'
import { gitWorktreeList } from '../workspace/git-query.ts'
import { insideWorkloom } from '../workspace/locate.js'
import { requireTaskRelPath, requireWorkloomCwd } from './task-ops.ts'
import { STAGES, clearPointersToTask, isArchivePath, toTaskView } from './state/index.ts'
import {
  TaskStatus,
  readTaskRecord,
  removeTaskDirectory,
  requireProjectRoot,
  writeTaskRecord,
} from './storage/index.ts'

import type { GitWorktreeEntry } from '../workspace/git-query.ts'
import type { TaskRecordWithPath } from './storage/index.ts'
import type { TaskView } from './state/index.ts'

/** 路径首段常量（tasks 白名单）。 */
const TASKS_SEGMENT = 'tasks'

/** 归档段常量（禁止作为删除目标）。 */
const ARCHIVE_SEGMENT = 'archive'

/** 未执行项的统一失败原因。 */
const NOT_ATTEMPTED = 'not attempted'

/** 删除目录成功项（索引对应输入顺序）。 */
export interface DeleteSuccessItem {
  index: number
  taskPath: string
}

/** 删除失败项：directoryDeleted 标记目录是否已被物理删除。 */
export interface DeleteFailureItem {
  index: number
  taskPath: string
  reason: string
  directoryDeleted: boolean
}

/** 删除编排结果：单删与批量同形，便于插件统一投影。 */
export interface ExecuteBatchDeleteTasksResult {
  deleted: DeleteSuccessItem[]
  failures: DeleteFailureItem[]
}

/** 单删入参（taskPath 必填，不回退活跃任务）。 */
export interface ExecuteDeleteTaskParams {
  taskPath: string
}

/** 批量删除入参（taskPaths 非空，逐项复用单删规则）。 */
export interface ExecuteBatchDeleteTaskParams {
  taskPaths: string[]
}

/** 已通过全部预校验的删除计划（写盘阶段只消费本对象）。 */
export interface DeletePlan {
  index: number
  taskRelPath: string
  parentRelPath: string | null
}

/** 预校验第一段产物：记录与视图已读，供批级冲突与逐项判定共用。 */
interface PreparedDeleteItem {
  index: number
  taskRelPath: string
  record: TaskRecordWithPath
  view: TaskView
}

/** buildDeletePlans 入参：单删与批量的差异只在错误标签与入参数组。 */
interface BuildDeletePlansParams {
  root: string
  taskPaths: string[]
  single: boolean
}

/**
 * 生成带索引的预校验错误（英文，含 taskTool 前缀与 taskPath/taskPaths[index] 标签）。
 * @param single 单删用 taskPath 标签，批量用 taskPaths[index]
 * @param index 输入索引
 * @param message 具体原因
 */
function planError(single: boolean, index: number, message: string): Error {
  const label = single ? 'taskPath' : `taskPaths[${index}]`
  const prefix = `${ERR_PREFIX.taskTool}: `
  const clean = message.startsWith(prefix) ? message.slice(prefix.length) : message
  return new Error(`${prefix}${label}: ${clean}`)
}

/**
 * 抛出带索引的预校验错误（模块级 never 函数，保证调用点后的类型收窄）。
 */
function throwPlanError(single: boolean, index: number, message: string): never {
  throw planError(single, index, message)
}

/**
 * 严格校验 taskPath：只接受相对 .workloom 的规范 tasks/ 路径，拒绝裸 ID、
 * 绝对路径、反斜杠、空片段、`.`/`..` 与归档区。
 * @param taskRelPath requireTaskRelPath 归一后的路径
 */
function requireTaskWhitelist(taskRelPath: string): void {
  if (taskRelPath.includes('\\') || taskRelPath.startsWith('/')) {
    throw new Error(`invalid taskPath (relative tasks/ path required): ${taskRelPath}`)
  }
  const segments = taskRelPath.split('/')
  if (segments[0] !== TASKS_SEGMENT || segments.length < 2) {
    throw new Error(`invalid taskPath (must start with tasks/): ${taskRelPath}`)
  }
  if (segments[1] === ARCHIVE_SEGMENT || isArchivePath(taskRelPath)) {
    throw new Error(`archive tasks cannot be deleted: ${taskRelPath}`)
  }
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`invalid taskPath (empty or traversal segment): ${taskRelPath}`)
  }
}

/**
 * 判定任务是否关联 worktree：worktree_path 非空、git 注册路径或分支命中即拒绝；
 * branch-only（分支存在但未注册 worktree）放行，删除不触碰 Git 分支。
 * @param root 项目根
 * @param taskRelPath 任务目录相对路径
 * @param worktrees git worktree 列表
 * @param branch 任务分支
 * @param worktreePath 任务记录的 worktree_path 字段
 */
function assertNoWorktree(
  root: string,
  taskRelPath: string,
  worktrees: GitWorktreeEntry[],
  branch: string,
  worktreePath: string,
): void {
  if (worktreePath !== '') {
    throw new Error(
      `task has an associated worktree; complete worktree lifecycle cleanup before deleting: ${taskRelPath}`,
    )
  }
  const taskDir = insideWorkloom(root, taskRelPath)
  const hit = worktrees.some(
    (entry) => entry.path === taskDir || (branch !== '' && entry.branch === branch),
  )
  if (hit) {
    throw new Error(
      `task has an associated worktree; complete worktree lifecycle cleanup before deleting: ${taskRelPath}`,
    )
  }
}

/**
 * 整批预校验：路径白名单、目录存在、去重、批内父子冲突、状态/阶段/children、
 * 父引用完整与 worktree 条件。全部 await 结束后返回计划数组，任一失败抛带索引错误。
 * @param params 项目根 + 输入路径 + 单删标记
 * @returns 已校验的删除计划
 */
export async function buildDeletePlans(params: BuildDeletePlansParams): Promise<DeletePlan[]> {
  const { root, taskPaths, single } = params
  if (!Array.isArray(taskPaths) || taskPaths.length === 0) {
    throwPlanError(single, 0, 'taskPaths must be a non-empty array')
  }

  // 所有异步读集中在预校验阶段：先取 git worktree 列表，失败一律 fail loud。
  const [gitErr, worktrees] = await gitWorktreeList(root)
  if (gitErr !== null || worktrees === null) {
    throwPlanError(
      single,
      0,
      `failed to list git worktrees: ${gitErr?.message ?? 'no worktree list returned'}`,
    )
  }

  // 第一段：路径白名单、去重、目录存在。先收齐整批路径，批内父子判定才与顺序无关。
  const seen = new Set<string>()
  const paths: Array<{ index: number; taskRelPath: string }> = []
  for (const [index, raw] of taskPaths.entries()) {
    let taskRelPath: string
    try {
      taskRelPath = requireTaskRelPath(raw, ERR_PREFIX.taskTool)
      requireTaskWhitelist(taskRelPath)
      if (seen.has(taskRelPath)) throw new Error(`duplicate task path in batch: ${taskRelPath}`)
      seen.add(taskRelPath)
      if (!existsSync(insideWorkloom(root, taskRelPath))) {
        throw new Error(`task directory not found: ${taskRelPath}`)
      }
    } catch (error) {
      throwPlanError(single, index, error instanceof Error ? error.message : String(error))
    }
    paths.push({ index, taskRelPath })
  }

  // 第二段：读齐记录与视图，批级父子冲突先于逐项 children 状态判定。
  const prepared: PreparedDeleteItem[] = []
  for (const { index, taskRelPath } of paths) {
    const [readErr, record] = readTaskRecord(root, taskRelPath)
    if (readErr !== null || record === null) {
      throwPlanError(single, index, readErr?.message ?? `task record unreadable: ${taskRelPath}`)
    }
    prepared.push({ index, taskRelPath, record, view: toTaskView(record, taskRelPath) })
  }
  for (const item of prepared) {
    const parent = item.record.parent
    if (parent !== null && seen.has(parent)) {
      throwPlanError(
        single,
        item.index,
        `batch contains a parent-child pair: ${parent} and ${item.taskRelPath}; delete them in separate calls`,
      )
    }
  }

  // 第三段：逐项条件、父引用完整与 worktree 判定。
  const plans: DeletePlan[] = []
  for (const { index, taskRelPath, record, view } of prepared) {
    if (record.status !== TaskStatus.PLANNING) {
      throwPlanError(single, index, `only planning tasks can be deleted (status: ${record.status}): ${taskRelPath}`)
    }
    if (view.stage !== STAGES.ALIGNING && view.stage !== STAGES.PLANNING) {
      throwPlanError(single, index, `only not-started tasks can be deleted (stage: ${view.stage}): ${taskRelPath}`)
    }
    if (record.children.length > 0) {
      throwPlanError(single, index, `task still has children; delete them first: ${taskRelPath}`)
    }
    // 父引用完整：父必须可读且 children 精确包含本子路径。
    if (record.parent !== null) {
      const [parentErr, parent] = readTaskRecord(root, record.parent)
      if (parentErr !== null || parent === null) {
        throwPlanError(single, index, parentErr?.message ?? `parent task not found: ${record.parent}`)
      }
      if (!parent.children.includes(taskRelPath)) {
        throwPlanError(single, index, `parent children does not reference this task: ${record.parent}`)
      }
    }
    try {
      assertNoWorktree(root, taskRelPath, worktrees, record.branch, record.worktree_path)
    } catch (error) {
      throwPlanError(single, index, error instanceof Error ? error.message : String(error))
    }
    plans.push({ index, taskRelPath, parentRelPath: record.parent })
  }
  return plans
}

/**
 * 同步写盘（零 await）：逐项删目录、按父重读并一次过滤本批实际删除的子路径、
 * 写回一次、清成功项指针。运行时失败停止后续项，未执行项标为 not attempted。
 * @param root 项目根
 * @param plans 已校验的删除计划
 */
function applyDeletes(root: string, plans: DeletePlan[]): ExecuteBatchDeleteTasksResult {
  const deleted: DeleteSuccessItem[] = []
  const failures: DeleteFailureItem[] = []
  // 同父多子一次性过滤：父 children 里命中的全部批内子路径都从本次写回中移除。
  const childPathsByParent = new Map<string, string[]>()
  for (const plan of plans) {
    if (plan.parentRelPath === null) continue
    const paths = childPathsByParent.get(plan.parentRelPath) ?? []
    paths.push(plan.taskRelPath)
    childPathsByParent.set(plan.parentRelPath, paths)
  }
  const writtenParents = new Set<string>()
  let stoppedIndex = plans.length

  for (const plan of plans) {
    try {
      removeTaskDirectory(root, plan.taskRelPath)
    } catch (error) {
      failures.push({
        index: plan.index,
        taskPath: plan.taskRelPath,
        reason: error instanceof Error ? error.message : String(error),
        directoryDeleted: false,
      })
      stoppedIndex = plan.index
      break
    }
    try {
      const parentRelPath = plan.parentRelPath
      if (parentRelPath !== null && !writtenParents.has(parentRelPath)) {
        writtenParents.add(parentRelPath)
        const [parentErr, parent] = readTaskRecord(root, parentRelPath)
        if (parentErr !== null || parent === null) {
          throw parentErr ?? new Error(`parent task not found: ${parentRelPath}`)
        }
        const removed = new Set(childPathsByParent.get(parentRelPath) ?? [])
        parent.children = parent.children.filter((child) => !removed.has(child))
        writeTaskRecord(root, parentRelPath, parent)
      }
      const [ptrErr] = clearPointersToTask(root, plan.taskRelPath)
      if (ptrErr !== null) throw ptrErr
      deleted.push({ index: plan.index, taskPath: plan.taskRelPath })
    } catch (error) {
      failures.push({
        index: plan.index,
        taskPath: plan.taskRelPath,
        reason: error instanceof Error ? error.message : String(error),
        directoryDeleted: true,
      })
      stoppedIndex = plan.index
      break
    }
  }
  for (const plan of plans) {
    if (plan.index > stoppedIndex) {
      failures.push({
        index: plan.index,
        taskPath: plan.taskRelPath,
        reason: NOT_ATTEMPTED,
        directoryDeleted: false,
      })
    }
  }
  return { deleted, failures }
}

/**
 * 单删编排：复用批量计划与写盘实现，错误标签用 taskPath。
 * @param cwd 会话工作目录
 * @param params 单删参数
 * @returns [err, result]：预校验失败 err 非空且零副作用；运行时按 result 回执
 */
export async function executeDeleteTask(
  cwd: string,
  params: ExecuteDeleteTaskParams,
): Promise<[Error | null, ExecuteBatchDeleteTasksResult | null]> {
  try {
    requireWorkloomCwd(cwd)
    const root = requireProjectRoot(cwd)
    return [null, applyDeletes(root, await buildDeletePlans({ root, taskPaths: [params?.taskPath], single: true }))]
  } catch (error) {
    return [error instanceof Error ? error : new Error(String(error)), null]
  }
}

/**
 * 批量删除编排：整批预校验后按输入顺序写盘，逐项复用单删规则。
 * @param cwd 会话工作目录
 * @param params 批量参数
 * @returns [err, result]：预校验失败 err 非空且零副作用；运行时按 result 回执
 */
export async function executeBatchDeleteTasks(
  cwd: string,
  params: ExecuteBatchDeleteTaskParams,
): Promise<[Error | null, ExecuteBatchDeleteTasksResult | null]> {
  try {
    requireWorkloomCwd(cwd)
    const root = requireProjectRoot(cwd)
    return [null, applyDeletes(root, await buildDeletePlans({ root, taskPaths: params?.taskPaths, single: false }))]
  } catch (error) {
    return [error instanceof Error ? error : new Error(String(error)), null]
  }
}
