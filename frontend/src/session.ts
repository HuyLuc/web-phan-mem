export type Session = { access_token: string; user: { email: string; full_name: string; role: string } }

export async function auth(path: string, body?: object) {
  const response = await fetch('/api/v1/auth/' + path, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  const data = await response.json()
  if (!response.ok) throw Error(data.detail || 'Không thể kết nối tài khoản.')
  return data
}
let refreshing: Promise<Session> | undefined
export function refresh() {
  refreshing ??= auth('refresh').finally(() => { refreshing = undefined }) as Promise<Session>
  return refreshing
}
