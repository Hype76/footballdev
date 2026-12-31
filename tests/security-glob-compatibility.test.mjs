import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { hash, inventory, evaluateAudit } from '../scripts/security-verify-reviewed-backports.mjs'
import { prepareWrites } from '../scripts/security-apply-reviewed-backports.mjs'

const record = JSON.parse(fs.readFileSync('security/reviewed-source-remediations.json'))
const payload = JSON.parse(fs.readFileSync('security/patches/reviewed-source-manifest.json'))
const targets = record.targets.filter(item => item.name === 'rimraf')

function removeFixture(directory) {
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()))
  assert.ok(path.basename(directory).startsWith('football-glob-'))
  fs.rmSync(directory, { recursive: true, force: true })
}

function treeHash(directory) {
  return hash(Buffer.from(JSON.stringify(inventory(directory))))
}

const fromScope = scope => createRequire(path.resolve(scope, 'package.json'))

for (const { scope } of targets) {
  test(scope + ' retains exact rimraf callback and sync behaviour with the official glob', async () => {
    const require = fromScope(scope)
    const rimraf = require('rimraf')
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-glob-consumer-'))
    try {
      for (const base of ['async', 'sync']) {
        const folder = path.join(directory, base)
        fs.mkdirSync(folder)
        for (const name of ['first.tmp', 'second.tmp', 'braces{literal}.tmp', 'keep.txt']) {
          fs.writeFileSync(path.join(folder, name), 'synthetic consumer fixture\n')
        }
      }
      const asyncFolder = path.join(directory, 'async')
      const asyncPattern = path.join(asyncFolder, '{first,second}.tmp')
      await new Promise((resolve, reject) => rimraf(asyncPattern, error => error ? reject(error) : resolve()))
      assert.deepEqual(fs.readdirSync(asyncFolder).sort(), ['braces{literal}.tmp', 'keep.txt'])
      await new Promise((resolve, reject) => rimraf(path.join(asyncFolder, 'braces{literal}.tmp'), error => error ? reject(error) : resolve()))
      assert.deepEqual(fs.readdirSync(asyncFolder), ['keep.txt'])
      const syncFolder = path.join(directory, 'sync')
      rimraf.sync(path.join(syncFolder, '*.tmp'), { glob: { ignore: ['**/second.tmp'] } })
      assert.deepEqual(fs.readdirSync(syncFolder).sort(), ['keep.txt', 'second.tmp'])
    } finally { removeFixture(directory) }
  })
}

test('Excel archive tools and mobile source discovery use the official sync API', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-glob-consumer-'))
  try {
    fs.writeFileSync(path.join(directory, 'included.js'), '')
    fs.writeFileSync(path.join(directory, 'ignored.js'), '')
    for (const location of ['node_modules/exceljs/node_modules/archiver-utils/file.js', 'node_modules/exceljs/node_modules/zip-stream/node_modules/archiver-utils/file.js']) {
      const require = createRequire(path.resolve(location))
      const file = require(path.resolve(location))
      assert.equal(require('glob/package.json').version, '15.0.20')
      assert.deepEqual(file.expand({ cwd: directory }, ['*.js', '!ignored.js']), ['included.js'])
    }
    for (const scope of ['apps/parent-mobile', 'apps/coach-mobile']) {
      const require = fromScope(scope)
      for (const location of ['@react-native/codegen/package.json', 'react-native/package.json']) {
        const consumer = createRequire(require.resolve(location))
        assert.equal(consumer('glob/package.json').version, '15.0.20')
        assert.deepEqual(consumer('glob').sync('*.js', { cwd: directory, ignore: 'ignored.js' }), ['included.js'])
      }
    }
  } finally { removeFixture(directory) }
})

test('rimraf compatibility updates are exact, complete and idempotent', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-glob-writes-'))
  try {
    const copies = targets.map((target, index) => {
      const installed = path.resolve(target.scope, target.packagePath)
      assert.equal(treeHash(installed), target.patchedTreeSha256)
      const dir = path.join(directory, String(index))
      fs.cpSync(installed, dir, { recursive: true })
      const relative = path.join(dir, 'rimraf.js')
      const original = fs.readFileSync(relative, 'utf8')
        .replaceAll('glob.hasMagic(p, { magicalBraces: true, windowsPathsNoEscape: isWindows })', 'glob.hasMagic(p)')
        .replace('    glob.glob(p, { ...options.glob, windowsPathsNoEscape: isWindows }).then(function (results) {\n      afterGlob(null, results)\n    }, afterGlob)', '    glob(p, options.glob, afterGlob)')
        .replace('glob.sync(p, { ...options.glob, windowsPathsNoEscape: isWindows })', 'glob.sync(p, options.glob)')
      fs.writeFileSync(relative, original)
      const treeSha256 = treeHash(dir)
      assert.equal(treeSha256, target.originalTreeSha256)
      return { target, dir, treeSha256 }
    })
    assert.deepEqual(targets.map(target => target.scope).sort(), ['apps/coach-mobile', 'apps/parent-mobile'])
    const writes = prepareWrites(record, payload, copies)
    assert.equal(writes.length, 2)
    for (const mutate of [
      library => library.files.pop(),
      library => { library.files[0].contentBase64 = Buffer.from('substituted').toString('base64') },
      library => { library.files[0].path = '../rimraf.js' },
    ]) {
      const altered = structuredClone(payload)
      mutate(altered.libraries.find(item => item.name === 'rimraf' && item.version === '3.0.2'))
      assert.throws(() => prepareWrites(record, altered, copies))
    }
    for (const copy of copies) assert.equal(treeHash(copy.dir), copy.target.originalTreeSha256)
    for (const item of writes) fs.writeFileSync(item.destination, item.content)
    for (const copy of copies) assert.equal(treeHash(copy.dir), copy.target.patchedTreeSha256)
    assert.deepEqual(prepareWrites(record, payload, copies.map(copy => ({ ...copy, treeSha256: copy.target.patchedTreeSha256 }))), [])
  } finally { removeFixture(directory) }
})

test('the dependency migration grants no new advisory acceptance', () => {
  for (const [name, version, advisory] of [
    ['glob', '7.2.3', 'GHSA-c6wh-w8c3-cv3g'],
    ['minimatch', '11.0.10', 'GHSA-g3hv-75wg-m249'],
    ['rimraf', '2.7.1', 'GHSA-unknown-scope-test'],
  ]) {
    const audit = { auditReportVersion: 2, vulnerabilities: { [name]: { name, severity: 'moderate', via: [{ name, severity: 'moderate', url: 'https://github.com/advisories/' + advisory }], nodes: ['node_modules/' + name] } }, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 1, high: 0, critical: 0, total: 1 } } }
    const result = evaluateAudit(audit, { packages: { ['node_modules/' + name]: { version } } }, '.', record)
    assert.ok(result.failures.some(value => value.includes('Unaccepted advisory')))
    assert.deepEqual(result.acceptedSourceRemediations, [])
  }
})
