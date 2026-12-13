export type Session = { access_token: string; user: { email: string; full_name: string; role: string } }

let currentUser: Session['user'] | null | undefined
let currentAccessToken: string | undefined
let generation = 0
const listeners = new Set<() => void>()
export const getSessionUser = () => currentUser
export const getSessionAccessToken = () => currentAccessToken
export function subscribeSession(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function publishUser(user: Session['user'] | null) {
  currentUser = user
  listeners.forEach(listener => listener())
}

export async function auth(path: string, body?: object) {
  const revision = generation
  const response = await fetch('/api/v1/auth/' + path, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  const data = await response.json()
  if (!response.ok) {
    if (path === 'refresh' && response.status === 401 && revision === generation) { currentAccessToken = undefined; publishUser(null) }
    throw Error(data.detail || 'Không thể kết nối tài khoản.')
  }
  if (path === 'logout') { generation++; currentAccessToken = undefined; publishUser(null) }
  else if (['login', 'register', 'google'].includes(path)) { generation++; currentAccessToken = data.access_token; publishUser(data.user) }
  else if (path === 'refresh' && revision === generation) { currentAccessToken = data.access_token; publishUser(data.user) }
  return data
}
let refreshing: Promise<Session> | undefined
export function refresh() {
  refreshing ??= auth('refresh').finally(() => { refreshing = undefined }) as Promise<Session>
  return refreshing
}
