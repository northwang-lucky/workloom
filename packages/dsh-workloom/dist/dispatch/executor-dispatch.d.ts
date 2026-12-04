import type { AllowToolsConfig } from '@workloom-ai/core';
/** spawn provider 名（DSH in-process 子代理提供方，continuable 能力齐备）。 */
export declare const SPAWN_PROVIDER = "spawn";
/**
 * DSH 原生工具候选名单（显式枚举，非模式；顺序即基集保序基准）。原生工具全集
 * 减去全部 LSP 前缀模式；交互/编排/任务工具不入默认（机制层断根，经
 * subagent_profiles 的 tools.includes 补回）。
 */
export declare const NATIVE_TOOLS: readonly string[];
/** UI Designer 默认基集（无 bash；只给读取、搜索、图片查看、skill 与受限写）。 */
export declare const ROLE_NATIVE_TOOLS: Readonly<Record<string, readonly string[]>>;
/** 角色默认补入的插件工具（ui-designer 恒含设计工具；前端/检查器按设计任务补入）。 */
export declare const ROLE_DEFAULT_INCLUDES: Readonly<Record<string, readonly string[]>>;
/**
 * 读取任务设计方式（PRD UI Design 小节的 `Mode:` 声明；无声明视为非设计任务）。
 * 只读 prd.md，不改任务记录（TaskRecord 不新增 design 字段）。
 */
export declare function readTaskDesignMode(root: string, taskRelPath: string): string | null;
/**
 * 判定目标环境是否具备 LSP 工具面：allow 清单中任一名以 `lsp_` 开头即命中
 * （沿用 hasLspTools 语义；用于交付时过滤纪律段 LSP 句）。
 * @param allowNames 实际下发的 allow 工具名清单（白名单 ∩ 可见集的结果）
 * @returns 是否具备 LSP 工具
 */
export declare function hasLspTooling(allowNames: readonly string[]): boolean;
/**
 * 组装工具白名单：core 机制（NATIVE_TOOLS 原生候选 ± tools 配置，与可见集
 * 求交），本模块投影为 `{ allow }`。
 * @param visibleNames 运行时可见工具名集合（父代理作用域视图投影——原生工具
 *   挂在 agent-plane，无参全局视图枚举不到，不得作为求交源）
 * @param toolsConfig 该角色的 tools 配置（includes/excludes；缺省零行为）
 * @returns `{ allow }` 形状（allow 为空数组时派发前拒绝，不派发无工具面的子代理）
 */
export declare function buildAllowFilter(visibleNames: ReadonlySet<string> | readonly string[], toolsConfig?: AllowToolsConfig | undefined, role?: string | undefined, designMode?: string | null | undefined): {
    allow: string[];
};
/**
 * 设计场景必需工具守卫：被 excludes 移除的必需工具 fail loud（配置错误），
 * 非设计角色与场景不因缺少设计工具被拒；schema/可见性通过不能绕过本检查。
 */
export declare function assertRequiredTools(role: string | undefined, designMode: string | null | undefined, toolsConfig: AllowToolsConfig | undefined, allow: readonly string[]): void;
/**
 * 派发前的白名单兜底：清单为空说明配置与运行时工具面完全错配，拒绝静默派发。
 * @param allow 组装后的 allow 清单
 * @throws 清单为空时抛错
 */
export declare function assertAllowListNonEmpty(allow: readonly string[]): void;
