import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { getSessionAccessToken, getSessionUser, refresh, subscribeSession } from './session'
import './product-share.css'

export default function ProductShare({ slug }: { slug: string }) {
  const user = useSyncExternalStore(subscribeSession, getSessionUser)
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { setLink(''); setMessage(''); setError('') }, [slug, user?.email])

  async function share() {
    setBusy(true); setError(''); setMessage('')
    try {
      const url = new URL('/san-pham/' + encodeURIComponent(slug), location.origin)
      if (user) {
        let access = getSessionAccessToken() || (await refresh()).access_token
        const send = () => fetch('/api/v1/affiliate/me', { headers: { Authorization: 'Bearer ' + access } })
        let response = await send()
        if (response.status === 401) { access = (await refresh()).access_token; response = await send() }
        const data = await response.json()
        if (!response.ok) throw Error(typeof data.detail === 'string' ? data.detail : 'Chưa lấy được mã giới thiệu. Bạn thử lại nhé.')
        if (!data.is_enabled) throw Error('Chương trình giới thiệu hiện đang tạm dừng.')
        if (typeof data.referral_code !== 'string' || !data.referral_code.trim()) throw Error('Chưa có mã giới thiệu để chia sẻ.')
        url.searchParams.set('ref', data.referral_code)
      }
      setLink(url.href)
      try {
        await navigator.clipboard.writeText(url.href)
        setMessage(user ? 'Đã sao chép link phần mềm kèm mã giới thiệu của bạn.' : 'Đã sao chép link phần mềm.')
      } catch {
        setMessage('Bạn có thể chọn và sao chép đường dẫn bên dưới.')
        requestAnimationFrame(() => input.current?.select())
      }
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }

  return <div className="product-share">
    <button className="btn-secondary" type="button" onClick={share} disabled={busy}>{busy ? 'Đang tạo link…' : 'Chia sẻ phần mềm'}</button>
    <p>{user ? 'Chia sẻ kèm mã giới thiệu của bạn. Khách đăng ký qua link sẽ được ghi nhận.' : <><a href={'/tai-khoan?register=1&return_url=' + encodeURIComponent('/san-pham/' + encodeURIComponent(slug))}>Đăng nhập hoặc đăng ký</a> để chia sẻ kèm mã giới thiệu của bạn.</>}</p>
    {link && <label className="product-share-link">Link chia sẻ<input ref={input} value={link} readOnly onFocus={event => event.target.select()} /></label>}
    {message && <p role="status">{message}</p>}
    {error && <p className="product-share-error" role="alert">{error}</p>}
  </div>
}
