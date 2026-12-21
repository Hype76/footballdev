import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const expectedCopies = [
  ['.', 'node_modules/@mapbox/node-pre-gyp', 'preGyp'], ['.', 'node_modules/tar', 'tar'],
  ['apps/parent-mobile', 'node_modules/expo/node_modules/@expo/cli', 'expoCli'], ['apps/parent-mobile', 'node_modules/tar', 'tar'],
  ['apps/coach-mobile', 'node_modules/expo/node_modules/@expo/cli', 'expoCli'], ['apps/coach-mobile', 'node_modules/tar', 'tar'],
]

export function tar8PackageInventory(directory) {
  return fs.readdirSync(directory).sort().flatMap(name => {
    // Nested dependencies have their own lock and audit identities, not package tarball identities.
    if (name === 'node_modules') return []
    const file = path.join(directory, name)
    const stat = fs.lstatSync(file)
    assert.ok(!stat.isSymbolicLink() && (stat.isFile() || stat.isDirectory()), 'Linked or unexpected compatibility package content')
    if (stat.isDirectory()) return tar8PackageInventory(file).map(entry => ({ ...entry, path: name + '/' + entry.path }))
    return [{ path: name, bytes: stat.size, sha256: hash(fs.readFileSync(file)) }]
  })
}

export function loadTar8Compatibility(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'security/tar8-consumer-compatibility.json')))
  assert.equal(manifest.schemaVersion, 1)
  assert.deepEqual(manifest.copies.map(copy => [copy.scope, copy.packagePath, copy.library]), expectedCopies)
  assert.deepEqual(Object.keys(manifest.libraries).sort(), ['expoCli', 'preGyp', 'tar'])
  assert.equal(manifest.libraries.preGyp.name, '@mapbox/node-pre-gyp')
  assert.equal(manifest.libraries.preGyp.version, '2.0.3')
  assert.equal(manifest.libraries.expoCli.name, '@expo/cli')
  assert.equal(manifest.libraries.expoCli.version, '54.0.27')
  assert.equal(manifest.libraries.tar.name, 'tar')
  assert.equal(manifest.libraries.tar.version, '8.1.12')
  assert.deepEqual(manifest.libraries.preGyp.files.map(file => file.path), ['lib/install.js', 'lib/package.js'])
  assert.deepEqual(manifest.libraries.expoCli.files.map(file => file.path), ['build/src/utils/npm.js'])
  assert.deepEqual(manifest.libraries.tar.files, [])
  assert.equal(manifest.libraries.tar.originalTreeSha256, manifest.libraries.tar.patchedTreeSha256, 'Official tar must remain byte-identical')
  return manifest
}

function inspect(root, rootOnly, allowOriginal) {
  assert.ok(Number(process.versions.node.split('.')[0]) >= 22, 'tar 8 requires Node 22 or newer')
  const manifest = loadTar8Compatibility(root)
  return manifest.copies.filter(copy => !rootOnly || copy.scope === '.').map(copy => {
    const library = manifest.libraries[copy.library]
    const directory = path.resolve(root, copy.scope, copy.packagePath)
    assert.ok(directory.startsWith(path.resolve(root) + path.sep))
    assert.equal(fs.realpathSync(directory).toLowerCase(), directory.toLowerCase(), 'Linked compatibility package forbidden')
    const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json')))
    assert.equal(pkg.name, library.name)
    assert.equal(pkg.version, library.version)
    const lock = JSON.parse(fs.readFileSync(path.join(root, copy.scope, 'package-lock.json')))
    assert.equal(lock.packages[copy.packagePath]?.version, library.version)
    assert.equal(lock.packages[copy.packagePath]?.integrity, library.registryIntegrity, 'Compatibility registry lock drift')
    const inventory = tar8PackageInventory(directory)
    const treeSha256 = hash(JSON.stringify(inventory))
    assert.ok(treeSha256 === library.patchedTreeSha256 || (allowOriginal && treeSha256 === library.originalTreeSha256), 'Compatibility package tree drift: ' + directory)
    return { directory, library, inventory, treeSha256 }
  })
}

export function verifyTar8ConsumerCompatibility(root, rootOnly = false) {
  return inspect(root, rootOnly, false).map(copy => ({ name: copy.library.name, version: copy.library.version, treeSha256: copy.treeSha256 }))
}

export function applyTar8ConsumerCompatibility(root, rootOnly = false) {
  const copies = inspect(root, rootOnly, true)
  const writes = []
  for (const copy of copies) {
    const alreadyPatched = copy.treeSha256 === copy.library.patchedTreeSha256
    const prospective = copy.inventory.map(file => ({ ...file }))
    for (const file of copy.library.files) {
      const destination = path.join(copy.directory, file.path)
      const content = Buffer.from(file.patchedBase64, 'base64')
      const original = Buffer.from(file.originalBase64, 'base64')
      assert.equal(hash(content), file.patchedSha256)
      assert.equal(hash(original), file.originalSha256)
      assert.equal(content.length, file.patchedBytes)
      assert.equal(original.length, file.originalBytes)
      const actual = fs.readFileSync(destination)
      assert.equal(hash(actual), alreadyPatched ? file.patchedSha256 : file.originalSha256)
      const entry = prospective.find(entry => entry.path === file.path)
      assert.ok(entry)
      entry.bytes = content.length
      entry.sha256 = hash(content)
      if (!alreadyPatched) writes.push({ destination, original: actual, content })
    }
    assert.equal(hash(JSON.stringify(prospective)), copy.library.patchedTreeSha256, 'Compatibility postimage must be verified before writes')
  }
  try {
    for (const write of writes) fs.writeFileSync(write.destination, write.content)
    verifyTar8ConsumerCompatibility(root, rootOnly)
  } catch (error) {
    for (const write of writes) fs.writeFileSync(write.destination, write.original)
    throw error
  }
  return writes.length
}

export async function verifyTar8CompatibilityUpstream(root, get) {
  const manifest = loadTar8Compatibility(root)
  const receipts = []
  for (const library of Object.values(manifest.libraries)) {
    const current = await get(`https://registry.npmjs.org/${encodeURIComponent(library.name)}/${library.version}`)
    assert.equal(current.version, library.version)
    assert.equal(current.dist.integrity, library.registryIntegrity, 'Compatibility upstream artifact drift')
    receipts.push({ type: 'compatibility-package', name: library.name, version: library.version, integrity: library.registryIntegrity })
  }
  const latestTar = await get('https://registry.npmjs.org/tar/latest')
  // Review the latest publication independently of the exact installed archive engine.
  assert.equal(latestTar.name, 'tar')
  assert.equal(latestTar.version, '8.1.12', 'New official tar release requires fresh compatibility review')
  assert.equal(latestTar.dist.integrity, 'sha512-4XjYPYgLAbjmPxcXv/3CNUO3aNJ17yVhYGbGLlI7ZUnT9BU8Jy24Vs1+6IhLzx3DGPdTom1SNkuvvXblX4CH2w==', 'Official tar latest artifact drift')
  assert.equal(latestTar.gitHead, '9d7afe75f5962021d5518ca0072502d8991d766e', 'Official tar latest revision drift')
  receipts.push({ type: 'compatibility-latest', name: 'tar', version: latestTar.version, integrity: latestTar.dist.integrity })
  return receipts
}
