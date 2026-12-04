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

import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

import { insideWorkloom } from '../../workspace/locate.js'
import { readTaskRecord } from '../storage/index.ts'
import { recordPlanReview } from '../state/index.ts'
import { DESIGN_KINDS, DESIGN_MODES, DESIGN_PATHS, DESIGN_PROVIDERS, type DesignManifest, type DesignMode, type DesignScreen } from './model.ts'
import { DESIGN_POLICY_ERROR_CODES, DesignServiceError, resolveRevision } from './policy.ts'
import { readManifest, snapshotDirOf } from './manifest.ts'
import { assertReviseSession, readTaskForSession } from './session.ts'
import {
  commitSnapshot,
  restoreStableViews,
  withTaskLock,
  type DesignArtifactBuilder,
  type DesignArtifacts,
  type DesignStoreHooks,
} from './store.ts'
import { createOpenPencilEngine, type OpenPencilEngine, type TreeEntry } from './openpencil-engine.ts'
import { FIXTURE_FONT_FAMILY } from './openpencil-fonts.ts'

export type { DesignArtifactBuilder, DesignArtifacts, DesignStoreHooks } from './store.ts'

/** 服务选项（测试可注入 builder/hooks/engine，生产用默认引擎）。 */
export interface DesignServiceOptions {
  /** 快照产物 builder，缺省用真实 OpenPencil 引擎。 */
  builder?: DesignArtifactBuilder
  /** 测试注入点（崩溃/物化故障）。 */
  hooks?: DesignStoreHooks
  /** 已配置字体的引擎（缺省时按需创建）。 */
  engine?: OpenPencilEngine
  /** 本地字体字节（缺省 builder 必须提供，强制离线）。 */
  fontBytes?: Uint8Array
  /** 本地字体族名，缺省为固定样例族。 */
  fontFamily?: string
}

/** 动作公共参数。 */
export interface DesignActionCommonParams {
  /** 任务目录相对 .workloom 的路径。 */
  taskRelPath: string
  /** 调用方给出的 baseRevision。 */
  baseRevision: number
}

/** create 参数。 */
export interface CreateDesignParams extends DesignActionCommonParams {
  /** 必须为 required（existing/none 走 adopt）。 */
  mode: DesignMode
  /** UI Designer childId（写为 ownerSession）。 */
  childId: string
  /** 设计说明（缺省从 authoring 读取）。 */
  designNotes?: string
  /** Design JSX（缺省从 authoring 读取）。 */
  jsx?: string
  /** 画面清单。 */
  screens?: DesignScreen[]
}

/** revise 参数。 */
export interface ReviseDesignParams extends DesignActionCommonParams {
  /** 调用方 childId（须为 ownerSession 或 fallbackOf 链）。 */
  childId: string
  /** 设计说明。 */
  designNotes?: string
  /** Design JSX。 */
  jsx?: string
  /** 画面清单（缺省沿用当前 manifest）。 */
  screens?: DesignScreen[]
  /** mode 仅在崩溃夹具等场景显式传入，不改变已建快照的 kind。 */
  mode?: DesignMode
}

/** adopt 参数。 */
export interface AdoptDesignParams extends DesignActionCommonParams {
  /** required 保留 ownerSession，existing 置 null。 */
  mode: DesignMode
  /** 来源（.fig 文件，或含 manifest/design.md/previews/tokens/assets 的设计包目录）。 */
  sourcePath: string
  /** 设计说明。 */
  designNotes?: string
  /** 画面清单。 */
  screens?: DesignScreen[]
}

/** export 参数。 */
export type ExportDesignParams = DesignActionCommonParams

/** inspect 参数。 */
export interface InspectDesignParams {
  /** 任务目录相对 .workloom 的路径。 */
  taskRelPath: string
  /** 可选节点查询（reference 快照拒绝）。 */
  nodeId?: string
  /** 可选期望 revision。 */
  baseRevision?: number
}

/** 写动作结果。 */
export interface DesignActionResult {
  /** 本次 revision（export 不增版）。 */
  revision: number
  /** 当前 manifest。 */
  manifest: DesignManifest
  /** 非阻塞警告。 */
  warnings: string[]
}

/** inspect 结果（只读）。 */
export interface DesignInspectResult {
  /** 当前 revision（无 manifest 且未给 baseRevision 时为 0）。 */
  revision: number
  /** 当前 manifest（无 manifest 时为 null）。 */
  manifest: DesignManifest | null
  /** 节点子树（仅 nodeId 查询且 editable 时返回）。 */
  node?: TreeEntry[]
  /** 非阻塞警告。 */
  warnings: string[]
}

/** 设计服务（动作入口）。 */
export interface DesignService {
  create(params: CreateDesignParams): Promise<DesignActionResult>
  revise(params: ReviseDesignParams): Promise<DesignActionResult>
  adopt(params: AdoptDesignParams): Promise<DesignActionResult>
  export(params: ExportDesignParams): Promise<DesignActionResult>
  inspect(params: InspectDesignParams): Promise<DesignInspectResult>
}

/** 递归读取目录下的二进制资产（相对路径含子目录）。 */
function readAssetsRecursively(dir: string, prefix = ''): { name: string; data: Uint8Array }[] {
  const result: { name: string; data: Uint8Array }[] = []
  if (!existsSync(dir)) return result
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) {
      result.push(...readAssetsRecursively(join(dir, entry.name), rel))
    } else if (entry.isFile()) {
      result.push({ name: rel, data: readFileSync(join(dir, entry.name)) })
    }
  }
  return result
}

/** 从 design/authoring/ 读取 JSX、designNotes 与本地资产（输入缺口返回空串/空数组）。 */
function readAuthoringInputs(taskDir: string): { jsx: string; designNotes: string; assets: { name: string; data: Uint8Array }[] } {
  const authoring = join(designDirOfTask(taskDir), DESIGN_PATHS.authoring.replace('design/', ''))
  let jsx = ''
  let designNotes = ''
  if (existsSync(authoring)) {
    const jsxName = readdirSync(authoring)
      .filter((name) => name.endsWith('.jsx') || name.endsWith('.tsx'))
      .sort()[0]
    if (jsxName !== undefined) jsx = readFileSync(join(authoring, jsxName), 'utf8')
    const notesPath = join(authoring, 'designNotes.md')
    if (existsSync(notesPath)) designNotes = readFileSync(notesPath, 'utf8')
  }
  return { jsx, designNotes, assets: readAssetsRecursively(join(authoring, 'assets')) }
}

/**
 * 可见设计变更在 PLAN 已确认时把评审轨道由 clean 推回 revising（返工）。
 * 只在 clean→revising 合法边上动作，其余相位与旧任务零变化。
 * @param root 项目根
 * @param taskRelPath 任务相对路径
 */
function markDesignRework(root: string, taskRelPath: string): void {
  const [err, task] = readTaskRecord(root, taskRelPath)
  if (err !== null || task === null) return
  if (task.planConfirmation === null || task.planConfirmation === undefined) return
  const phase = (task.planReview as { phase?: unknown } | undefined)?.phase
  if (phase !== 'clean') return
  const [reviewErr] = recordPlanReview(root, taskRelPath, 'revising')
  if (reviewErr !== null) throw reviewErr
}

/** 任务 design 目录（内部，避免与 store 的导出命名冲突）。 */
function designDirOfTask(taskDir: string): string {
  return join(taskDir, DESIGN_PATHS.dir)
}

/** 构造 manifest（所有写动作共用）。 */
function buildManifest(params: {
  revision: number
  provider: string
  kind: string
  ownerSession: string | null
  screens: DesignScreen[]
  warnings: string[]
}): DesignManifest {
  return {
    provider: params.provider as DesignManifest['provider'],
    kind: params.kind as DesignManifest['kind'],
    revision: params.revision,
    ownerSession: params.ownerSession,
    paths: {
      fig: DESIGN_PATHS.fig,
      designDoc: DESIGN_PATHS.designDoc,
      previews: DESIGN_PATHS.previews,
      tokens: DESIGN_PATHS.tokens,
      assets: DESIGN_PATHS.assets,
      snapshot: `${DESIGN_PATHS.versionsDir}/${params.revision}`,
    },
    screens: params.screens,
    warnings: params.warnings,
    updatedAt: new Date().toISOString(),
  }
}

/** 默认产物 builder：真实引擎建图/读回/导 PNG/tokens。 */
async function makeDefaultBuilder(options: DesignServiceOptions): Promise<DesignArtifactBuilder> {
  let engine = options.engine
  if (engine === undefined) {
    if (options.fontBytes === undefined) {
      throw new DesignServiceError(
        DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST,
        'a local font (fontBytes) is required for offline design production',
      )
    }
    engine = await createOpenPencilEngine()
    await engine.configureFonts([
      { family: options.fontFamily ?? FIXTURE_FONT_FAMILY, bytes: options.fontBytes, style: 'Regular' },
    ])
  }
  const active = engine
  return async ({ jsx, designNotes, screens, assets, sourceFig }) => {
    let fig = sourceFig
    const previews: DesignArtifacts['previews'] = []
    let tokens: DesignArtifacts['tokens'] = []
    if (fig === null) {
      if (jsx.trim() === '') {
        throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, 'Design JSX is required')
      }
      const graph = active.createGraph('dark')
      const page = active.addPage(graph, 'Design Review')
      const roots = await active.renderJSX(graph, jsx, page.id)
      active.applyLayout(graph)
      await active.prepareFonts(graph, roots.map((node) => node.id))
      const exported = await active.exportTokens(graph)
      tokens = exported.files.map((file) => ({ name: file.name, data: file.data as string | Uint8Array }))
      const root = roots[0]
      if (root !== undefined) {
        const png = await active.exportPng(graph, root.id)
        previews.push({ name: 'preview.png', data: png.data })
      }
      const temp = join(tmpdir(), `workloom-design-fig-${randomUUID()}.fig`)
      try {
        await active.writeFig(graph, temp)
        fig = readFileSync(temp)
      } finally {
        rmSync(temp, { force: true })
      }
    }
    void screens
    return { fig, designDoc: designNotes, previews, tokens, assets }
  }
}

/**
 * 创建设计服务。
 * @param root 项目根
 * @param options 可注入依赖
 * @returns 设计服务
 */
export function createDesignService(root: string, options: DesignServiceOptions = {}): DesignService {
  let cachedBuilder: DesignArtifactBuilder | null = null
  const builderOf = async (): Promise<DesignArtifactBuilder> =>
    options.builder ?? (cachedBuilder ??= await makeDefaultBuilder(options))

  const taskDirOf = (taskRelPath: string): string => insideWorkloom(root, taskRelPath)
  const lockKey = (taskRelPath: string): string => `${root}\u0000${taskRelPath}`

  const write = async (
    action: 'create' | 'revise' | 'adopt' | 'export',
    params: DesignActionCommonParams,
    job: (taskDir: string, current: DesignManifest | null, revision: number) => Promise<DesignActionResult>,
  ): Promise<DesignActionResult> =>
    withTaskLock(lockKey(params.taskRelPath), async () => {
      const taskDir = taskDirOf(params.taskRelPath)
      // 队列内重读指针（不能用入队前快照）。
      const current = readManifest(taskDir)
      const revision = resolveRevision(action, current?.revision ?? null, params.baseRevision)
      return job(taskDir, current, revision)
    })

  return {
    create(params): Promise<DesignActionResult> {
      if (params.mode !== DESIGN_MODES.REQUIRED) {
        throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, 'create requires mode=required')
      }
      return write('create', params, async (taskDir, current, revision) => {
        if (current !== null) {
          throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH, 'manifest already exists')
        }
        const authoring = readAuthoringInputs(taskDir)
        const artifacts = await (await builderOf())({
          jsx: params.jsx ?? authoring.jsx,
          designNotes: params.designNotes ?? authoring.designNotes,
          screens: params.screens ?? [],
          assets: authoring.assets,
          sourceFig: null,
        })
        const manifest = buildManifest({
          revision,
          provider: DESIGN_PROVIDERS.OPENPENCIL,
          kind: DESIGN_KINDS.EDITABLE,
          ownerSession: params.childId,
          screens: params.screens ?? [],
          warnings: [],
        })
        commitSnapshot(taskDir, revision, manifest, artifacts, options.hooks)
        return { revision, manifest, warnings: [] }
      })
    },

    revise(params): Promise<DesignActionResult> {
      return write('revise', params, async (taskDir, current, revision) => {
        if (current === null) {
          throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH, 'manifest is missing')
        }
        const task = readTaskForSession(root, params.taskRelPath)
        if (task === null) {
          throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, 'task record is unreadable')
        }
        assertReviseSession(task, current, params.childId)
        const authoring = readAuthoringInputs(taskDir)
        const artifacts = await (await builderOf())({
          jsx: params.jsx ?? authoring.jsx,
          designNotes: params.designNotes ?? authoring.designNotes,
          screens: params.screens ?? current.screens,
          assets: authoring.assets,
          sourceFig: null,
        })
        const manifest = buildManifest({
          revision,
          provider: current.provider,
          kind: current.kind,
          ownerSession: current.ownerSession,
          screens: params.screens ?? current.screens,
          warnings: [],
        })
        commitSnapshot(taskDir, revision, manifest, artifacts, options.hooks)
        markDesignRework(root, params.taskRelPath)
        return { revision, manifest, warnings: [] }
      })
    },

    adopt(params): Promise<DesignActionResult> {
      return write('adopt', params, async (taskDir, current, revision) => {
        // adopt 来源允许绝对路径（主会话接收外部 .fig/设计包）；相对路径限 .workloom 内。
        const sourcePath = isAbsolute(params.sourcePath)
          ? params.sourcePath
          : insideWorkloom(root, params.sourcePath)
        let artifacts: DesignArtifacts
        let provider: string
        let kind: string
        if (existsSync(sourcePath) && isDirectory(sourcePath)) {
          // 设计包目录 → reference 快照（必须含五项）。
          const required = ['manifest.json', 'design.md', 'previews', 'tokens', 'assets']
          for (const name of required) {
            if (!existsSync(join(sourcePath, name))) {
              throw new DesignServiceError(
                DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST,
                `reference package is missing ${name}`,
              )
            }
          }
          provider = DESIGN_PROVIDERS.REFERENCE
          kind = DESIGN_KINDS.REFERENCE
          artifacts = {
            fig: null,
            designDoc: readFileSync(join(sourcePath, 'design.md'), 'utf8'),
            previews: readAssetsRecursively(join(sourcePath, 'previews')),
            tokens: readAssetsRecursively(join(sourcePath, 'tokens')),
            assets: readAssetsRecursively(join(sourcePath, 'assets')),
          }
        } else {
          // .fig 来源 → 可编辑快照。
          if (!existsSync(sourcePath)) {
            throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, 'adopt source does not exist')
          }
          provider = DESIGN_PROVIDERS.OPENPENCIL
          kind = DESIGN_KINDS.EDITABLE
          artifacts = await (await builderOf())({
            jsx: '',
            designNotes: params.designNotes ?? '',
            screens: params.screens ?? [],
            assets: [],
            sourceFig: readFileSync(sourcePath),
          })
        }
        const ownerSession = params.mode === DESIGN_MODES.REQUIRED ? (current?.ownerSession ?? null) : null
        const manifest = buildManifest({
          revision,
          provider,
          kind,
          ownerSession,
          screens: params.screens ?? [],
          warnings: [],
        })
        commitSnapshot(taskDir, revision, manifest, artifacts, options.hooks)
        markDesignRework(root, params.taskRelPath)
        return { revision, manifest, warnings: [] }
      })
    },

    export(params): Promise<DesignActionResult> {
      return write('export', params, async (taskDir, current, revision) => {
        if (current === null) {
          throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.BASE_REVISION_MISMATCH, 'manifest is missing')
        }
        restoreStableViews(taskDir, revision)
        return { revision, manifest: current, warnings: [] }
      })
    },

    async inspect(params): Promise<DesignInspectResult> {
      // 只读：不进入写队列，不触碰 taskDir。
      const taskDir = taskDirOf(params.taskRelPath)
      const current = readManifest(taskDir)
      const revision = resolveRevision('inspect', current?.revision ?? null, params.baseRevision)
      if (current === null) {
        return { revision: 0, manifest: null, warnings: ['no design manifest'] }
      }
      if (params.nodeId !== undefined) {
        if (current.kind === DESIGN_KINDS.REFERENCE) {
          throw new DesignServiceError(
            DESIGN_POLICY_ERROR_CODES.REFERENCE_ONLY,
            'reference design package does not support node queries',
          )
        }
        const engine = await createOpenPencilEngine()
        const figPath = join(snapshotDirOf(taskDir, current.revision), 'ui.fig')
        if (!existsSync(figPath)) {
          throw new DesignServiceError(DESIGN_POLICY_ERROR_CODES.INVALID_REQUEST, 'snapshot has no ui.fig')
        }
        const graph = await engine.readFig(figPath)
        return { revision, manifest: current, node: engine.flattenTree(graph, params.nodeId), warnings: [] }
      }
      return { revision, manifest: current, warnings: [] }
    },
  }
}

/** 是否目录（内部，Node fs 的类型守卫）。 */
function isDirectory(path: string): boolean {
  return statSync(path).isDirectory()
}
