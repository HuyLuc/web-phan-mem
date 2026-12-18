import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import ts from 'typescript'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://frontend-test.invalid/quan-tri?tab=catalog' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.FormData = dom.window.FormData
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')

// Import toàn AdminPanel production và các component liên quan, không thay form bằng helper/harness.
const modules = new Map()
async function compile(url) {
  if (modules.has(url.href)) return modules.get(url.href)
  const source = await readFile(url, 'utf8')
  let { outputText } = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
  } })
  outputText = outputText.replace(/import\s+['"][^'"]+\.css['"];?/g, '')
  for (const match of [...outputText.matchAll(/\bfrom\s+(['"])(\.\/[^'"]+)\1/g)]) {
    let dependencyUrl = new URL(match[2] + '.tsx', url)
    try { await access(dependencyUrl) } catch { dependencyUrl = new URL(match[2] + '.ts', url) }
    const dependency = await compile(dependencyUrl)
    outputText = outputText.replaceAll(match[1] + match[2] + match[1], JSON.stringify(dependency))
  }
  for (const specifier of ['react', 'react/jsx-runtime']) {
    outputText = outputText.replaceAll(JSON.stringify(specifier), JSON.stringify(import.meta.resolve(specifier)))
      .replaceAll("'" + specifier + "'", JSON.stringify(import.meta.resolve(specifier)))
  }
  const result = 'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
  modules.set(url.href, result)
  return result
}
const { default: AdminPanel } = await import(await compile(new URL('../src/AdminPanel.tsx', import.meta.url)))

const a = { id: '9b50f7ef-a0a8-4562-b4ae-97f1816eefb8', slug: 'alpha-free', name: 'Alpha miễn phí', short_description: 'Mô tả Alpha', content_md: '# Nội dung Alpha', is_free: true, status: 'draft' }
const b = { id: 'cc49caaf-1bae-40fe-b122-d5e3588f327a', slug: 'beta-pro', name: 'Beta trả phí', short_description: 'Mô tả Beta khác', content_md: '## Nội dung Beta khác', is_free: false, status: 'published' }
const blank = { slug: '', name: '', short_description: '', content_md: '', is_free: false, status: 'draft' }
const fields = product => Object.fromEntries(Object.entries(product).filter(([key]) => key !== 'id'))

async function mount(t, products = [a, b], saveOverride) {
  const container = document.createElement('div'); document.body.append(container)
  const root = createRoot(container)
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET'
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ url, method, body })
    let data
    if (method === 'GET' && url === '/api/v1/admin/products') data = structuredClone(products)
    else if (method === 'GET' && url === '/api/v1/admin/settings') data = {}
    else if (method === 'GET' && /\/(plans|installers)$/.test(url)) data = []
    else if (method === 'GET' && url.startsWith('/api/v1/admin/overview?days=')) {
      const days = Number(url.split('=').at(-1))
      const daily = Object.fromEntries(Array.from({ length: days }, (_, i) => ['2026-11-' + String(i + 1).padStart(2, '0'), 0]))
      data = { as_of: '2026-12-16T00:00:00Z', pages: {}, views: 0, customers: 2, new: 1, active: 1, revenue_vnd: 0,
        sales: 0, confirmed: 0, pending: 0, payment: 'payos', mismatches: 0, stale: true, host: null,
        daily, series: { revenue_vnd: daily, sales: daily, new: daily },
        previous: { revenue_vnd: 0, sales: 0, new: 0, views: 0 },
        demand: { ideas: 1, voters: 5, votes: 5, top: [{ title: 'Công cụ thử', votes: 5 }] } }
    }
    else if (method === 'GET' && url.endsWith('/discovery')) data = { operating_systems: [] }
    else if (method === 'POST' && url.endsWith('/plans')) data = { ...body, id: 'price-qa' }
    else if (method === 'PUT' && url.endsWith('/plans/price-qa')) data = { ...body, id: 'price-qa' }
    else if (['POST', 'PUT'].includes(method) && url.startsWith('/api/v1/admin/products')) {
      assert.ok(['draft', 'published', 'archived'].includes(body.status), 'Payload status phải đúng ProductFields backend')
      const id = method === 'POST' ? '03d1d848-adce-45de-bf18-f1d79c996c97' : url.split('/').at(-1)
      data = saveOverride ? await saveOverride({ id, ...body }) : { id, ...body }
    } else throw Error('Yêu cầu ngoài phạm vi mock catalog: ' + url)
    return new Response(JSON.stringify(data), { status: method === 'POST' ? 201 : 200, headers: { 'Content-Type': 'application/json' } })
  }
  await act(async () => root.render(createElement(AdminPanel, { token: 'fixture-token', renew: async () => 'fixture-token' })))
  t.after(async () => { await act(async () => root.unmount()); container.remove() })
  const form = () => container.querySelector('form[aria-label="Thông tin sản phẩm"]')
  const snapshot = () => Object.fromEntries(Object.keys(blank).map(key => {
    const input = form().elements.namedItem(key)
    return [key, key === 'is_free' ? input.checked : input.value]
  }))
  async function fill(values) {
    await act(async () => {
      for (const [key, value] of Object.entries(values)) {
        const input = form().elements.namedItem(key)
        if (key === 'is_free') { if (input.checked !== value) input.click() }
        else { input.value = value; input.dispatchEvent(new window.Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) }
      }
    })
  }
  async function edit(name) {
    await act(async () => {
      const row = [...container.querySelectorAll('tbody tr')].find(row => row.cells[0].textContent === name)
      assert.ok(row, 'Có sản phẩm trong danh sách: ' + name)
      row.querySelector('button').click()
    })
  }
  async function submit() { await act(async () => form().dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))) }
  async function cancel() {
    await act(async () => [...form().querySelectorAll('button')].find(button => button.textContent === 'Hủy chọn').click())
  }
  return { container, form, snapshot, fill, edit, submit, cancel,
    writes: () => calls.filter(call => ['POST','PUT'].includes(call.method)),
  }
}

test('AdminPanel tạo mới mặc định draft; POST và form/danh sách cập nhật theo response', async t => {
  const view = await mount(t, [], product => ({ ...product, name: 'Tên đã chuẩn hóa từ API' }))
  assert.deepEqual(view.snapshot(), blank)
  const body = { ...fields(b), slug: 'new-app', name: 'Tên nhập', status: 'draft' }
  const { status, ...input } = body
  await view.fill(input) // Không chọn status: phải giữ mặc định draft của form.
  await view.submit()
  assert.deepEqual(view.writes(), [{ url: '/api/v1/admin/products', method: 'POST', body }])
  assert.deepEqual(view.snapshot(), { ...body, name: 'Tên đã chuẩn hóa từ API' })
  assert.match(view.container.querySelector('tbody').textContent, /Tên đã chuẩn hóa từ API/)
  assert.match(view.container.textContent, /Đã lưu thay đổi thành công/)
})

for (const status of ['draft', 'published', 'archived']) {
  test(`AdminPanel submit tạo và sửa đúng status ${status}`, async t => {
    const view = await mount(t)
    const body = { ...fields(a), name: 'Tạo ' + status, status }
    await view.fill(body); await view.submit()
    assert.deepEqual(view.writes()[0], { url: '/api/v1/admin/products', method: 'POST', body })
    const createdId = '03d1d848-adce-45de-bf18-f1d79c996c97'
    await view.fill({ name: 'Sửa ' + status }); await view.submit()
    assert.deepEqual(view.writes()[1], { url: '/api/v1/admin/products/' + createdId, method: 'PUT', body: { ...body, name: 'Sửa ' + status } })
    assert.equal(view.snapshot().status, status)
  })
}

test('AdminPanel từ form trống chọn Sửa draft tải đủ field/checkbox và PUT đúng id, không active', async t => {
  const view = await mount(t)
  assert.deepEqual(view.snapshot(), blank)
  await view.edit(a.name)
  assert.deepEqual(view.snapshot(), fields(a))
  await view.fill({ name: 'Alpha đã sửa' }); await view.submit()
  assert.deepEqual(view.writes(), [{ url: '/api/v1/admin/products/' + a.id, method: 'PUT', body: { ...fields(a), name: 'Alpha đã sửa' } }])
  assert.equal(view.snapshot().name, 'Alpha đã sửa')
  assert.match(view.container.querySelector('tbody').textContent, /Alpha đã sửa/)
})

test('AdminPanel switch A→B→A reset toàn bộ dữ liệu kể cả checkbox/status/bản nháp chưa lưu', async t => {
  const view = await mount(t)
  await view.edit(a.name)
  await view.fill({ slug: 'dirty', name: 'Bản nháp bẩn', short_description: 'dirty short', content_md: 'dirty body', is_free: false, status: 'archived' })
  await view.edit(b.name)
  assert.deepEqual(view.snapshot(), fields(b))
  await view.fill({ name: 'Beta đã sửa' }); await view.submit()
  assert.deepEqual(view.writes(), [{ url: '/api/v1/admin/products/' + b.id, method: 'PUT', body: { ...fields(b), name: 'Beta đã sửa' } }])
  await view.edit(a.name)
  assert.deepEqual(view.snapshot(), fields(a))
})

test('AdminPanel bấm Sửa lại cùng sản phẩm loại bỏ toàn bộ bản nháp chưa lưu', async t => {
  const view = await mount(t)
  await view.edit(a.name)
  await view.fill({ slug:'dirty',name:'Dirty',short_description:'Dirty short',content_md:'Dirty body',is_free:false,status:'archived' })
  await view.edit(a.name)
  assert.deepEqual(view.snapshot(), fields(a))
  assert.equal(view.writes().length, 0)
})

test('AdminPanel tạo draft → mở lại từ GET → Sửa và PUT giữ status draft đúng id', async t => {
  let persisted
  const first = await mount(t, [], product => { persisted = product; return product })
  const body = { ...fields(a), name:'Sản phẩm draft vừa tạo' }
  const { status, ...input } = body
  await first.fill(input); await first.submit()
  assert.equal(persisted.status, 'draft')
  const reopened = await mount(t, [persisted])
  assert.deepEqual(reopened.snapshot(), blank)
  await reopened.edit(persisted.name)
  assert.deepEqual(reopened.snapshot(), fields(persisted))
  await reopened.fill({name:'Draft sửa sau mở lại'}); await reopened.submit()
  assert.deepEqual(reopened.writes(), [{url:'/api/v1/admin/products/'+persisted.id,method:'PUT',body:{...body,name:'Draft sửa sau mở lại'}}])
})

test('AdminPanel Hủy chọn xóa đủ field/checkbox/status; submit tiếp theo là POST, không PUT id cũ', async t => {
  const view = await mount(t)
  await view.edit(a.name)
  await view.fill({ status: 'archived', name: 'Bản nháp cần hủy' })
  await view.cancel()
  assert.deepEqual(view.snapshot(), blank)
  assert.equal([...view.form().querySelectorAll('button')].some(button => button.textContent === 'Hủy chọn'), false)
  const body = { ...fields(b), name: 'Bản mới sau hủy', status: 'draft' }
  await view.fill(body); await view.submit()
  assert.deepEqual(view.writes(), [{ url: '/api/v1/admin/products', method: 'POST', body }])
})

test('AdminPanel sửa cùng id lấy lại giá trị API sau lưu và khóa đổi/hủy mục tiêu khi đang lưu', async t => {
  let finish
  const view = await mount(t, [a,b], product => new Promise(resolve => { finish = () => resolve({ ...product, name: 'Tên trả từ API', slug:'server-slug', short_description:'Server short', content_md:'Server body', is_free:false,status:'published' }) }))
  await view.edit(a.name); await view.fill({ name: 'Tên client' }); await view.submit()
  assert.equal(view.form().querySelector('button').disabled, true)
  assert.equal([...view.form().querySelectorAll('button')].find(button => button.textContent === 'Hủy chọn').disabled, true)
  assert.ok([...view.container.querySelectorAll('tbody button')].every(button => button.disabled))
  await act(async () => finish())
  assert.deepEqual(view.snapshot(), { slug:'server-slug', name:'Tên trả từ API', short_description:'Server short', content_md:'Server body', is_free:false,status:'published' })
  assert.match(view.container.querySelector('tbody').textContent, /Tên trả từ API/)
})

test('Tạo gói vĩnh viễn, đổi thời hạn và tắt gói trong phần chuẩn bị phát hành', async t => {
  const view = await mount(t)
  await view.edit(b.name)
  const panel = view.container.querySelector('.launch-panel')
  const click = async label => act(async () => [...panel.querySelectorAll('button')].find(button => button.textContent === label).click())
  await click('Thêm gói giá')
  const input = name => panel.querySelector('form').elements.namedItem(name)
  input('name').value = 'Gói thử'
  input('code').value = 'goi-thu'
  input('price').value = '20000'
  await click('Lưu gói')
  const body = { name: 'Gói thử', code: 'goi-thu', price_vnd: 20000, duration_days: null, max_devices: 1, is_active: true }
  assert.deepEqual(view.writes()[0], { url: '/api/v1/admin/products/' + b.id + '/plans', method: 'POST', body })
  assert.match(panel.textContent, /Vĩnh viễn/)
  await click('Sửa gói')
  input('days').value = '30'
  input('active').checked = false
  await click('Lưu gói')
  assert.deepEqual(view.writes()[1], { url: '/api/v1/admin/plans/price-qa', method: 'PUT', body: { ...body, duration_days: 30, is_active: false } })
  assert.match(panel.textContent, /Đã tắt/)
  await view.edit(a.name)
  assert.deepEqual(view.snapshot(), fields(a))
  assert.equal(panel.isConnected, false)
  assert.doesNotMatch(view.container.querySelector('.launch-panel').textContent, /Gói thử|Thêm gói giá/)
})

test('Tổng quan mặc định, đổi kỳ và cảnh báo thiếu dữ liệu máy chủ', async t => {
  window.history.replaceState({}, '', '/quan-tri')
  t.after(() => window.history.replaceState({}, '', '/quan-tri?tab=catalog'))
  const { container } = await mount(t)
  assert.equal(container.querySelectorAll('.nv-chart button').length, 7)
  assert.match(container.textContent, /Thiếu dữ liệu mới/)
  assert.match(container.querySelector('.demand-row').textContent, /Công cụ thử5 phiếu/)
  await act(async () => container.querySelectorAll('.metric-switch button')[1].click())
  assert.match(container.textContent, /Kỳ trước bằng 0/)
  assert.doesNotMatch(container.textContent, /Infinity|NaN/)
  const select = container.querySelector('select[aria-label="Kỳ báo cáo"]')
  await act(async () => {
    select.value = '30'
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  assert.equal(container.querySelectorAll('.nv-chart button').length, 30)
  assert.match(container.textContent, /Chưa có lượt xem/)
  assert.equal(container.querySelector('.metric-heading h3').textContent, 'Doanh thu theo ngày')
})

test('Menu quản trị đồng bộ nút, danh sách di động và URL', async t => {
  const { container } = await mount(t)
  const menu = container.querySelector('.console-menu')
  const select = menu.querySelector('select')
  assert.equal(select.value, 'catalog')
  await act(async () => menu.querySelector('button').click())
  assert.equal(select.value, 'overview')
  assert.equal(window.location.search, '?tab=overview')
  await act(async () => {
    select.value = 'catalog'
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  assert.equal(menu.querySelector('[aria-current="page"]').textContent, 'Sản phẩm')
  assert.equal(window.location.search, '?tab=catalog')
})
