import { confirmAdmin } from './AdminDialog'
import { useState, type FormEvent } from 'react'

type Row = Record<string, any>
type Api = (path: string, method?: string, body?: object) => Promise<any>
const noteField = <label>Lý do bắt buộc<input name="admin_note" required minLength={3} maxLength={1000} /></label>
const field = (form: FormData, name: string) => String(form.get(name) || '').trim()
const query = (form: FormData) => {
  const params = new URLSearchParams()
  form.forEach((value, key) => { if (String(value).trim()) params.set(key, key.endsWith('_date') ? new Date(String(value)).toISOString() : String(value).trim()) })
  return params
}
function DataRows({ rows }: { rows: Row[] }) {
  return rows.length ? <div className="tx-table-wrap"><table className="tx-table"><thead><tr>{Object.keys(rows[0]).map(key => <th key={key}>{key}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || index}>{Object.keys(rows[0]).map(key => <td key={key} data-label={key}>{row[key] === null ? '—' : typeof row[key] === 'object' ? JSON.stringify(row[key]) : String(row[key])}</td>)}</tr>)}</tbody></table></div> : <p>Không có kết quả.</p>
}

export default function AdminOperations({ api, token, renew, products }: { api: Api; token: string; renew: () => Promise<string>; products: Row[] }) {
  const [tab, setTab] = useState('licenses')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [selected, setSelected] = useState<Row | null>(null)
  const [devices, setDevices] = useState<Row[] | null>(null)
  const [result, setResult] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [filters, setFilters] = useState('')
  const [offset, setOffset] = useState(0)
  const [reportType, setReportType] = useState('deposits')
  const [lookup, setLookup] = useState('')
  const [report, setReport] = useState<Row | null>(null)
  const [plans, setPlans] = useState<Row[]>([])
  async function run(action: () => Promise<void | false>, mutation = false) {
    if (busy) return
    setBusy(true); setError(''); setSuccess('')
    try { const changed = await action(); if (mutation && changed !== false) setSuccess('Đã lưu thay đổi.') }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  function submit(e: FormEvent<HTMLFormElement>, action: (form: FormData) => Promise<void | false>, mutation = false) {
    e.preventDefault(); const form = new FormData(e.currentTarget)
    void run(() => action(form), mutation)
  }
  const endpoint = tab === 'licenses' ? 'licenses' : tab === 'telemetry' ? 'telemetry/reports' : reportType
  async function loadPage(next: number, filter = filters) {
    setRows(await api(endpoint + '?' + filter + '&limit=50&offset=' + next)); setOffset(next)
  }
  async function exportCsv() {
    const dates = new URLSearchParams(filters)
    for (const key of [...dates.keys()]) if (!['from_date', 'to_date'].includes(key)) dates.delete(key)
    const url = '/api/v1/admin/reports/' + reportType + '/export-csv?' + dates
    const send = (access: string) => fetch(url, { headers: { Authorization: 'Bearer ' + access } })
    let response = await send(token)
    if (response.status === 401) response = await send(await renew())
    if (!response.ok) throw Error('Không xuất được CSV. Vui lòng kiểm tra quyền và khoảng ngày.')
    const href = URL.createObjectURL(await response.blob())
    const link = document.createElement('a'); link.href = href; link.download = reportType + '.csv'; link.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return <section className="account-card console-operations" style={{ padding: 20 }} aria-busy={busy}>
    <h2>Công cụ vận hành</h2>
    <nav aria-label="Phân hệ quản trị" className="admin-tabs">{[['dashboard','Tổng quan'],['licenses','Giấy phép & thiết bị'],['support','Tra cứu sự cố'],['telemetry','Báo cáo lỗi'],['reports','Báo cáo đối soát']].map(([value,title]) => <button key={value} className="admin-tab" aria-pressed={tab === value} disabled={busy} onClick={() => { setTab(value); setRows(null); setSelected(null); setDevices(null); setResult(null); setError(''); setSuccess(''); setFilters(''); setOffset(0) }}>{title}</button>)}</nav>
    {busy && <p role="status">Đang xử lý…</p>}{error && <p role="alert">{error}</p>}{success && <p role="status">{success}</p>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
      {tab === 'dashboard' ? <>
        <form onSubmit={e => submit(e, async form => { setResult(await api('dashboard?' + query(form))) })}>
          <label>Từ thời điểm (bao gồm)<input name="from_date" type="datetime-local" /></label><label>Đến thời điểm (không bao gồm)<input name="to_date" type="datetime-local" /></label><button>Tải tổng quan</button>
        </form>
        <p>Chỉ số tài chính/đơn hàng theo khoảng ngày; license đang hoạt động, webhook chưa khớp và báo lỗi mở là số hiện tại.</p>
        {result && <dl className="admin-metrics">{Object.entries({actual_deposits_vnd:'Tiền nạp thực nhận',completed_revenue_vnd:'Doanh thu hoàn tất',refunded_amount_vnd:'Tiền hoàn',total_orders:'Số đơn hàng',active_licenses:'License đang hoạt động',unmatched_webhooks:'Webhook chưa khớp',open_reports:'Báo lỗi đang mở'}).map(([key,label]) => <div key={key}><dt>{label}</dt><dd>{typeof result[key] === 'number' ? new Intl.NumberFormat('vi-VN').format(result[key]) + (key.endsWith('_vnd') ? ' ₫' : '') : 'Chưa có dữ liệu'}</dd></div>)}</dl>}
      </> : tab === 'support' ? <>
        <form onSubmit={e => submit(e, async form => { const q = field(form,'q'); setLookup(q); setResult(await api('support/search?q=' + encodeURIComponent(q) + '&limit=50')) })}>
          <label>Email, Mã bản quyền, mã NAP hoặc ERR<input name="q" required minLength={3} /></label><button className="btn-primary">Tra cứu</button>
        </form>
        {result && <><h3>Kết quả: {lookup}</h3>{Object.entries(result).filter(([,value]) => Array.isArray(value)).map(([key,value]) => <details key={key} open><summary>{key} ({value.length})</summary><DataRows rows={value} /></details>)}</>}
      </> : <>
        <form className="console-filter" key={tab} onSubmit={e => submit(e, async form => { const params = query(form); if (tab === 'reports') params.delete('report_type'); setFilters(params.toString()); await loadPage(0, params.toString()) })}>
          {tab === 'licenses' ? <><label>Tìm email, mã hoặc sản phẩm<input name="q" /></label><label>Email<input name="email" type="email" /></label><label>Mã bản quyền<input name="license_key" /></label><label>Sản phẩm<select name="product_id"><option value="">Tất cả</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Trạng thái<select name="status"><option value="">Tất cả</option>{['active','expired','revoked'].map(s => <option key={s}>{s}</option>)}</select></label></> : <>
            {tab === 'reports' ? <label>Loại báo cáo<select name="report_type" value={reportType} onChange={e => { setReportType(e.target.value); setRows(null); setOffset(0); setFilters('') }}><option value="deposits">Nạp VietQR</option><option value="orders">Đơn mua/gia hạn/hoàn tiền</option><option value="wallet-transactions">Sổ cái ví</option></select></label> : <label>Trace / nội dung<input name="q" /></label>}
            {reportType !== 'wallet-transactions' || tab === 'telemetry' ? <label>Trạng thái<input name="status" placeholder={tab === 'telemetry' ? 'open / investigating / resolved' : 'PAID / PAID_MISMATCH / EXPIRED…'} /></label> : <label>Email khách<input name="user_email" type="email" /></label>}
            <label>Từ thời điểm (giờ máy hiện tại, bao gồm)<input name="from_date" type="datetime-local" /></label><label>Đến thời điểm (không bao gồm)<input name="to_date" type="datetime-local" /></label>
          </>}
          <button className="btn-primary">Lọc dữ liệu</button>
          {tab === 'reports' && <button type="button" className="btn-secondary" onClick={() => run(exportCsv)}>Xuất CSV theo khoảng ngày đã áp dụng</button>}
        </form>
        {rows === null && <p>Chọn bộ lọc rồi bấm Lọc dữ liệu để tải dữ liệu.</p>}
        {rows !== null && <>
          {tab === 'licenses' ? rows.map(row => <article key={row.id} style={{ borderBottom:'1px solid var(--color-ash)',padding:12 }}>
            <p>{row.user_email} · <code>{row.license_key}</code> · {row.status} · {row.expires_at || 'Vĩnh viễn'}</p>
            <button className="btn-secondary" onClick={() => run(async () => { setSelected(row); setDevices(await api('licenses/' + row.id + '/activations')) })}>Quản lý giấy phép / thiết bị</button>
          </article>) : tab === 'telemetry' ? rows.map(row => <article key={row.id}><p>{row.trace_id} · {row.status} · {row.error_summary}</p><button onClick={() => run(async () => setReport(await api('telemetry/reports/' + row.id)))}>Xem chi tiết và log</button></article>) : <DataRows rows={rows} />}
          {rows.length === 0 && tab !== 'reports' && <p>Không có kết quả.</p>}
          <nav aria-label="Phân trang"><button disabled={offset === 0} onClick={() => run(() => loadPage(Math.max(0,offset - 50)))}>Trang trước</button><span> Trang {offset / 50 + 1} </span><button disabled={rows.length < 50} onClick={() => run(() => loadPage(offset + 50))}>Trang sau</button></nav>
        </>}
      </>}
      {tab === 'licenses' && <>
        <details><summary>Cấp giấy phép thủ công (không trừ ví)</summary><form onSubmit={e => submit(e, async form => { await api('licenses/manual','POST',{user_email:field(form,'user_email'),plan_id:field(form,'plan_id'),admin_note:field(form,'admin_note')}); await loadPage(0) },true)}>
          <label>Email khách<input type="email" name="user_email" required /></label>
          <label>Sản phẩm<select defaultValue="" onChange={e => { const id=e.target.value; setPlans([]); if(id) void run(async () => setPlans(await api('products/'+encodeURIComponent(id)+'/plans'))) }}><option value="">Chọn sản phẩm</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>Gói giá<select name="plan_id" required><option value="">Chọn sản phẩm để tải gói</option>{plans.filter(p => p.is_active).map(p => <option key={p.id} value={p.id}>{p.name} · {p.duration_days || 'Vĩnh viễn'} · {p.max_devices} máy</option>)}</select></label>
          {noteField}<button className="btn-primary">Cấp giấy phép</button>
        </form></details>
        {selected && <section><h3>Quản lý {selected.license_key}</h3>
          <form onSubmit={e => submit(e, async form => { const updated=await api('licenses/'+selected.id+'/extend','POST',{days:Number(field(form,'days')),admin_note:field(form,'admin_note')}); setSelected(updated); await loadPage(offset) },true)}><label>Số ngày gia hạn<input type="number" name="days" required min={1} max={36500} /></label>{noteField}<button disabled={selected.status === 'revoked' || selected.expires_at === null}>Gia hạn thủ công</button></form>
          <form onSubmit={e => submit(e, async form => { if(!await confirmAdmin('Thu hồi giấy phép', 'Giấy phép ' + selected.license_key + ' và mọi thiết bị đang sử dụng sẽ bị vô hiệu hóa.', true)) return false; setSelected(await api('licenses/'+selected.id+'/revoke','POST',{admin_note:field(form,'admin_note')})); setDevices(await api('licenses/'+selected.id+'/activations')); await loadPage(offset) },true)}>{noteField}<button disabled={selected.status === 'revoked'}>Thu hồi giấy phép</button></form>
          {devices?.map(device => <div key={device.id}><p>{device.device_name} · {device.hwid_masked} · Online cuối: {device.last_seen_at || '—'} · {device.revoked_at ? 'Đã gỡ' : 'Đang dùng'}</p>{!device.revoked_at && <form onSubmit={e => submit(e, async form => { if(!await confirmAdmin('Gỡ thiết bị', device.device_name + ' · ' + device.hwid_masked + ' sẽ mất kích hoạt.', true)) return false; await api(`licenses/${selected.id}/activations/${device.id}/revoke`,'POST',{admin_note:field(form,'admin_note')}); setDevices(await api('licenses/'+selected.id+'/activations')) },true)}>{noteField}<button>Gỡ thiết bị</button></form>}</div>)}
          {devices?.length === 0 && <p>Chưa có thiết bị.</p>}
        </section>}
      </>}
      {tab === 'reports' && <details><summary>Điều chỉnh ví thủ công</summary><form onSubmit={e => submit(e, async form => {
        const amount=Number(field(form,'amount_vnd'))
        if(!Number.isSafeInteger(amount) || amount === 0) throw Error('Nhập số tiền nguyên khác 0; số âm để khấu trừ.')
        if(!await confirmAdmin('Điều chỉnh ví', 'Thay đổi số dư ' + field(form,'user_email') + ' một khoản ' + amount.toLocaleString('vi-VN', { signDisplay: 'always' }) + ' ₫.', true)) return false
        const value=await api('wallets/adjust','POST',{user_email:field(form,'user_email'),amount_vnd:amount,admin_note:field(form,'admin_note')})
        setResult(value)
      },true)}><label>Email khách<input name="user_email" type="email" required /></label><label>Số tiền cộng/trừ (VNĐ)<input name="amount_vnd" type="number" step={1} min={-1000000000} max={1000000000} required /></label>{noteField}<button>Điều chỉnh ví và ghi sổ cái</button></form>{result?.balance_vnd !== undefined && <p>Số dư sau điều chỉnh: {Number(result.balance_vnd).toLocaleString('vi-VN')}đ</p>}</details>}
      {tab === 'telemetry' && report && <section><h3>{report.trace_id}</h3><p>{report.error_summary} · {report.app_version} · {report.os_info}</p><pre style={{ whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:360,overflow:'auto' }}>{typeof report.log_payload === 'string' ? report.log_payload : JSON.stringify(report.log_payload,null,2)}</pre><form onSubmit={e => submit(e, async form => { await api('telemetry/reports/'+report.id,'PATCH',{status:field(form,'status')}); setReport(await api('telemetry/reports/'+report.id)); await loadPage(offset) },true)}><label>Tiến độ<select name="status" defaultValue={report.status} key={report.id+report.status}>{['open','investigating','resolved'].map(s => <option key={s}>{s}</option>)}</select></label><button>Lưu tiến độ</button></form></section>}
    </fieldset>
  </section>
}
