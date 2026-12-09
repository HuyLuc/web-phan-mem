import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

async function importTypeScript(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
  } })
  const resolved = outputText.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')))
  return import('data:text/javascript;base64,' + Buffer.from(resolved).toString('base64'))
}
const { loadLicenseDevices } = await importTypeScript('../src/licenseDeviceApi.ts')
const { default: LicenseDevices } = await importTypeScript('../src/LicenseDevices.tsx')

// Đúng DeviceActivationView trong backend/app/license_server.py: không có trường hwid.
const activation = {
  id: 'dc4c0a44-5659-4ef7-866d-f77a00e333dc',
  device_name: 'Máy Windows đã kích hoạt',
  hwid_masked: 'a1b2c3...d4e5f6',
  app_version: '1.0.0',
  is_active: true,
  activated_at: '2026-12-08T12:00:00Z',
  last_seen_at: '2026-12-08T12:30:00Z',
  revoked_at: null,
}
const baseProps = { loading: false, removingId: null, activeCount: 1, maxDevices: 2, onRetry() {}, onDeactivate() {} }
const render = props => renderToStaticMarkup(createElement(LicenseDevices, { ...baseProps, ...props }))
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

test('response theo hợp đồng backend có ít nhất một máy render nguyên hwid_masked, không cần HWID thô', async () => {
  let sent
  const devices = await loadLicenseDevices('license-fixture', 'fixture-token', async (url, init) => {
    sent = { url, init }; return json([activation])
  })
  const html = render({ devices })
  assert.match(html, /Máy Windows đã kích hoạt/)
  assert.match(html, /HWID: a1b2c3\.\.\.d4e5f6/)
  assert.match(html, /Gỡ máy này/)
  assert.doesNotMatch(html, /role="alert"/)
  assert.equal(sent.url, '/api/v1/licenses/license-fixture/devices')
  assert.equal(sent.init.headers.Authorization, 'Bearer fixture-token')
})

test('nếu server có trường ngoài hợp đồng, loader loại HWID thô khỏi dữ liệu UI', async () => {
  const devices = await loadLicenseDevices('id', 'token', async () => json([{ ...activation, hwid: 'RAW-HWID-MUST-NOT-BE-USED' }]))
  assert.equal(Object.hasOwn(devices[0], 'hwid'), false)
  assert.doesNotMatch(render({ devices }), /RAW-HWID/)
})

test('chỉ response [] thành công mới hiện trạng thái chưa có thiết bị', async () => {
  const devices = await loadLicenseDevices('id', 'token', async () => json([]))
  assert.match(render({ devices }), /Chưa có thiết bị nào kích hoạt/)
})

for (const status of [401, 403, 500]) {
  test(`HTTP ${status} không được nhận nhầm là dữ liệu, render cảnh báo và nút thử lại`, async () => {
    let failure
    try { await loadLicenseDevices('id', 'token', async () => json([activation], status)) }
    catch (error) { failure = error }
    assert.ok(failure instanceof Error)
    const html = render({ error: failure.message })
    assert.match(html, /role="alert"/)
    assert.match(html, /<button[^>]*>Thử lại<\/button>/)
    assert.doesNotMatch(html, /Chưa có thiết bị nào kích hoạt/)
  })
}

test('JSON hỏng có thông báo/retry, kể cả khi còn dữ liệu từ lần tải trước', async () => {
  await assert.rejects(loadLicenseDevices('id', 'token', async () => new Response('<html>bad gateway</html>')), /không phải JSON hợp lệ/)
  const html = render({ devices: [activation], error: 'Phản hồi danh sách thiết bị không phải JSON hợp lệ. Vui lòng thử lại.' })
  assert.match(html, /role="alert"/)
  assert.match(html, />Thử lại<\/button>/)
  assert.doesNotMatch(html, /Gỡ máy này/)
})

for (const [name, body] of [
  ['object thay vì mảng', { detail: 'not an array' }],
  ['phần tử null', [null]],
  ['chỉ có HWID thô, thiếu hwid_masked', [{ ...activation, hwid_masked: undefined, hwid: 'RAW-HWID' }]],
  ['is_active sai kiểu', [{ ...activation, is_active: 'true' }]],
  ['thời gian sai định dạng', [{ ...activation, last_seen_at: 'invalid-date' }]],
]) {
  test(`response sai shape: ${name} bị chặn trước render`, async () => {
    await assert.rejects(loadLicenseDevices('id', 'token', async () => json(body)), /không đúng định dạng/)
    assert.match(render({ error: 'Dữ liệu danh sách thiết bị không đúng định dạng. Vui lòng thử lại.' }), /role="alert"/)
  })
}

test('lỗi mạng có thể tải lại thành công và render máy mà không còn cảnh báo', async () => {
  let attempt = 0
  const request = async () => { if (++attempt === 1) throw Error('offline fixture'); return json([activation]) }
  await assert.rejects(loadLicenseDevices('id', 'token', request), /Không thể kết nối/)
  const devices = await loadLicenseDevices('id', 'token', request)
  const html = render({ devices })
  assert.equal(attempt, 2)
  assert.match(html, /a1b2c3\.\.\.d4e5f6/)
  assert.doesNotMatch(html, /role="alert"/)
})

test('loading có thông báo, khóa retry và không hiện rỗng/thao tác dữ liệu cũ', () => {
  const html = render({ devices: [activation], loading: true })
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /Đang tải danh sách thiết bị/)
  assert.match(html, /<button[^>]*disabled=""/)
  assert.doesNotMatch(html, /Gỡ máy này|Chưa có thiết bị nào kích hoạt/)
})
