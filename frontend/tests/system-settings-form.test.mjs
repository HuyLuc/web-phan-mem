import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { act, createElement, useState } from 'react'
import ts from 'typescript'

// Mount form production thật; không truy cập trình duyệt/DB/dịch vụ QA.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://frontend-test.invalid/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const source = await readFile(new URL('../src/SystemSettingsForm.tsx', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
} })
const resolved = outputText.replaceAll('"react"', JSON.stringify(import.meta.resolve('react')))
  .replaceAll("'react'", JSON.stringify(import.meta.resolve('react')))
  .replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')))
const { default: SystemSettingsForm } = await import('data:text/javascript;base64,' + Buffer.from(resolved).toString('base64'))
const initial = {
  maintenance_mode: false, deposit_promo_enabled: false, affiliate_enabled: true,
  min_deposit_vnd: 10000, offline_grace_days: 7, qr_expire_minutes: 15,
  deposit_promo_min_vnd: 10000, deposit_promo_percent: 10, affiliate_commission_percent: 5,
  vietqr_account_no: '0012345', vietqr_bank_id: '970422', vietqr_account_name: 'Tên tài khoản',
  deposit_promo_title: 'Ưu đãi', support_email: 'support@example.invalid', support_contact_url: 'https://support.example.invalid',
}

async function mount(t, apiOverride) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const calls = []
  let state
  let updateSettings
  function Harness() {
    const [settings, setSettings] = useState({ ...initial })
    state = settings; updateSettings = setSettings
    const api = async (path, method, body) => {
      // Chụp JSON wire thực của callback API mà AdminPanel sử dụng.
      const request = { path, method, body: JSON.parse(JSON.stringify(body)) }
      calls.push(request)
      if (apiOverride) return apiOverride(request)
      return { key: path.slice('settings/'.length), value: request.body.value }
    }
    return createElement(SystemSettingsForm, { settings, api, onSaved: (key, value) => setSettings(previous => ({ ...previous, [key]: value })) })
  }
  await act(async () => root.render(createElement(Harness)))
  t.after(async () => { await act(async () => root.unmount()); container.remove() })
  async function select(key) {
    await act(async () => {
      const element = container.querySelector('[name="setting_key"]')
      element.value = key; element.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
  }
  async function fill(value) {
    await act(async () => {
      const input = container.querySelector('[name="value"]')
      if (input.tagName === 'SELECT') {
        input.value = value; input.dispatchEvent(new window.Event('change', { bubbles: true }))
      } else {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
        input.dispatchEvent(new window.Event('input', { bubbles: true }))
      }
    })
  }
  async function submit() {
    await act(async () => container.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })))
  }
  return { container, calls, select, fill, submit, state: () => state,
    value: () => container.querySelector('[name="value"]').value,
    saved: () => container.querySelector('output').textContent,
    update: async values => act(async () => updateSettings(previous => ({ ...previous, ...values }))),
  }
}

test('form thật gửi int JSON, hiển thị sau lưu và giữ đúng khi chuyển khóa/quay lại', async t => {
  const form = await mount(t)
  await form.select('min_deposit_vnd'); await form.fill('20000'); await form.submit()
  assert.deepEqual(form.calls, [{ path: 'settings/min_deposit_vnd', method: 'PUT', body: { value: 20000 } }])
  assert.equal(form.state().min_deposit_vnd, 20000)
  assert.equal(form.saved(), '20000')
  assert.match(form.container.textContent, /Đã lưu cấu hình thành công/)
  await form.select('maintenance_mode'); assert.equal(form.value(), 'false')
  await form.select('min_deposit_vnd'); assert.equal(form.value(), '20000')
})

for (const key of ['maintenance_mode', 'deposit_promo_enabled', 'affiliate_enabled']) {
  for (const value of [true, false]) {
    test(`form thật gửi boolean ${value} cho ${key}, không chuyển "false" thành true`, async t => {
      const form = await mount(t)
      await form.select(key); await form.fill(String(value)); await form.submit()
      assert.deepEqual(form.calls[0], { path: 'settings/' + key, method: 'PUT', body: { value } })
      assert.equal(form.state()[key], value)
      assert.equal(form.saved(), String(value))
      await form.select('vietqr_account_no'); assert.equal(form.value(), initial.vietqr_account_no)
      await form.select(key); assert.equal(form.value(), String(value))
    })
  }
}

for (const [key, text] of [['vietqr_account_no', '000012345678'], ['deposit_promo_title', '  001 Ưu đãi  '], ['support_email', '']]) {
  test(`form thật giữ string nguyên vẹn cho ${key}`, async t => {
    const form = await mount(t)
    await form.select(key); await form.fill(text); await form.submit()
    assert.deepEqual(form.calls[0].body, { value: text })
    assert.equal(typeof form.state()[key], 'string')
    assert.equal(form.value(), text)
    assert.equal(form.saved(), JSON.stringify(text))
  })
}

test('form thật chấp nhận đúng biên số nguyên theo từng miền', async t => {
  const form = await mount(t)
  for (const [key, value] of [
    ['offline_grace_days', 1], ['qr_expire_minutes', 2147483647], ['min_deposit_vnd', 2147483647],
    ['deposit_promo_min_vnd', 0], ['deposit_promo_percent', 0], ['deposit_promo_percent', 100], ['affiliate_commission_percent', 100],
  ]) {
    await form.select(key); await form.fill(String(value)); await form.submit()
    assert.deepEqual(form.calls.at(-1).body, { value })
    assert.equal(form.state()[key], value)
  }
  assert.equal(form.calls.length, 7)
})

test('submit form thật với số rỗng/thập phân/exponent/âm/vượt miền không gọi API, không đổi giá trị đã lưu', async t => {
  const form = await mount(t)
  const invalid = [
    ...['min_deposit_vnd','offline_grace_days','qr_expire_minutes'].flatMap(key =>
      ['', '   ', '1.5', '1e3', 'NaN', 'Infinity', '-1', '0', '2147483648', '9007199254740993'].map(value => [key, value])),
    ['deposit_promo_min_vnd','-1'], ['deposit_promo_min_vnd','2147483648'],
    ['deposit_promo_percent','101'], ['deposit_promo_percent','0.5'], ['affiliate_commission_percent','101'],
  ]
  for (const [key, value] of invalid) {
    await form.select(key); await form.fill(value); await form.submit()
    assert.equal(form.calls.length, 0, key + ': ' + JSON.stringify(value))
    assert.equal(form.state()[key], initial[key])
    assert.match(form.container.querySelector('[role="alert"]').textContent, /số nguyên/)
    assert.equal(form.container.querySelector('[name="value"]').getAttribute('aria-invalid'), 'true')
  }
})

test('form thật chặn boolean chưa chọn, chuỗi quá dài, email/URL sai trước API', async t => {
  const form = await mount(t)
  for (const [key, text] of [['maintenance_mode',''], ['vietqr_account_no','0'.repeat(255)], ['support_email','not-email'], ['support_contact_url','javascript:alert(1)']]) {
    await form.select(key); await form.fill(text); await form.submit()
    assert.ok(form.container.querySelector('[role="alert"]'))
    assert.equal(form.calls.length, 0)
    assert.equal(form.state()[key], initial[key])
  }
})

test('form thật lỗi API không báo thành công hoặc đổi cấu hình; chuyển khóa loại bỏ bản nháp lỗi', async t => {
  const form = await mount(t, () => { throw Error('Lỗi lưu mô phỏng') })
  await form.select('min_deposit_vnd'); await form.fill('30000'); await form.submit()
  assert.equal(form.calls.length, 1)
  assert.equal(form.state().min_deposit_vnd, 10000)
  assert.equal(form.saved(), '10000')
  assert.match(form.container.querySelector('[role="alert"]').textContent, /Lỗi lưu mô phỏng/)
  assert.doesNotMatch(form.container.textContent, /Đã lưu cấu hình thành công/)
  await form.select('vietqr_account_no'); await form.select('min_deposit_vnd')
  assert.equal(form.value(), '10000')
  assert.equal(form.container.querySelector('[role="alert"]'), null)
})

test('response sai kiểu bị chặn, dữ liệu settings tải lại cập nhật đúng field hiện tại', async t => {
  const form = await mount(t, request => ({ key: request.path.slice('settings/'.length), value: String(request.body.value) }))
  await form.select('offline_grace_days'); await form.fill('14'); await form.submit()
  assert.match(form.container.querySelector('[role="alert"]').textContent, /không khớp/)
  assert.equal(form.state().offline_grace_days, 7)
  await form.update({ offline_grace_days: 21 })
  assert.equal(form.value(), '21')
  assert.equal(form.saved(), '21')
})

test('form đang lưu khóa điều khiển và chỉ hiển thị thành công sau API xác nhận', async t => {
  let finish
  const form = await mount(t, request => new Promise(resolve => { finish = () => resolve({ key: request.path.slice('settings/'.length), value: request.body.value }) }))
  await form.select('maintenance_mode'); await form.fill('true'); await form.submit()
  assert.equal(form.container.querySelector('fieldset').disabled, true)
  assert.equal(form.container.querySelector('form').getAttribute('aria-busy'), 'true')
  assert.equal(form.state().maintenance_mode, false)
  await act(async () => finish())
  assert.equal(form.state().maintenance_mode, true)
  assert.equal(form.container.querySelector('fieldset').disabled, false)
})
