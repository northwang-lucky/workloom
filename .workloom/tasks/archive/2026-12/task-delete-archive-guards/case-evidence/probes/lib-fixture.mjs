// CASE 探针共用夹具：临时项目根、任务目录、会话指针。
// 形状对齐 packages/core/test/task-delete.test.ts 的 makeRoot/writeTask。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 与单测同款的隔离 HOME/TMPDIR，避免本机全局配置误命中。
const isolatedHome = mkdtempSync(join(tmpdir(), 'workloom-probe-home-'))
process.env.HOME = isolatedHome
process.env.TMPDIR = isolatedHome

/** 创建临时项目根：.workloom + 关闭 worktree + 带一次提交的 git 仓库。 */
export function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'workloom-probe-'))
  mkdirSync(join(root, '.workloom'))
  writeFileSync(
    join(root, '.workloom', 'config.local.json'),
    JSON.stringify({ worktree: { enabled: false } }),
  )
  runGit(root, ['init', '-q'])
  runGit(root, ['config', 'user.email', 'probe@example.com'])
  runGit(root, ['config', 'user.name', 'probe'])
  runGit(root, ['commit', '--allow-empty', '-q', '-m', 'init'])
  // macOS /var 是指向 /private/var 的符号链接；git 记录 realpath，
  // 统一 realpath 后路径比对（任务目录 vs worktree 注册路径）才稳定。
  return realpathSync(root)
}

export function runGit(root, args) {
  return execFileSync('git', args, { cwd: root, stdio: 'pipe' })
}

/** 写入一个可直接读取的任务目录（字段对齐 createTask 落盘形状）。 */
export function writeTask(root, taskRelPath, overrides = {}) {
  const name = taskRelPath.split('/').pop()
  const record = {
    id: name,
    name,
    title: name,
    description: '',
    status: 'planning',
    priority: 'P2',
    mode: 'standard',
    creator: '',
    assignee: '',
    package: null,
    branch: '',
    base_branch: '',
    createdAt: new Date().toISOString(),
    completedAt: null,
    parent: null,
    children: [],
    scope: '',
    commit: '',
    pr_url: '',
    worktree_path: '',
    relatedFiles: [],
    notes: '',
    meta: {},
    check: null,
    case: null,
    alignment: null,
    planConfirmation: null,
    designConfirmation: null,
    overrides: [],
    stage: 'planning',
    dispatches: [],
    hooks: { after_create: [], after_finish: [], after_archive: [] },
    ...overrides,
  }
  const dir = join(root, '.workloom', taskRelPath)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'task.json'), `${JSON.stringify(record, null, 2)}\n`)
  return record
}

export function readTask(root, taskRelPath) {
  return JSON.parse(readFileSync(join(root, '.workloom', taskRelPath, 'task.json'), 'utf8'))
}

export function taskDirExists(root, taskRelPath) {
  return existsSync(join(root, '.workloom', taskRelPath))
}

export function writePointer(root, contextKey, taskRelPath) {
  const dir = join(root, '.workloom', '.runtime', 'sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, `${contextKey}.json`),
    JSON.stringify({ current_task: taskRelPath, last_seen_at: new Date().toISOString() }),
  )
}

export function pointerExists(root, contextKey) {
  return existsSync(join(root, '.workloom', '.runtime', 'sessions', `${contextKey}.json`))
}

/** 清理临时根。 */
export function cleanup(root) {
  rmSync(root, { recursive: true, force: true })
}

/** 断言助手：失败即抛错并带用例名。 */
export function check(name, condition, detail = '') {
  if (!condition) throw new Error(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`)
  console.log(`PASS: ${name}`)
}
