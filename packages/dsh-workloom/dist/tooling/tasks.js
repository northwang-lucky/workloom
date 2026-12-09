/**
 * dsh-workloom 的任务管理工具注册（薄投影层）：把 core task-ops 的任务生命周期
 * 暴露为模型可调工具；参数一律标准 JSON Schema（宿主原样转发 API）。
 *
 * 设计意图：
 * - 十六个工具的编排（cwd 校验、taskPath 解析、core 调用、兜底报错）已下沉
 *   core task-ops，本文件只做宿主投影：从执行上下文提取 cwd/agentId 组装
 *   contextKey，把工具返回投影为 plain object；批量工具只投影参数数组与结果；
 * - 工具名/描述/参数描述/错误前缀改引 core surface 常量，与 core 逐字一致。
 */
import { delegationDepthOf } from '@deepseek-ai/dsh-subagent';
import { AUTONOMY, ERR_PREFIX, executeAlignTask, executeArchiveTask, executeCheckTask, executeCompleteTask, executeMergeTask, executeCreateTask, executeBatchCreateTasks, executeBatchUpdateTasks, executeBatchDeleteTasks, executeDeleteTask, executeFinishTask, executeListTasks, executePlanReviewMark, executeSetAutonomy, executeStartTask, executeTaskCase, PARAM_DESCRIPTIONS, renderTask, requireWorkloomCwd, MODES, TOOL_DESCRIPTIONS, TOOL_NAMES, } from '@workloom-ai/core';
import { CONTEXT_KEY_PREFIX } from "../constants.js";
/**
 * 注册十六个任务管理工具（create/start/check/complete/merge/align/case/
 * planreview/finish/archive/list/autonomy/batch_create/batch_update/delete/batch_delete）；
 * 新工具追加在现有注册之后，保持 registered[0]=create 的既有消费者不变。
 * @param ctx 插件作用域上下文
 */
export function registerTaskTools(ctx) {
    const tools = ctx.tools;
    tools.register({
        name: TOOL_NAMES.taskCreate,
        description: TOOL_DESCRIPTIONS.taskCreate,
        parameters: {
            type: 'object',
            properties: {
                title: { type: 'string', description: PARAM_DESCRIPTIONS.title },
                package: { type: 'string', description: PARAM_DESCRIPTIONS.package },
                slug: { type: 'string', description: PARAM_DESCRIPTIONS.slug },
                priority: { type: 'string', description: PARAM_DESCRIPTIONS.priority },
                description: { type: 'string', description: PARAM_DESCRIPTIONS.description },
                parent: { type: 'string', description: PARAM_DESCRIPTIONS.parent },
                mode: {
                    type: 'string',
                    enum: [MODES.LIGHT, MODES.STANDARD, MODES.PARENT],
                    description: PARAM_DESCRIPTIONS.mode,
                },
                autonomy: {
                    type: 'string',
                    enum: [AUTONOMY.MANUAL, AUTONOMY.SEMI, AUTONOMY.AUTO],
                    description: PARAM_DESCRIPTIONS.autonomy,
                },
            },
            required: ['title', 'package'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => createTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskStart,
        description: TOOL_DESCRIPTIONS.taskStart,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
                force: { type: 'boolean', description: PARAM_DESCRIPTIONS.force },
                reason: { type: 'string', description: PARAM_DESCRIPTIONS.reason },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => startTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskCheck,
        description: TOOL_DESCRIPTIONS.taskCheck,
        parameters: {
            type: 'object',
            properties: {
                summary: { type: 'string', description: PARAM_DESCRIPTIONS.summary },
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
                force: { type: 'boolean', description: PARAM_DESCRIPTIONS.force },
                reason: { type: 'string', description: PARAM_DESCRIPTIONS.reason },
                coverageWaiver: {
                    type: 'object',
                    description: PARAM_DESCRIPTIONS.coverageWaiver,
                    properties: { reason: { type: 'string', description: PARAM_DESCRIPTIONS.coverageWaiver } },
                    required: ['reason'],
                    additionalProperties: false,
                },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => checkTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskComplete,
        description: TOOL_DESCRIPTIONS.taskComplete,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
                force: { type: 'boolean', description: PARAM_DESCRIPTIONS.force },
                reason: { type: 'string', description: PARAM_DESCRIPTIONS.reason },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => completeTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskMerge,
        description: TOOL_DESCRIPTIONS.taskMerge,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => mergeTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskAlign,
        description: TOOL_DESCRIPTIONS.taskAlign,
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['review', 'confirm'], description: PARAM_DESCRIPTIONS.action },
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
                target: { type: 'string', enum: ['prd', 'plan', 'design'], description: PARAM_DESCRIPTIONS.target },
                summary: { type: 'string', description: PARAM_DESCRIPTIONS.alignmentSummary },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => alignTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskCase,
        description: TOOL_DESCRIPTIONS.taskCase,
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['review'], description: PARAM_DESCRIPTIONS.caseAction },
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
            },
            required: ['action'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => caseTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskPlanReview,
        description: TOOL_DESCRIPTIONS.taskPlanReview,
        parameters: {
            type: 'object',
            properties: {
                phase: {
                    type: 'string',
                    enum: ['revising', 'clean'],
                    description: PARAM_DESCRIPTIONS.planReviewPhase,
                },
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
            },
            required: ['phase'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => planReviewMarkTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskFinish,
        description: TOOL_DESCRIPTIONS.taskFinish,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => finishTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskArchive,
        description: TOOL_DESCRIPTIONS.taskArchive,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPathRequired },
                autoCommit: { type: 'boolean', description: PARAM_DESCRIPTIONS.autoCommit },
                force: { type: 'boolean', description: PARAM_DESCRIPTIONS.force },
                reason: { type: 'string', description: PARAM_DESCRIPTIONS.reason },
            },
            required: ['taskPath'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => archiveTaskTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskAutonomy,
        description: TOOL_DESCRIPTIONS.taskAutonomy,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPath },
                autonomy: {
                    type: 'string',
                    enum: [AUTONOMY.MANUAL, AUTONOMY.SEMI, AUTONOMY.AUTO],
                    description: PARAM_DESCRIPTIONS.autonomy,
                },
            },
            required: ['autonomy'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => setAutonomyTool(args, exec),
    });
    tools.register({
        name: TOOL_NAMES.taskList,
        description: TOOL_DESCRIPTIONS.taskList,
        parameters: {
            type: 'object',
            properties: {
                status: { type: 'string', description: PARAM_DESCRIPTIONS.status },
            },
            required: [],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => listTasksTool(args, exec),
    });
    // 批量创建追加在现有工具之后：保持 registered[0]=create 的既有消费者不变。
    tools.register({
        name: TOOL_NAMES.taskBatchCreate,
        description: TOOL_DESCRIPTIONS.taskBatchCreate,
        parameters: {
            type: 'object',
            properties: {
                tasks: {
                    type: 'array',
                    description: PARAM_DESCRIPTIONS.tasks,
                    // 宿主 schema 子集不含 minItems：非空与项类型由 core 显式校验并报 tasks[index]。
                    items: {
                        type: 'object',
                        properties: {
                            title: { type: 'string', description: PARAM_DESCRIPTIONS.title },
                            package: { type: 'string', description: PARAM_DESCRIPTIONS.package },
                            slug: { type: 'string', description: PARAM_DESCRIPTIONS.slug },
                            priority: { type: 'string', description: PARAM_DESCRIPTIONS.priority },
                            description: { type: 'string', description: PARAM_DESCRIPTIONS.description },
                            parent: { type: 'string', description: PARAM_DESCRIPTIONS.parent },
                            mode: {
                                type: 'string',
                                enum: [MODES.LIGHT, MODES.STANDARD, MODES.PARENT],
                                description: PARAM_DESCRIPTIONS.mode,
                            },
                            autonomy: {
                                type: 'string',
                                enum: [AUTONOMY.MANUAL, AUTONOMY.SEMI, AUTONOMY.AUTO],
                                description: PARAM_DESCRIPTIONS.autonomy,
                            },
                        },
                        required: ['title', 'package'],
                        additionalProperties: false,
                    },
                },
            },
            required: ['tasks'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => batchCreateTaskTool(args, exec),
    });
    // 批量修改资料追加在最后：保持 create 为首个、batch_create 紧随其后。
    // 根与元素两层 additionalProperties=false 只作模型可见提示，core 才是强制闸门。
    tools.register({
        name: TOOL_NAMES.taskBatchUpdate,
        description: TOOL_DESCRIPTIONS.taskBatchUpdate,
        parameters: {
            type: 'object',
            properties: {
                updates: {
                    type: 'array',
                    description: PARAM_DESCRIPTIONS.updates,
                    // 宿主 schema 子集不含 minItems：非空与项类型由 core 显式校验并报 updates[index]。
                    items: {
                        type: 'object',
                        properties: {
                            taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPathRequired },
                            title: { type: 'string', description: PARAM_DESCRIPTIONS.title },
                            description: { type: 'string', description: PARAM_DESCRIPTIONS.description },
                            priority: { type: 'string', description: PARAM_DESCRIPTIONS.priority },
                            assignee: { type: 'string', description: PARAM_DESCRIPTIONS.assignee },
                            notes: { type: 'string', description: PARAM_DESCRIPTIONS.notes },
                            scope: { type: 'string', description: PARAM_DESCRIPTIONS.scope },
                        },
                        required: ['taskPath'],
                        additionalProperties: false,
                    },
                },
            },
            required: ['updates'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => batchUpdateTaskTool(args, exec),
    });
    // 永久删除追加在最后：保持 create 为首个、批量工具紧随既有注册之后。
    // 不提供 force/reason：只有未开始任务可删，状态门禁不可绕过。
    tools.register({
        name: TOOL_NAMES.taskDelete,
        description: TOOL_DESCRIPTIONS.taskDelete,
        parameters: {
            type: 'object',
            properties: {
                taskPath: { type: 'string', description: PARAM_DESCRIPTIONS.taskPathRequired },
            },
            required: ['taskPath'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => deleteTaskTool(args, exec),
    });
    // 宿主 schema 子集不含 minItems：非空与项类型由 core 显式校验并报 taskPaths[index]。
    tools.register({
        name: TOOL_NAMES.taskBatchDelete,
        description: TOOL_DESCRIPTIONS.taskBatchDelete,
        parameters: {
            type: 'object',
            properties: {
                taskPaths: {
                    type: 'array',
                    description: PARAM_DESCRIPTIONS.taskPaths,
                    items: { type: 'string', description: PARAM_DESCRIPTIONS.taskPathRequired },
                },
            },
            required: ['taskPaths'],
            additionalProperties: false,
        },
        output: { schema: { type: 'object', additionalProperties: true }, render: renderTask },
        isConcurrencySafe: () => true,
        execute: (args, exec) => batchDeleteTaskTool(args, exec),
    });
}
/** 从执行上下文解析会话 cwd（空串抛错，消息前缀来自 core）。 */
function cwdOf(exec) {
    return requireWorkloomCwd(exec.agent?.session.header.cwd ?? '');
}
/** 组装会话 contextKey（DSH 会话指针前缀约定）。 */
function contextKeyOf(exec) {
    return `${CONTEXT_KEY_PREFIX}_${exec.agent?.id ?? ''}`;
}
/** 提取可选 taskPath 参数（非字符串按未指定处理）。 */
function taskPathOf(args) {
    const value = args['taskPath'];
    return typeof value === 'string' ? value : undefined;
}
/** 提取可选布尔参数（非布尔按未指定处理）。 */
function boolOf(args, key) {
    const value = args[key];
    return typeof value === 'boolean' ? value : undefined;
}
/** 提取可选字符串参数（非字符串按未指定处理）。 */
function stringOf(args, key) {
    const value = args[key];
    return typeof value === 'string' ? value : undefined;
}
/** 提取可选覆盖率豁免对象：reason 缺失时给空串，由 core 统一报参数错误。 */
function coverageWaiverOf(args) {
    const value = args.coverageWaiver;
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return undefined;
    return { reason: stringOf(value, 'reason') ?? '' };
}
/** create 工具：创建任务并设为当前会话活跃任务（编排下沉 core）。 */
async function createTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = await executeCreateTask(cwd, contextKeyOf(exec), {
        title: String(typed.title ?? ''),
        package: stringOf(typed, 'package') ?? '',
        slug: typeof typed.slug === 'string' ? typed.slug : undefined,
        priority: typeof typed.priority === 'string' ? typed.priority : undefined,
        description: typeof typed.description === 'string' ? typed.description : undefined,
        parent: stringOf(typed, 'parent'),
        mode: stringOf(typed, 'mode'),
        autonomy: stringOf(typed, 'autonomy'),
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: create returned no result`);
    }
    // nextStepNote 透传（core 附 Phase 1.1 行动指引，render 自动带出）。
    return {
        taskRelPath: result.taskRelPath,
        task: result.task,
        nextStepNote: result.nextStepNote,
    };
}
/**
 * 批量创建工具：逐项投影字段（额外字段原样交给 core 拒绝，不静默吞掉），
 * 整批预校验与写入交给 core；不组装 contextKey，活跃任务不变。
 */
async function batchCreateTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const raw = Array.isArray(typed.tasks) ? typed.tasks : [];
    const tasks = raw.map((entry) => {
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry))
            return entry;
        const item = entry;
        return {
            ...item,
            title: String(item.title ?? ''),
            package: stringOf(item, 'package') ?? '',
            slug: typeof item.slug === 'string' ? item.slug : undefined,
            priority: typeof item.priority === 'string' ? item.priority : undefined,
            description: typeof item.description === 'string' ? item.description : undefined,
            parent: stringOf(item, 'parent'),
            mode: stringOf(item, 'mode'),
            autonomy: stringOf(item, 'autonomy'),
        };
    });
    const [err, result] = await executeBatchCreateTasks(cwd, { tasks });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: batch create returned no result`);
    }
    return {
        results: result.results.map((item) => ({
            taskRelPath: item.taskRelPath,
            task: item.task,
            nextStepNote: item.nextStepNote,
        })),
        failures: result.failures,
    };
}
/** start 工具：把任务从 planning 移到 in_progress。 */
async function startTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, task] = await executeStartTask(cwd, contextKeyOf(exec), {
        taskPath: taskPathOf(typed),
        force: boolOf(typed, 'force'),
        reason: stringOf(typed, 'reason'),
    });
    if (err !== null || task === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: start returned no result`);
    }
    return { taskRelPath: task.taskRelPath, task };
}
/** check 工具：记录 2.2 check 通过凭据。 */
async function checkTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const waiver = coverageWaiverOf(typed);
    const [err, task] = await executeCheckTask(cwd, contextKeyOf(exec), {
        summary: typeof typed.summary === 'string' ? typed.summary : undefined,
        taskPath: taskPathOf(typed),
        force: boolOf(typed, 'force'),
        reason: stringOf(typed, 'reason'),
        ...(waiver === undefined ? {} : { coverageWaiver: waiver }),
    });
    if (err !== null || task === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: check returned no result`);
    }
    return { taskRelPath: task.taskRelPath, task };
}
/** complete 工具：标记任务 completed（完成未归档，等待父任务级联归档）。 */
async function completeTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, task] = executeCompleteTask(cwd, contextKeyOf(exec), {
        taskPath: taskPathOf(typed),
        force: boolOf(typed, 'force'),
        reason: stringOf(typed, 'reason'),
    });
    if (err !== null || task === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: complete returned no result`);
    }
    return { taskRelPath: task.taskRelPath, task };
}
/**
 * merge 工具：2.4 任务分支合入基线（只允许主会话调用——提交权限与 align 同口径，
 * executor 等子代理按 delegation depth 硬拒绝）。合入形态由 worktree.cleanup 配置决定。
 */
async function mergeTaskTool(args, exec) {
    const typed = args;
    const agent = exec.agent;
    if (agent !== undefined && delegationDepthOf(agent) > 0) {
        throw new Error(`${ERR_PREFIX.taskTool}: workloom_task_merge can only be called from the main session ` +
            '(commit authority stays in the main session; the 2.4 merge is not an executor action)');
    }
    const cwd = cwdOf(exec);
    const [err, result] = await executeMergeTask(cwd, contextKeyOf(exec), {
        taskPath: taskPathOf(typed),
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: merge returned no result`);
    }
    return result;
}
/**
 * align 工具：PRD/PLAN/design 确认 review/confirm（只允许主会话调用——PRD/PLAN/design
 * 均由用户决定，executor 等子代理按 delegation depth 硬拒绝）。
 */
async function alignTaskTool(args, exec) {
    const typed = args;
    const agent = exec.agent;
    if (agent !== undefined) {
        const depth = delegationDepthOf(agent);
        if (depth > 0) {
            throw new Error(`${ERR_PREFIX.taskTool}: workloom_task_align can only be called from the main session ` +
                '(the PRD/PLAN/design confirmations are user decisions)');
        }
    }
    const cwd = cwdOf(exec);
    const action = typed.action === 'confirm' ? 'confirm' : 'review';
    // target 仅取合法字面量，缺省由 core 按 prd 处理（参数描述口径一致）。
    const target = typed.target === 'plan' ? 'plan' : typed.target === 'design' ? 'design' : typed.target === 'prd' ? 'prd' : undefined;
    const [err, result] = executeAlignTask(cwd, contextKeyOf(exec), {
        action,
        taskPath: taskPathOf(typed),
        target,
        summary: typeof typed.summary === 'string' ? typed.summary : undefined,
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: align returned no result`);
    }
    return result;
}
/**
 * case 工具：CASE review（只允许主会话调用——复核授权由主会话派发动作表达，
 * executor 等子代理按 delegation depth 硬拒绝；无用户确认动作，也无确认记录）。
 */
async function caseTaskTool(args, exec) {
    const typed = args;
    const agent = exec.agent;
    if (agent !== undefined && delegationDepthOf(agent) > 0) {
        throw new Error(`${ERR_PREFIX.taskTool}: workloom_task_case can only be called from the main session ` +
            '(the main session reviews the CASE and authorizes execution by dispatching)');
    }
    const cwd = cwdOf(exec);
    const [err, result] = executeTaskCase(cwd, contextKeyOf(exec), {
        action: 'review',
        taskPath: taskPathOf(typed),
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: case returned no result`);
    }
    return result;
}
/**
 * planreview 工具：Owner 标记 planReview 轨道 revising/clean（只允许主会话调用
 * ——评审轨道标记是 Owner 决定，executor 等子代理按 delegation depth 硬拒绝；
 * reviewing 相位由 judger plan-review 派发自动置位，不在本工具值域）。
 */
async function planReviewMarkTool(args, exec) {
    const typed = args;
    const agent = exec.agent;
    if (agent !== undefined && delegationDepthOf(agent) > 0) {
        throw new Error(`${ERR_PREFIX.taskTool}: workloom_task_planreview can only be called from the main session ` +
            '(the plan review track marks are owner decisions)');
    }
    const cwd = cwdOf(exec);
    const phase = typed.phase;
    if (phase !== 'revising' && phase !== 'clean') {
        throw new Error(`${ERR_PREFIX.taskTool}: invalid plan review phase: ${String(phase)} ` +
            '(must be one of revising/clean)');
    }
    const [err, result] = executePlanReviewMark(cwd, contextKeyOf(exec), {
        phase,
        taskPath: taskPathOf(typed),
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: planreview returned no result`);
    }
    return result;
}
/** finish 工具：清除会话活跃任务指针（状态不变）。 */
async function finishTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = await executeFinishTask(cwd, contextKeyOf(exec), taskPathOf(typed));
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: finish returned no result`);
    }
    return result;
}
/** archive 工具：归档任务（completed + 移入 archive/，可选 git 自动提交；taskPath 必填）。 */
async function archiveTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = await executeArchiveTask(cwd, {
        taskPath: taskPathOf(typed) ?? '',
        autoCommit: boolOf(typed, 'autoCommit'),
        force: boolOf(typed, 'force'),
        reason: stringOf(typed, 'reason'),
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: archive returned no result`);
    }
    return result;
}
/** autonomy 工具：切换任务自治度（三值互切，留痕带时间戳；编排下沉 core）。 */
async function setAutonomyTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = executeSetAutonomy(cwd, contextKeyOf(exec), {
        taskPath: taskPathOf(typed),
        autonomy: typeof typed.autonomy === 'string' ? typed.autonomy : '',
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: autonomy returned no result`);
    }
    return result;
}
/** list 工具：列出任务摘要（可选 status 过滤）。 */
async function listTasksTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = await executeListTasks(cwd, typeof typed.status === 'string' ? typed.status : undefined);
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: list returned no result`);
    }
    return result;
}
/**
 * 批量修改资料工具：原始 updates 数组原样透传 core，额外字段交给 core 白名单拒绝；
 * 不组装 contextKey，活跃任务不变，err 非空时抛出交宿主通道。
 */
async function batchUpdateTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const updates = Array.isArray(typed.updates) ? typed.updates : [];
    const [err, result] = await executeBatchUpdateTasks(cwd, { updates });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: batch update returned no result`);
    }
    return { updated: result.updated, failures: result.failures };
}
/**
 * delete 工具：永久删除未开始任务（taskPath 必填）。结果 deleted/failures 原样投影，
 * err 非空即抛错交宿主通道；路径与状态门禁全部由 core 重新校验。
 */
async function deleteTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const [err, result] = await executeDeleteTask(cwd, {
        taskPath: taskPathOf(typed) ?? '',
    });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: delete returned no result`);
    }
    return result;
}
/**
 * batch_delete 工具：原始 taskPaths 数组透传 core（额外项由 core 拒绝，不静默吞掉），
 * 整批预校验与运行时回执同 core，err 非空即抛错交宿主通道。
 */
async function batchDeleteTaskTool(args, exec) {
    const typed = args;
    const cwd = cwdOf(exec);
    const taskPaths = (Array.isArray(typed.taskPaths) ? typed.taskPaths : []);
    const [err, result] = await executeBatchDeleteTasks(cwd, { taskPaths });
    if (err !== null || result === null) {
        throw err ?? new Error(`${ERR_PREFIX.taskTool}: batch delete returned no result`);
    }
    return result;
}
//# sourceMappingURL=tasks.js.map