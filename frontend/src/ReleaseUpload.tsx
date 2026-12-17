import { useState, type FormEvent } from 'react'

type Api = (path: string, method?: string, body?: object) => Promise<any>
export async function uploadAsset(api: Api, releaseId: string, file: File, platform: string, fileType: string, signature: string) {
  if (!file.size) throw Error('Tệp rỗng. Vui lòng chọn bộ cài hoặc gói cập nhật.')
  if (fileType === 'updater_bundle' && !signature.trim()) throw Error('Gói cập nhật bắt buộc có chữ ký .sig.')
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const sha256_hash = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  const ticket = await api(`releases/${encodeURIComponent(releaseId)}/assets/upload-url?filename=${encodeURIComponent(file.name)}&platform=${encodeURIComponent(platform)}`, 'POST')
  if (!ticket.upload_url || !ticket.object_key) throw Error('Chưa nhận được thông tin tải lên hợp lệ.')
  // Không gửi Bearer của web tới object storage; chỉ dùng chữ ký trong URL PUT.
  const result = await fetch(ticket.upload_url, { method: 'PUT', body: file })
  if (!result.ok) throw Error(`Tải file thất bại (${result.status}). Chưa ghi nhận asset; hãy thử lại.`)
  const metadata = { platform, file_type: fileType, file_size_bytes: file.size, sha256_hash,
    r2_object_key: ticket.object_key, tauri_signature: signature.trim() || null }
  try { await api(`releases/${encodeURIComponent(releaseId)}/assets`, 'POST', metadata) }
  catch { throw Error('File đã tải lên nhưng chưa đăng ký được asset. Hãy kiểm tra danh sách asset trước khi tải lại để tránh bản trùng.') }
  return metadata
}

export default function ReleaseUpload({ api, releaseId, onSaved }: { api: Api; releaseId: string; onSaved: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null)
  const [platform, setPlatform] = useState('windows-x86_64')
  const [fileType, setFileType] = useState('installer')
  const [signature, setSignature] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || busy) return
    setBusy(true); setMessage('Đang tính SHA-256, tải file và đăng ký asset…')
    try {
      const metadata = await uploadAsset(api, releaseId, file, platform, fileType, signature)
      setMessage(`Đã tải và đăng ký ${file.name} (${metadata.file_size_bytes} bytes). SHA-256: ${metadata.sha256_hash}`)
      await onSaved()
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }
  return <form className="release-editor" onSubmit={submit} aria-busy={busy}>
    <fieldset className="editor-group" disabled={busy}>
      <legend>Tải bộ cài lên MinIO</legend>
      <label>Tệp bộ cài / cập nhật<input type="file" required onChange={e => { setFile(e.target.files?.[0] || null); setSignature(''); setMessage('') }} /></label>
      {file && <p>{file.name} · {file.size.toLocaleString('vi-VN')} bytes</p>}
      <label>Nền tảng<select value={platform} onChange={e => setPlatform(e.target.value)}>{['windows-x86_64', 'darwin-aarch64', 'darwin-x86_64', 'linux-x86_64'].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Loại tệp<select value={fileType} onChange={e => setFileType(e.target.value)}><option value="installer">Bộ cài</option><option value="updater_bundle">Gói cập nhật</option></select></label>
      <label>Tệp chữ ký .sig<input type="file" accept=".sig,text/plain" onChange={async e => {
        try { const selected = e.target.files?.[0]; if (selected && selected.size > 2000) throw Error('Tệp chữ ký tối đa 2.000 bytes.'); setSignature(selected ? (await selected.text()).trim() : '') }
        catch (err) { setMessage((err as Error).message) }
      }} /></label>
      <label>Nội dung chữ ký<textarea value={signature} maxLength={2000} required={fileType === 'updater_bundle'} onChange={e => setSignature(e.target.value)} /></label>
      <button className="btn-primary" disabled={!file || busy}>{busy ? 'Đang tải…' : 'Tải lên và đăng ký asset'}</button>
    </fieldset>
    <p role="status" style={{ overflowWrap: 'anywhere' }}>{message}</p>
    <p>Chỉ phát hành sau khi đã kiểm tra đủ bộ cài và gói cập nhật có chữ ký. Lỗi tải lên sẽ không tạo asset.</p>
  </form>
}
