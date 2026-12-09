import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

// Chạy chính hàm production; không cần khởi động React hoặc chạm R2 thật.
const source = (await readFile(new URL('../src/ReleaseUpload.tsx', import.meta.url), 'utf8'))
  .split('export default function')[0].replace(/^import .*$/m, '')
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const { uploadAsset } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'))
const file = new File(['abc'], 'installer.exe')

test('PUT thành công rồi mới đăng ký đúng size/hash/signature, không gửi Bearer tới R2', async () => {
  const events = []
  const api = async (path, method, body) => { events.push({ path, method, body }); return { upload_url: 'https://storage.invalid/put', object_key: 'releases/fixture/installer.exe' } }
  globalThis.fetch = async (url, init) => { events.push({ url, init }); return new Response(null, { status: 200 }) }
  const result = await uploadAsset(api, 'release-id', file, 'windows-x86_64', 'updater_bundle', ' signed-fixture ')
  assert.equal(events.length, 3)
  assert.match(events[0].path, /upload-url\?filename=installer.exe/)
  assert.equal(events[1].init.method, 'PUT')
  assert.equal(events[1].init.headers, undefined)
  assert.equal(events[1].init.body, file)
  assert.equal(events[2].path, 'releases/release-id/assets')
  assert.equal(result.file_size_bytes, 3)
  assert.equal(result.sha256_hash, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(result.tauri_signature, 'signed-fixture')
})
test('PUT thất bại không đăng ký asset', async () => {
  const calls = []
  const api = async path => { calls.push(path); return { upload_url: 'https://storage.invalid/put', object_key: 'fixture' } }
  globalThis.fetch = async () => new Response(null, { status: 503 })
  await assert.rejects(uploadAsset(api, 'id', file, 'windows-x86_64', 'installer', ''), /Chưa ghi nhận asset/)
  assert.equal(calls.length, 1)
})
test('Gói cập nhật thiếu .sig bị chặn trước khi xin URL', async () => {
  let calls = 0
  await assert.rejects(uploadAsset(async () => { calls++ }, 'id', file, 'windows-x86_64', 'updater_bundle', ''), /bắt buộc/)
  assert.equal(calls, 0)
})
test('Đăng ký lỗi sau PUT báo đúng trạng thái và không tự retry', async () => {
  let calls = 0
  const api = async () => { if (++calls === 2) throw Error('fixture'); return { upload_url: 'https://storage.invalid/put', object_key: 'fixture' } }
  globalThis.fetch = async () => new Response(null, { status: 200 })
  await assert.rejects(uploadAsset(api, 'id', file, 'windows-x86_64', 'installer', ''), /File đã tải lên nhưng chưa đăng ký/)
  assert.equal(calls, 2)
})
