import { useCallback, useEffect, useState } from 'react'
import { refresh, type Session } from './session'

export type MemberRequest = (path: string, method?: string, body?: object) => Promise<any>

export function useMember() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    refresh().then(value => { if (active) setSession(value) }).catch(error => {
      if (active && !(error as Error).message.includes('Phiên đăng nhập')) setError('Chưa kết nối được tài khoản. Vui lòng thử lại hoặc đăng nhập.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])
  const request: MemberRequest = useCallback(async (path, method = 'GET', body) => {
    if (!session) throw Error('Vui lòng đăng nhập.')
    const send = (access: string) => fetch('/api/v1/' + path, { method, headers: {
      Authorization: 'Bearer ' + access, 'Content-Type': 'application/json',
    }, body: body === undefined ? undefined : JSON.stringify(body) })
    let response = await send(session.access_token)
    if (response.status === 401) {
      const next = await refresh(); setSession(next); response = await send(next.access_token)
    }
    const result = await response.json()
    if (!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : 'Không thể xử lý yêu cầu.')
    return result
  }, [session?.access_token])
  return { session, loading, error, request, retry: () => setAttempt(value => value + 1) }
}
