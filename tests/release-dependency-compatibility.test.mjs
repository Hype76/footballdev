import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { once } from 'node:events'
import test from 'node:test'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { minify } from 'terser'

const root = process.cwd()
const scopes = ['.', 'apps/parent-mobile', 'apps/coach-mobile']
const wsCopies = new Map()
for (const scope of scopes) {
  const lock = JSON.parse(fs.readFileSync(path.join(scope, 'package-lock.json')))
  for (const [location, pkg] of Object.entries(lock.packages)) {
    if (/node_modules\/ws$/.test(location) && !wsCopies.has(pkg.version)) wsCopies.set(pkg.version, path.resolve(scope, location))
  }
}

test('all installed graphs use the approved fixes while mobile native versions stay unchanged', () => {
  for (const scope of scopes) {
    const pkg = JSON.parse(fs.readFileSync(path.join(scope, 'package.json')))
    const lock = JSON.parse(fs.readFileSync(path.join(scope, 'package-lock.json')))
    for (const [location, entry] of Object.entries(lock.packages)) {
      if (/node_modules\/tar$/.test(location)) assert.equal(entry.version, '8.1.10')
      if (/node_modules\/terser$/.test(location)) assert.equal(entry.version, '5.51.4')
      if (/node_modules\/ws$/.test(location)) assert.ok(['6.2.7', '7.5.14', '8.23.1'].includes(entry.version))
      if (/node_modules\/fast-xml-parser$/.test(location)) assert.equal(entry.version, '5.12.1')
    }
    if (scope !== '.') {
      assert.equal(pkg.version, scope === 'apps/coach-mobile' ? '1.6.0' : '1.5.0')
      assert.equal(pkg.dependencies['react-native'], '0.81.5')
      assert.equal(pkg.dependencies.expo, '~54.0.37')
    }
  }
})

test('default XML validation completes the whitespace/stray-equals denial-of-service fixture promptly', () => {
  const parser = new XMLParser({ ignoreAttributes: false })
  assert.equal(parser.parse('<player number="9"><name>Sample</name></player>').player.name, 'Sample')
  const input = '<root' + ' '.repeat(80_000) + '=></root>'
  const started = performance.now()
  XMLValidator.validate(input)
  new XMLParser().parse(input, true)
  assert.ok(performance.now() - started < 2000, 'Malformed attributes must not trigger repeated quadratic rescans')
})

test('minification preserves execution without copying input source contents into output maps by default', async () => {
  const marker = 'private-original-source-marker'
  const map = { version: 3, file: 'input.js', sources: ['private.js'], sourcesContent: [marker], names: [], mappings: 'AAAA' }
  const result = await minify({ 'input.js': 'function square(value) { return value * value; }' }, {
    sourceMap: { content: JSON.stringify(map), filename: 'output.js', url: 'output.js.map' },
  })
  assert.equal(Function(result.code + '\n;return square(3)')(), 9)
  assert.equal(JSON.parse(result.map).sourcesContent, undefined)
  assert.ok(!result.map.includes(marker))
})

for (const [version, directory] of wsCopies) {
  test('WebSocket ' + version + ' retains message and ping/pong interoperability', { timeout: 5000 }, async t => {
    const require = createRequire(path.join(root, 'package.json'))
    const WebSocket = require(directory)
    const Server = WebSocket.WebSocketServer || WebSocket.Server
    const server = new Server({ host: '127.0.0.1', port: 0 })
    const clients = []
    t.after(async () => {
      for (const client of clients) client.terminate()
      for (const client of server.clients) client.terminate()
      await new Promise(resolve => server.close(resolve))
    })
    await once(server, 'listening')
    server.on('connection', client => client.on('message', data => client.send(data)))
    const client = new WebSocket('ws://127.0.0.1:' + server.address().port)
    clients.push(client)
    await once(client, 'open')
    const message = once(client, 'message')
    client.send('fixture-update')
    assert.equal(String((await message)[0]), 'fixture-update')
    const pong = once(client, 'pong')
    client.ping('heartbeat')
    assert.equal(String((await pong)[0]), 'heartbeat')
  })
}
