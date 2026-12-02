import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import test from 'node:test'
import { applyTar8ConsumerCompatibility, tar8PackageInventory, verifyTar8ConsumerCompatibility } from '../scripts/tar8-consumer-compatibility.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-tar8-integrity-'))
  t.after(() => {
    const resolved = fs.realpathSync(root)
    assert.equal(path.dirname(resolved).toLowerCase(), fs.realpathSync(os.tmpdir()).toLowerCase())
    assert.ok(path.basename(resolved).startsWith('fp-tar8-integrity-'))
    fs.rmSync(resolved, { recursive: true, force: true })
  })
  const manifest = JSON.parse(fs.readFileSync('security/tar8-consumer-compatibility.json'))
  fs.mkdirSync(path.join(root, 'security'))
  fs.writeFileSync(path.join(root, 'security/tar8-consumer-compatibility.json'), JSON.stringify(manifest))
  fs.copyFileSync('package-lock.json', path.join(root, 'package-lock.json'))
  for (const copy of manifest.copies.filter(copy => copy.scope === '.')) {
    const original = path.resolve(copy.packagePath)
    const destination = path.join(root, copy.packagePath)
    for (const file of tar8PackageInventory(original)) {
      const target = path.join(destination, file.path)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.copyFileSync(path.join(original, file.path), target)
    }
    for (const file of manifest.libraries[copy.library].files) fs.writeFileSync(path.join(destination, file.path), Buffer.from(file.originalBase64, 'base64'))
  }
  return root
}

test('exact registry consumer preimages migrate once, while tar remains unchanged and drift is rejected', t => {
  const root = fixture(t)
  assert.equal(applyTar8ConsumerCompatibility(root, true), 2)
  assert.equal(applyTar8ConsumerCompatibility(root, true), 0)
  assert.equal(verifyTar8ConsumerCompatibility(root, true).length, 2)
  fs.appendFileSync(path.join(root, 'node_modules/@mapbox/node-pre-gyp/lib/install.js'), '\n// unexpected drift\n')
  assert.throws(() => verifyTar8ConsumerCompatibility(root, true), /package tree drift/)
})

test('engine drift or a forged payload prevents every compatibility write', t => {
  const root = fixture(t)
  const consumer = path.join(root, 'node_modules/@mapbox/node-pre-gyp/lib/install.js')
  const before = fs.readFileSync(consumer)
  const engine = path.join(root, 'node_modules/tar/package.json')
  fs.appendFileSync(engine, '\n')
  assert.throws(() => applyTar8ConsumerCompatibility(root, true), /package tree drift/)
  assert.deepEqual(fs.readFileSync(consumer), before)
  fs.copyFileSync('node_modules/tar/package.json', engine)
  const file = path.join(root, 'security/tar8-consumer-compatibility.json')
  const manifest = JSON.parse(fs.readFileSync(file))
  manifest.libraries.preGyp.files[0].patchedBase64 = Buffer.from('unreviewed payload').toString('base64')
  fs.writeFileSync(file, JSON.stringify(manifest))
  assert.throws(() => applyTar8ConsumerCompatibility(root, true))
  assert.deepEqual(fs.readFileSync(consumer), before)
})
