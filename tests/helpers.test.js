const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { createRuntime, runWidget } = require('../preview/scriptable-mock')
const { fixtures } = require('../preview/fixtures')

test('fresh, expired, offline, strict and corrupt local cache', async () => {
  const runtime = createRuntime()
  const cache = runtime.importModule('Cache').entry('demo/a')
  const fail = () => { throw Error('offline') }
  await assert.rejects(cache.get(1000, fail), /offline/)
  assert.deepEqual(await cache.get(1000, () => false), { value: false, offline: false })
  assert.deepEqual(await cache.get(1000, fail, false), { value: false, offline: false })
  assert.deepEqual(await cache.get(0, fail), { value: false, offline: true })
  await assert.rejects(cache.get(0, fail, false), /offline/)
  await cache.get(0, () => 42)
  assert.equal(cache.read().value, 42)
  runtime.store[Object.keys(runtime.store)[0]] = '{'
  assert.equal(cache.read(), null)
  cache.clear()
  assert.deepEqual(runtime.store, {})
})

test('HA state and service use Keychain only, with HTTP errors surfaced', async () => {
  const requests = []
  const runtime = createRuntime({ request(req) {
    requests.push(req)
    return { statusCode: requests.length === 3 ? 401 : 200, body: { state: 'on' } }
  } })
  const { settings, secret } = runtime.importModule('Settings')
  const prefs = settings('demo')
  prefs.save({ size: 2 })
  assert.deepEqual(prefs.read({ size: 1, color: 'red' }), { size: 2, color: 'red' })
  const ha = runtime.importModule('HomeAssistant').client('https://example.invalid/')
  await assert.rejects(ha.state('light.room'), /Missing/)
  secret.set('haos', 'test-token')
  assert.equal((await ha.state('light.room')).state, 'on')
  assert.equal(requests[0].url, 'https://example.invalid/api/states/light.room')
  secret.set('haos', 'Bearer test-token')
  await ha.call('light', 'turn_on', { entity_id: 'light.room' })
  assert.equal(requests[1].method, 'POST')
  assert.equal(requests[1].url, 'https://example.invalid/api/services/light/turn_on')
  assert.equal(JSON.parse(requests[1].body).entity_id, 'light.room')
  for (const req of requests) assert.equal(req.headers.Authorization, 'Bearer test-token')
  await assert.rejects(ha.state('light.room'), /401/)
  assert.doesNotMatch(JSON.stringify(runtime.store), /test-token/)
  secret.remove('haos')
  assert.equal(secret.get('haos'), null)
})

test('deduplicate simultaneous, pending and delivered notifications', async () => {
  const r = createRuntime()
  const send = () => r.importModule('Notifications').once('web', { title: 'Down', body: '503' })
  assert.deepEqual(await Promise.all([send(), send()]), [true, false])
  assert.equal(await send(), false)
  r.delivered.push(r.pending.pop())
  assert.equal(await send(), false)
  r.delivered.pop()
  assert.equal(await send(), true)
})

test('theme and scoped logging', () => {
  const lines = []
  const r = createRuntime({ theme: 'dark', console: { log: s => lines.push(s) } })
  const log = r.importModule('Logger').logger('demo')
  log.debug('hidden')
  log.info('Bearer abc')
  assert.deepEqual(lines, ['[demo] Bearer [redacted]'])
  assert.notEqual(r.importModule('Theme').palette().text.css,
    createRuntime().importModule('Theme').palette().text.css)
})

test('shopping and health widgets render online, error and offline fixtures', async () => {
  const render = (name, i) => runWidget(path.join(__dirname, '../widgets', name + '.js'), fixtures(i))
  assert.match((await render('Shopping list', 0)).html, /Arroz/)
  assert.match((await render('Shopping list', 2)).html, /Actualizado/)
  assert.match((await render('Servers healthz', 0)).html, /Servicios +OK/)
  const down = await render('Servers healthz', 1)
  assert.match(down.html, /Servicios +Caído/)
  assert.equal(down.pending.length, 0)
  assert.match((await render('Servers healthz', 2)).html, /Caché/)
})

test('shopping list first launch, empty list and failed refresh', async () => {
  const file = require.resolve('../widgets/Shopping list.js')
  const first = await runWidget(file, { ...fixtures(), files: {} })
  assert.match(first.html, /Arroz/)
  assert.match((await runWidget(file, { files: first.store })).html, /Arroz/)
  assert.match((await runWidget(file)).html, /Sin datos disponibles/)
  const empty = await runWidget(file, fixtures(1))
  assert.deepEqual(JSON.parse(empty.store['/mock/Documents/local-shoppinglist.json']).items, [])
  const failed = await runWidget(file, { ...fixtures(), request: () => ({ body: {} }) })
  assert.match(failed.html, /Pan/)
  assert.match(failed.html, /Actualizado/)
})
