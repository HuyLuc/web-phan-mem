import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

let counter = 0
async function load(t) {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  const source = await readFile(new URL('../src/session.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
  return import('data:text/javascript;base64,' + Buffer.from(outputText + `\n// test ${counter++}`).toString('base64'))
}
const user = { email: 'customer@example.com', full_name: 'Khách hàng', role: 'customer' }
const reply = data => new Response(JSON.stringify(data), { status: 200 })

test('login and logout publish the user profile without persisting access tokens', async t => {
  const module = await load(t)
  const changes = []
  const unsubscribe = module.subscribeSession(() => changes.push(module.getSessionUser()))
  globalThis.fetch = async url => reply(url.endsWith('/logout') ? { ok: true } : { access_token: 'ephemeral-token', user })
  assert.equal(module.getSessionUser(), undefined)
  await module.auth('login', {})
  assert.deepEqual(module.getSessionUser(), user)
  assert.equal(module.getSessionUser().access_token, undefined)
  assert.equal(module.getSessionAccessToken(), 'ephemeral-token')
  await module.auth('logout')
  assert.equal(module.getSessionUser(), null)
  assert.equal(module.getSessionAccessToken(), undefined)
  assert.equal(changes.length, 2)
  unsubscribe()
})

test('simultaneous refresh consumers share one cookie rotation request', async t => {
  const module = await load(t)
  let calls = 0
  globalThis.fetch = async () => { calls++; return reply({ access_token: 'renewed', user }) }
  await Promise.all([module.refresh(), module.refresh()])
  assert.equal(calls, 1)
  assert.deepEqual(module.getSessionUser(), user)
})

test('a stale refresh cannot restore the header after logout', async t => {
  const module = await load(t)
  let finish
  globalThis.fetch = url => url.endsWith('/refresh') ? new Promise(resolve => { finish = resolve }) : Promise.resolve(reply({ ok: true }))
  const pending = module.refresh()
  await module.auth('logout')
  finish(reply({ access_token: 'stale', user }))
  await pending
  assert.equal(module.getSessionUser(), null)
  assert.equal(module.getSessionAccessToken(), undefined)
})

test('expired refresh clears the profile while transient errors preserve it', async t => {
  const module = await load(t)
  globalThis.fetch = async () => reply({ access_token: 'token', user })
  await module.auth('login')
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Temporary failure' }), { status: 503 })
  await assert.rejects(module.refresh())
  assert.deepEqual(module.getSessionUser(), user)
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Expired' }), { status: 401 })
  await assert.rejects(module.refresh())
  assert.equal(module.getSessionUser(), null)
})
