/**
 * 分值校验（服务端权威校验点）：
 * - 分值必须 > 0，且 <= SCORE_MAX（保留上限，防止异常大值）
 * - 允许任意分值（含小数），不再限定固定档位——前端（Web / 安卓客户端）自行锁死档位，
 *   服务端保持宽松，便于未来扩展新的分值档位。
 *
 * 服务端不信任前端输入，凡是写入 records / rule_items 的分值都必须经此校验。
 */
export const SCORE_MIN = 0
/** 分值上限（含）。放开档位后仅用于防止异常值；如需更大可调整。 */
export const SCORE_MAX = 100

/** 将任意输入解析为数字；无法解析（含负号、字母、空）返回 null */
export function parseScore(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(n) ? n : null
}

/** 是否为合法分值（>0 且 <= SCORE_MAX 的任意数字） */
export function isValidScore(raw: unknown): boolean {
  const n = parseScore(raw)
  return n !== null && n > SCORE_MIN && n <= SCORE_MAX
}

/**
 * 校验分值，合法返回 null，否则返回错误文案。
 * @param raw 原始输入
 * @param opts.required 是否必填（true 时空值报错）
 */
export function scoreError(raw: unknown, opts: { required?: boolean } = {}): string | null {
  const n = parseScore(raw)
  if (n === null) return opts.required ? '分值不能为空' : null
  if (n <= SCORE_MIN) return '分值必须大于 0'
  if (n > SCORE_MAX) return `分值最多 ${SCORE_MAX} 分`
  return null
}
