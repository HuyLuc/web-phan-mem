import { useState } from 'react'

export type DesktopHost = {
  // Adapter của host bọc tauri-plugin-updater; host/plugin xác minh chữ ký khi install.
  checkUpdate: () => Promise<{ version: string; notes: string; install: (onProgress: (received: number, total?: number) => void) => Promise<void> } | null>
  restart: () => Promise<void>
  readSanitizedLogLines: () => Promise<string[]> // Host đọc tauri-plugin-log và lọc bí mật trước khi trả.
}
export default function DesktopSupport({ host, serverUrl, appVersion, osInfo }: {
  host: DesktopHost; serverUrl: string; appVersion: string; osInfo: string
}) {
  const [update, setUpdate] = useState<Awaited<ReturnType<DesktopHost['checkUpdate']>>>(null)
  const [busy, setBusy] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [progress, setProgress] = useState<number | undefined>(undefined)
  const [message, setMessage] = useState('')
  const [description, setDescription] = useState('')
  const [includeLogs, setIncludeLogs] = useState(true)
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setMessage('')
    try { await action() } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }
  return <section aria-busy={busy}>
    <h2>Cập nhật ứng dụng</h2>
    <button disabled={busy || installed} onClick={() => run(async () => { const found=await host.checkUpdate(); setUpdate(found); setProgress(undefined); setMessage(found ? 'Có phiên bản mới.' : 'Bạn đang dùng phiên bản mới nhất.') })}>Kiểm tra cập nhật</button>
    {update && <><h3>Phiên bản {update.version}</h3><p style={{ whiteSpace:'pre-wrap' }}>{update.notes}</p><progress max={100} value={progress} aria-label="Tiến trình tải bản cập nhật" />
      {!installed && <button disabled={busy} onClick={() => run(async () => { await update.install((received,total) => setProgress(total && total > 0 ? Math.min(100,received*100/total) : undefined)); setInstalled(true); setProgress(100); setMessage('Đã xác minh và cài bản cập nhật. Khởi động lại để áp dụng.') })}>Tải và cài bản cập nhật</button>}
    </>}
    {installed && <button disabled={busy} onClick={() => run(() => host.restart())}>Khởi động lại để áp dụng</button>}
    <h2>Gửi báo cáo lỗi</h2>
    <form onSubmit={e => { e.preventDefault(); void run(async () => {
      const lines=includeLogs ? (await host.readSanitizedLogLines()).slice(-200) : []
      const response=await fetch(serverUrl.replace(/\/$/,'')+'/api/v1/telemetry/client-error', {
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({source:'tauri_app',app_version:appVersion.slice(0,30),os_info:osInfo.slice(0,100),error_summary:description.trim() || 'Báo lỗi từ ứng dụng desktop',log_payload:lines.join('\n').slice(-100000)}),
      })
      const result=await response.json()
      if(!response.ok) throw Error(typeof result.detail === 'string' ? result.detail : 'Chưa gửi được báo cáo. Hãy thử lại khi có mạng.')
      if(typeof result.trace_id !== 'string') throw Error('Chưa nhận được mã theo dõi báo cáo.')
      setMessage('Đã gửi báo cáo. Mã hỗ trợ: '+result.trace_id)
    }) }}>
      <label>Mô tả lỗi<textarea value={description} maxLength={10000} onChange={e => setDescription(e.target.value)} /></label>
      <label><input type="checkbox" checked={includeLogs} onChange={e => setIncludeLogs(e.target.checked)} />Gửi kèm tối đa 200 dòng log đã lọc bí mật, phiên bản và hệ điều hành để hỗ trợ kiểm tra.</label>
      <button disabled={busy}>Gửi báo cáo lỗi</button>
    </form>
    <p role="status">{busy ? 'Đang xử lý…' : message}</p>
  </section>
}
