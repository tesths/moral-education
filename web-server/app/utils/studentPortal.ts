const STUDENT_ROOT = '/student'
export const ANDROID_STUDENT_LOGIN = '/login?studentApp=android'

/**
 * Retire the browser student portal while keeping shared student APIs for
 * Android. The caller clears legacy browser sessions before redirecting.
 */
export function retiredStudentRedirect(
  path: string,
  role: string | null | undefined,
): string | null {
  if (path === STUDENT_ROOT || path.startsWith(`${STUDENT_ROOT}/`)) return ANDROID_STUDENT_LOGIN
  if (role === 'student') return ANDROID_STUDENT_LOGIN
  return null
}
