/**
 * 分值规则（全站唯一来源）：
 * - 每个项目最多 2 分
 * - 只允许 0.5 / 1 / 1.5 / 2 四个档位
 * - 分值只能由数字键盘输入（不支持小数以外的字符，也不支持负数）
 */
export const SCORE_MIN = 0.5
export const SCORE_MAX = 2

/** 合法的四档分值 */
export const SCORE_LEVELS: readonly number[] = [0.5, 1, 1.5, 2]

/** 输入框档位选项（供 USelect 使用） */
export const SCORE_LEVEL_OPTIONS = SCORE_LEVELS.map((v) => ({ label: `${v} 分`, value: v }))

/** 归一化为数字（NaN -> null） */
export function toScoreNum(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(n) ? n : null
}

/** 是否为合法档位（0.5 / 1 / 1.5 / 2） */
export function isScoreLevel(raw: unknown): boolean {
  const n = toScoreNum(raw)
  return n !== null && SCORE_LEVELS.includes(n)
}

/**
 * 清洗数字键盘的输入：只保留数字与一个小数点（不含负号、字母等），
 * 已排除负号，避免出现「-1」之类非法内容。
 */
export function sanitizeScoreInput(raw: unknown): string {
  const s = String(raw ?? '').replace(/[^\d.]/g, '')
  const firstDot = s.indexOf('.')
  if (firstDot === -1) return s
  // 只保留第一个小数点，其余去掉
  return s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '')
}

/**
 * 校验分值，返回错误信息；合法返回 null。
 * @param raw 原始输入
 * @param opts.required 是否必填（true 时空值报错）
 */
export function validateScore(raw: unknown, opts: { required?: boolean } = {}): string | null {
  const n = toScoreNum(raw)
  if (n === null) return opts.required ? '请选择分值' : null
  if (n <= 0) return '分值必须大于 0'
  if (n > SCORE_MAX) return `分值最多 ${SCORE_MAX} 分`
  if (!SCORE_LEVELS.includes(n)) return '分值只能是 0.5、1、1.5、2 分'
  return null
}
