/**
 * dsh-workloom 的 slash 命令注册（薄投影层）。
 *
 * 设计意图：
 * - 两个命令（init/doctor）的编排（cwd 校验、项目定位、健康检查、文本组装）
 *   已下沉 core 的 command-ops / doctor，本文件只做宿主投影：取 cwd → 调 core →
 *   followup 注入（指引/转述文本）+ 回执文本；continue/finish 已改造为同名 skill，
 *   不再注册为命令；
 * - 命令名/描述/错误前缀/资产路径改引 core surface 常量，文案与下沉前逐字一致；
 * - 命令成功经 followup 注入 buildSuccessRelayText / 结果原文触发模型回合；
 *   任何失败不返回 error 结果，而是 followup 注入 buildErrorRelayText 转述文本
 *   触发模型回合，命令返回 success 回执（COMMAND_FAILURE_ACK）；
 * - 顺序变化（规格允许）：先读资产（null 报 missing asset）再调 core。
 */

import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-llm/types'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { Context } from '@deepseek-ai/cordis'

import {
  buildDoctorRelayText,
  buildErrorRelayText,
  buildSuccessRelayText,
  COMMAND_DESCRIPTIONS,
  COMMAND_FAILURE_ACK,
  COMMAND_NAMES,
  ERR_PREFIX,
  ensureCaseTemplates,
  ensureSpecTemplates,
  executeInitCommand,
  readResourceText,
  runDoctor,
  TEMPLATE_CASE_ENTRY,
  TEMPLATE_CASE_RESULT_ENTRY,
  TEMPLATE_SPEC_DETAIL_ENTRY,
  TEMPLATE_SPEC_INDEX_ENTRY,
} from '@workloom-ai/core'

import { SOURCE_PLUGIN } from '../constants.ts'

/**
 * 注册两个 workloom 命令（ctx.commands 由 inject 声明为硬依赖；
 * register 自绑定 fiber 生命周期，插件卸载时自动注销）。
 * @param ctx 插件作用域上下文
 */
export function registerCommands(ctx: Context): void {
  ctx.commands.register({
    name: COMMAND_NAMES.init,
    description: COMMAND_DESCRIPTIONS.init,
    handler: handleInit,
  })
  ctx.commands.register({
    name: COMMAND_NAMES.doctor,
    description: COMMAND_DESCRIPTIONS.doctor,
    handler: handleDoctor,
  })
}

/**
 * 读取会话 cwd；为空返回 null（调用方走失败转述出口）。
 * @param invocation 命令调用
 * @returns cwd 或 null
 */
function cwdOf(invocation: CommandInvocation): string | null {
  const cwd = invocation.agent.session.header.cwd
  if (cwd === undefined || cwd === '') return null
  return cwd
}

/**
 * 命令失败统一出口：followup 注入错误转述文本触发模型回合，
 * 命令返回 success 回执（不再 error kind，红错改由模型自然语言转述）。
 * @param invocation 命令调用
 * @param command 命令名
 * @param errorText 原始错误消息
 * @returns success 回执
 */
function relayFailure(
  invocation: CommandInvocation,
  command: string,
  errorText: string,
): CommandResult {
  followup(invocation, buildErrorRelayText(command, errorText))
  return { kind: 'success', text: COMMAND_FAILURE_ACK }
}

/**
 * init 命令：初始化 .workloom 骨架（幂等；缺件补齐、已有内容一律不覆盖；
 * 编排下沉 core），成功后补落 spec 模板并注入转述。
 */
function handleInit(invocation: CommandInvocation): CommandResult {
  const cwd = cwdOf(invocation)
  if (cwd === null) {
    return relayFailure(
      invocation,
      COMMAND_NAMES.init,
      `${ERR_PREFIX.command}: cannot determine the working directory of this session`,
    )
  }
  const [err, text] = executeInitCommand(cwd)
  if (err !== null || text === null) {
    return relayFailure(
      invocation,
      COMMAND_NAMES.init,
      err?.message ?? `${ERR_PREFIX.command}: init returned no result`,
    )
  }
  ensureTemplates(cwd)
  followup(invocation, buildSuccessRelayText(COMMAND_NAMES.init, text))
  return { kind: 'success', text }
}

/**
 * 补落 spec 模板与 CASE 模板副本（core 写盘）。模板是 init 的附属物：资产缺失、
 * 写盘失败或任何非预期异常都只告警，不阻塞 init 成功路径。spec 模板「已存在不
 * 覆盖」，CASE 副本按内容比对刷新（随插件版本同步）。
 * @param cwd init 命令的工作目录（项目根或根下目录均可）
 */
function ensureTemplates(cwd: string): void {
  try {
    const indexTemplate = readResourceText(TEMPLATE_SPEC_INDEX_ENTRY)
    const detailTemplate = readResourceText(TEMPLATE_SPEC_DETAIL_ENTRY)
    if (indexTemplate === null || detailTemplate === null) {
      console.warn(`${ERR_PREFIX.command}: spec template asset missing; skipped`)
      return
    }
    const [err] = ensureSpecTemplates({ root: cwd, indexTemplate, detailTemplate })
    if (err !== null) {
      console.warn(`${ERR_PREFIX.command}: spec templates: ${err.message}`)
    }
  } catch (error) {
    console.warn(`${ERR_PREFIX.command}: spec templates: ${String(error)}`)
  }
  // CASE 模板副本：与 spec 模板独立告警，任一失败不影响另一类模板落盘。
  try {
    const caseTemplate = readResourceText(TEMPLATE_CASE_ENTRY)
    const caseResultTemplate = readResourceText(TEMPLATE_CASE_RESULT_ENTRY)
    if (caseTemplate === null || caseResultTemplate === null) {
      console.warn(`${ERR_PREFIX.command}: CASE template asset missing; skipped`)
    } else {
      const [err] = ensureCaseTemplates({ root: cwd, caseTemplate, caseResultTemplate })
      if (err !== null) {
        console.warn(`${ERR_PREFIX.command}: CASE templates: ${err.message}`)
      }
    }
  } catch (error) {
    console.warn(`${ERR_PREFIX.command}: CASE templates: ${String(error)}`)
  }
}

/**
 * doctor 命令：跑健康检查引擎，followup 注入 JSON 报告 + 引导语触发模型回合。
 * @param invocation 命令调用
 * @returns 成功提示或失败转述回执
 */
function handleDoctor(invocation: CommandInvocation): CommandResult {
  const cwd = cwdOf(invocation)
  if (cwd === null) {
    return relayFailure(
      invocation,
      COMMAND_NAMES.doctor,
      `${ERR_PREFIX.command}: cannot determine the working directory of this session`,
    )
  }
  const [err, report] = runDoctor(cwd)
  if (err !== null || report === null) {
    return relayFailure(
      invocation,
      COMMAND_NAMES.doctor,
      err?.message ?? `${ERR_PREFIX.command}: doctor returned no report`,
    )
  }
  followup(invocation, buildDoctorRelayText(report))
  return {
    kind: 'success',
    text: `Workloom doctor: ${report.summary.total} issue(s) found; handed the health report to the model.`,
  }
}

/**
 * workloom 命令转述消息的来源 kind（0.1.7 起 MessageSourceMap 为可合并扩展类型，
 * 0.4 起统一声明到 /types；消费方对未知 kind 透传）。
 */
declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    workloom: { kind: 'workloom'; plugin: string }
  }
}

/**
 * 通过 followup 注入指引文本并触发模型回合（workloom 来源）。
 * @param invocation 命令调用
 * @param text 注入文本
 */
function followup(invocation: CommandInvocation, text: string): void {
  invocation.agent.followup(
    createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: 'workloom', plugin: SOURCE_PLUGIN },
    }),
  )
}
