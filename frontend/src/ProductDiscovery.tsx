import { useEffect, useState, type FormEvent } from 'react'
import type { MemberRequest } from './customerApi'
export const categories = { productivity: 'Công việc', creative: 'Sáng tạo', utilities: 'Tiện ích', development: 'Lập trình', security: 'Bảo mật' }
export const operatingSystems = { windows: 'Windows', macos: 'macOS', linux: 'Linux' }

export default function ProductDiscovery({ productId, api }: { productId: string; api: MemberRequest }) {
  const [data, setData] = useState<{ category: string | null; operating_systems: string[] } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true; setData(null); setMessage('')
    api(`products/${productId}/discovery`).then(value => {
      if (!value || !Array.isArray(value.operating_systems)) throw Error('Chưa tải được phân loại sản phẩm.')
      if (active) setData(value)
    }).catch(error => { if (active) setMessage(error.message) })
    return () => { active = false }
  }, [productId, attempt])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('')
    const form = new FormData(event.currentTarget)
    try { const result = await api(`products/${productId}/discovery`, 'PUT', { category: form.get('category') || null, operating_systems: form.getAll('operating_systems') }); setData(result); setMessage('Đã lưu phân loại và hệ điều hành.') }
    catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  return <section className="customer-panel"><h2>Phân loại & hệ điều hành</h2><p>Chỉ chọn các hệ điều hành phần mềm thực sự hỗ trợ.</p>{message && <p role="status">{message}</p>}{!data && message && <button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>}{data && <form key={productId} className="customer-form" onSubmit={submit}><label>Nhu cầu sử dụng<select name="category" defaultValue={data.category || ''}><option value="">Chưa phân loại</option>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><fieldset><legend>Hệ điều hành hỗ trợ</legend>{Object.entries(operatingSystems).map(([key,label]) => <label className="customer-checkbox" key={key}><input type="checkbox" name="operating_systems" value={key} defaultChecked={data.operating_systems.includes(key)} />{label}</label>)}</fieldset><button className="btn-primary" disabled={busy}>Lưu phân loại</button></form>}</section>
}
