import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Module, { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { createHash } from 'node:crypto'

const root = process.cwd()
const pre = path.join(root, 'node_modules/@mapbox/node-pre-gyp')
const expo = path.join(root, 'apps/parent-mobile/node_modules/expo/node_modules/@expo/cli')
const requireRoot = createRequire(import.meta.url)
const tarPath = process.env.TAR8_PACKAGE_PATH || path.join(root, 'node_modules/tar')
const tar = requireRoot(tarPath)
assert.equal(requireRoot(path.join(tarPath, 'package.json')).version, '8.1.12')
assert.equal(JSON.parse(fs.readFileSync(path.join(pre, 'package.json'))).version, '2.0.3')
assert.equal(JSON.parse(fs.readFileSync(path.join(expo, 'package.json'))).version, '54.0.27')

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const manifestPath = path.join(root, 'security/tar8-consumer-compatibility.json')
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null
function patched(temp, source, files, patch, library) {
  for (const f of files) {
    const out = path.join(temp, f)
    fs.mkdirSync(path.dirname(out), { recursive: true })
    const installed = fs.readFileSync(path.join(source, f))
    const entry = manifest?.libraries?.[library]?.files?.find(item => item.path === f)
    if (manifest && !entry) throw new Error(`Missing pinned source: ${library}/${f}`)
    if (entry) {
      const original = Buffer.from(entry.originalBase64, 'base64')
      assert.equal(original.length, entry.originalBytes)
      assert.equal(sha256(original), entry.originalSha256)
      assert.ok([entry.originalSha256, entry.patchedSha256].includes(sha256(installed)), `Unrecognised installed source: ${library}/${f}`)
      fs.writeFileSync(out, original)
    } else fs.writeFileSync(out, installed)
  }
  execFileSync('git', ['apply', '--unidiff-zero', path.join(root, patch)], { cwd: temp })
  for (const f of files) {
    const file = path.join(temp, f)
    const result = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
    fs.writeFileSync(file, result, 'utf8')
  }
  if (manifest) for (const f of files) {
    const entry = manifest.libraries[library].files.find(item => item.path === f)
    const result = fs.readFileSync(path.join(temp, f))
    assert.equal(result.length, entry.patchedBytes)
    assert.equal(sha256(result), entry.patchedSha256)
  }
}
function loadPatched(original, patchedFile, mocks = {}, suffix = '') {
  const m = new Module(original)
  m.filename = original
  m.paths = Module._nodeModulePaths(path.dirname(original))
  const normal = m.require.bind(m)
  m.require = name => name === 'tar' ? tar : Object.hasOwn(mocks, name) ? mocks[name] : normal(name)
  m._compile(fs.readFileSync(patchedFile, 'utf8') + suffix, original)
  return m.exports
}
function onceCall(run) {
  let count = 0
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('callback timed out')), 4000)
    run(err => {
      count++
      if (count > 1) return reject(new Error('callback invoked more than once'))
      setTimeout(() => { clearTimeout(timeout); resolve({ err, count }) }, 40)
    })
  })
}

test('tar 8 consumers preserve extraction and callbacks', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-tar8-consumers-'))
  t.after(() => {
    const base = fs.realpathSync(os.tmpdir())
    const actual = fs.realpathSync(temp)
    assert.equal(path.dirname(actual).toLowerCase(), base.toLowerCase())
    assert.ok(path.basename(actual).startsWith('fp-tar8-consumers-'))
    fs.rmSync(actual, { recursive: true, force: true })
  })
  const p = path.join(temp, 'pre'), e = path.join(temp, 'expo')
  fs.mkdirSync(p); fs.mkdirSync(e)
  patched(p, pre, ['lib/install.js', 'lib/package.js'], 'security/patches/tar8-node-pre-gyp-2.0.3.patch', 'preGyp')
  patched(e, expo, ['build/src/utils/npm.js'], 'security/patches/tar8-expo-cli-54.0.27.patch', 'expoCli')
  const source = path.join(temp, 'source'); fs.mkdirSync(path.join(source, 'package/android/HelloWorld'), { recursive: true })
  fs.writeFileSync(path.join(source, 'package/android/HelloWorld/gitignore'), 'ignored')
  fs.writeFileSync(path.join(source, 'package/android/HelloWorld/kept.txt'), 'selected')
  fs.writeFileSync(path.join(source, 'package/android/HelloWorld/skip.txt'), 'filtered')
  const archive = path.join(temp, 'fixture.tgz')
  await tar.create({ file: archive, cwd: source, gzip: true }, ['package'])
  const bytes = fs.readFileSync(archive)
  const expoNpm = loadPatched(path.join(expo, 'build/src/utils/npm.js'), path.join(e, 'build/src/utils/npm.js'))
  const dest = path.join(temp, 'expo-out')
  const delayed = Readable.from((async function* () {
    for (let offset = 0; offset < bytes.length; offset += 17) {
      await new Promise(resolve => setTimeout(resolve, 1))
      yield bytes.subarray(offset, offset + 17)
    }
  })())
  const result = await expoNpm.extractNpmTarballAsync(delayed, { cwd: dest, name: 'My App', fileList: ['package/android/HelloWorld'], filter: x => !x.endsWith('skip.txt') })
  assert.equal(result, createHash('md5').update(bytes).digest('hex'))
  assert.equal(fs.readFileSync(path.join(dest, 'android/myapp/.gitignore'), 'utf8'), 'ignored')
  assert.equal(fs.readFileSync(path.join(dest, 'android/myapp/kept.txt'), 'utf8'), 'selected')
  assert.equal(fs.existsSync(path.join(dest, 'android/myapp/skip.txt')), false)
  const failing = new Readable({ read() { this.destroy(new Error('fixture input failure')) } })
  await assert.rejects(expoNpm.extractNpmTarballAsync(failing, { cwd: path.join(temp, 'expo-fail') }), /fixture input failure/)

  let fetchBody = () => Readable.from([bytes])
  const installer = loadPatched(path.join(pre, 'lib/install.js'), path.join(p, 'lib/install.js'), { 'node-fetch': async () => ({ ok: true, body: fetchBody() }) }, '\nexports.__compat = { place_binary, extract_from_local };\n').__compat
  const localOut = path.join(temp, 'local'); fs.mkdirSync(localOut)
  assert.equal((await onceCall(cb => installer.extract_from_local(archive, localOut, cb))).err, undefined)
  assert.equal(fs.readFileSync(path.join(localOut, 'android/HelloWorld/kept.txt'), 'utf8'), 'selected')
  const remoteOut = path.join(temp, 'remote'); fs.mkdirSync(remoteOut)
  fetchBody = () => Readable.from((async function* () { yield bytes.subarray(0, 30); await new Promise(r => setTimeout(r, 30)); yield bytes.subarray(30) })())
  assert.equal((await onceCall(cb => installer.place_binary('https://example.invalid/a', remoteOut, {}, cb))).err, undefined)
  assert.equal(fs.readFileSync(path.join(remoteOut, 'android/HelloWorld/kept.txt'), 'utf8'), 'selected')
  fetchBody = () => new Readable({ read() { this.destroy(new Error('download failed')) } })
  const failOut = path.join(temp, 'remote-fail'); fs.mkdirSync(failOut)
  assert.match((await onceCall(cb => installer.place_binary('https://example.invalid/a', failOut, {}, cb))).err.message, /download failed/)

  const moduleDir = path.join(temp, 'binary'); fs.mkdirSync(moduleDir); fs.writeFileSync(path.join(moduleDir, 'addon.node'), 'binary')
  const tarball = path.join(temp, 'staged', 'binary.tgz')
  const packager = loadPatched(path.join(pre, 'lib/package.js'), path.join(p, 'lib/package.js'), {
    './util/versioning.js': { evaluate: () => ({ module_path: moduleDir, module_name: 'addon', staged_tarball: tarball }) },
    './util/napi.js': { get_napi_build_version_from_command_args: () => null }
  })
  assert.equal((await onceCall(cb => packager({ package_json: { name: 'fixture' }, opts: {} }, [], cb))).err, undefined)
  assert.equal(fs.existsSync(tarball), true)

  const oldKey = process.env.AWS_ACCESS_KEY_ID, oldSecret = process.env.AWS_SECRET_ACCESS_KEY
  process.env.AWS_ACCESS_KEY_ID = 'fixture'; process.env.AWS_SECRET_ACCESS_KEY = 'fixture'
  try {
    const authenticated = loadPatched(path.join(pre, 'lib/install.js'), path.join(p, 'lib/install.js'), {
      'node-fetch': async () => ({ ok: false, status: 403 }),
      './util/s3_setup.js': { detect: () => ({ prefix: 'https://example.invalid/', bucket: 'fixture' }), get_s3: () => ({ getObject: (_opts, cb) => cb(null, { Body: bytes }) }) }
    }, '\nexports.__compat = { place_binary };\n').__compat
    const authOut = path.join(temp, 'auth'); fs.mkdirSync(authOut)
    assert.equal((await onceCall(cb => authenticated.place_binary('https://example.invalid/a', authOut, { package_name: 'archive' }, cb))).err, undefined)
    assert.equal(fs.readFileSync(path.join(authOut, 'android/HelloWorld/kept.txt'), 'utf8'), 'selected')
  } finally {
    if (oldKey === undefined) delete process.env.AWS_ACCESS_KEY_ID; else process.env.AWS_ACCESS_KEY_ID = oldKey
    if (oldSecret === undefined) delete process.env.AWS_SECRET_ACCESS_KEY; else process.env.AWS_SECRET_ACCESS_KEY = oldSecret
  }
  const badPackager = loadPatched(path.join(pre, 'lib/package.js'), path.join(p, 'lib/package.js'), {
    './util/versioning.js': { evaluate: () => ({ module_path: moduleDir, module_name: 'addon', staged_tarball: temp }) },
    './util/napi.js': { get_napi_build_version_from_command_args: () => null }
  })
  assert.ok((await onceCall(cb => badPackager({ package_json: { name: 'fixture' }, opts: {} }, [], cb))).err)

  const malicious = path.join(temp, 'malicious.tar')
  await tar.create({ file: malicious }, [new tar.WriteEntry({ path: 'package/../escaped.txt', size: 6 }, 'escape')])
  const secureOut = path.join(temp, 'secure'); fs.mkdirSync(secureOut)
  await onceCall(cb => installer.extract_from_local(malicious, secureOut, cb))
  assert.equal(fs.existsSync(path.join(temp, 'escaped.txt')), false)
})
