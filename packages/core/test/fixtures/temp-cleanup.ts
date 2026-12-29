import { rmSync } from 'node:fs'

/** 临时目录删除重试次数，覆盖 Git 清理期间的短暂目录项变化。 */
const CLEANUP_MAX_RETRIES = 10

/** 每次重试间隔，避免连续重试加剧文件系统竞争。 */
const CLEANUP_RETRY_DELAY_MS = 50

/**
 * 删除测试临时路径。
 *
 * 真实 Git 集成测试会创建嵌套仓库和 worktree；清理时目录项可能短暂变化，
 * 因此显式启用 rmSync 对 ENOTEMPTY 等临时文件系统错误的原生重试。
 */
export function removeTestPath(path: string): void {
  rmSync(path, {
    recursive: true,
    force: true,
    maxRetries: CLEANUP_MAX_RETRIES,
    retryDelay: CLEANUP_RETRY_DELAY_MS,
  })
}
