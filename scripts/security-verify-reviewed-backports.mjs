import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { verifyTar8ConsumerCompatibility, verifyTar8CompatibilityUpstream } from './tar8-consumer-compatibility.mjs'

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const textHash = (bytes) => hash(Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n')))
const implementationFiles = [
  'scripts/tar8-consumer-compatibility.mjs', 'security/tar8-consumer-compatibility.json',
  'security/patches/tar8-node-pre-gyp-2.0.3.patch', 'security/patches/tar8-expo-cli-54.0.27.patch',
  'tests/tar8-consumer-compatibility.test.mjs',
  'tests/release-dependency-compatibility.test.mjs',
  'tests/tar8-integrity.test.mjs',
  'tests/security-picomatch-source.test.mjs',
  'scripts/security-supply-chain-gate.mjs', 'scripts/security-apply-reviewed-backports.mjs',
  'scripts/security-verify-reviewed-backports.mjs', 'security/patches/braces-3.0.3.patch',
  'security/patches/node-forge-1.4.0.patch', 'security/patches/deepmerge-4.3.1.patch', 'security/patches/reviewed-source-manifest.json',
  'tests/security-reviewed-backports.test.mjs',
  'scripts/security-provision-reviewed-backports.mjs', 'tests/security-reviewed-provisioning.test.mjs',
  '.github/workflows/security-gate.yml', 'apps/scripts/mobile-release-check.mjs', 'package.json',
  'scripts/security-provision-root-backport.mjs', 'security/root-backport-proposal.json', 'security/supply-chain-policy.json',
  'tests/security-backport-runtime.test.mjs', 'security/backport-requalification.json',
  'security/maintained-source-policy.json', 'scripts/security-maintained-release-gate.mjs',
  'scripts/security-netlify-build.mjs', 'tests/security-maintained-source.test.mjs', 'tests/security-toml-upstream.test.mjs', 'netlify.toml',
  'tests/security-m3-governance.test.mjs',
  'security/patches/glob-7.2.3-minimatch11.patch', 'tests/security-glob-compatibility.test.mjs',
]
const safe = (root, relative) => {
  assert.ok(relative && !relative.includes('\\') && !relative.split('/').includes('..') && !path.isAbsolute(relative), 'Unsafe relative path')
  const file = path.join(root, relative)
  const resolved = fs.realpathSync(file)
  assert.equal(resolved.toLowerCase(), path.resolve(file).toLowerCase(), `Linked path forbidden: ${relative}`)
  assert.ok(!fs.lstatSync(file).isSymbolicLink(), `Linked path forbidden: ${relative}`)
  return file
}
export function artifactPath(root, name) {
  assert.match(name, /^[a-z][a-z0-9-]*\.json$/, 'Unsafe artifact filename')
  const directory = path.join(root, '.security-artifacts')
  if (!fs.existsSync(directory)) fs.mkdirSync(directory)
  safe(root, '.security-artifacts')
  const file = path.join(directory, name)
  let entry
  try { entry = fs.lstatSync(file) } catch (error) { if (error.code !== 'ENOENT') throw error }
  if (entry) safe(root, '.security-artifacts/' + name)
  return file
}
export function inventory(directory) {
  return fs.readdirSync(directory).sort().flatMap(name => {
    const file = path.join(directory, name), stat = fs.lstatSync(file)
    assert.ok(!stat.isSymbolicLink(), 'Package links forbidden')
    assert.ok(stat.isDirectory() || stat.isFile(), 'Unexpected package file type')
    return stat.isDirectory() ? inventory(file).map(x => ({ ...x, path: name + '/' + x.path }))
      : [{ path: name, bytes: stat.size, sha256: hash(fs.readFileSync(file)) }]
  })
}
export function verifyReleasePreparation(root, preparation) {
  const text = preparation.changedSourceHashes, binary = preparation.binarySourceHashes
  assert.ok(text && binary && typeof text === 'object' && typeof binary === 'object' && !Array.isArray(text) && !Array.isArray(binary), 'Invalid release source inventories')
  for (const [file, expected] of Object.entries(text)) { assert.ok(!Object.hasOwn(binary, file), 'Ambiguous source hash mode'); assert.match(expected, /^[a-f0-9]{64}$/); assert.equal(textHash(fs.readFileSync(safe(root, file))), expected, 'Approved source drift: ' + file) }
  const permittedMobileAssets = new Set([
    'apps/coach-mobile/widgets/Assets.xcassets/FootballPlayerFallback.imageset/football-player-logo.png',
    'apps/parent-mobile/widgets/Assets.xcassets/FootballPlayerFallback.imageset/football-player-logo.png',
    'apps/mobile-core/modules/live-match/android/src/main/res/drawable-nodpi/football_player_fallback.png',
    'apps/mobile-core/assets/football-player-logo-grey.png',
    'apps/mobile-core/assets/matchday-stadium.png',
    'apps/mobile-core/assets/club-feature-wave.png',
  ])
  for (const [file, expected] of Object.entries(binary)) { assert.ok(file.startsWith('public/marketing-v70/') || file === 'public/club-tv-goal-alerts.webp' || permittedMobileAssets.has(file), 'Binary asset scope changed'); assert.match(expected, /^[a-f0-9]{64}$/); assert.equal(hash(fs.readFileSync(safe(root, file))), expected, 'Approved binary asset drift: ' + file) }
}
export function verifyMaintainedAuthority(record) {
  assert.equal(record.schemaVersion, 2, 'Maintained source schema is required')
  assert.equal(record.remediationMode, 'maintained-source-fixes', 'Maintained source authority changed')
  assert.ok(!Object.hasOwn(record, 'expiresAt'), 'Temporary expiry cannot substitute for maintained source authority')
  assert.equal(record.maintenance.owner, 'Steve', 'Maintained source owner changed')
}
export function loadRecord(root) {
  const record = JSON.parse(fs.readFileSync(safe(root, 'security/reviewed-source-remediations.json')))
  verifyMaintainedAuthority(record)
  assert.equal(record.baseline, '864a6ad3856a02b65ec33bfe8e952e6f98d13dbd')
  assert.equal(record.adoptionProposalSha256, '2fc949ac983dec2fc4104ea0aed4b15d97ae4775a65938e1536bce60fdc44a44', 'Maintained source policy identity changed')
  assert.equal(hash(fs.readFileSync(safe(root, 'security/maintained-source-policy.json'))), record.adoptionProposalSha256, 'Maintained source policy evidence drift')
  assert.equal(record.releasePreparationSha256, "bd22e9bbde1347fde1f0be749b04d94e27594454429b131ce01fbfd539530559", 'Release preparation scope drift')
  assert.equal(hash(Buffer.from(JSON.stringify(record.releasePreparation, null, 2) + '\n')), record.releasePreparationSha256, 'Release preparation pins drift')
  assert.equal(record.releasePreparation.baseline, record.baseline, 'Release preparation baseline mismatch')
  verifyReleasePreparation(root, record.releasePreparation)
  assert.match(record.adoptionProposalSha256 || '', /^[a-f0-9]{64}$/)
  assert.equal(hash(fs.readFileSync(safe(root, 'security/root-backport-proposal.json'))), record.rootOnlyProposalSha256, 'Retained root proposal drift')
  assert.equal(hash(Buffer.from(JSON.stringify(record.dependencyRemediation, null, 2) + '\n')), record.dependencyRemediationSha256, 'Dependency remediation pins drift')
  for (const [file, expected] of Object.entries(record.dependencyRemediation.changedSourceHashes)) assert.equal(textHash(fs.readFileSync(safe(root, file))), expected, 'Approved dependency/test source drift: ' + file)
  assert.equal(record.targets.length, 27)
  assert.deepEqual(Object.keys(record.implementationHashes).sort(), [...implementationFiles].sort(), 'Implementation allowlist changed')
  assert.deepEqual(record.targets.map(t => [t.scope, t.packagePath, t.name, t.version]), [
    ['.', 'node_modules/braces', 'braces', '3.0.3'],
    ['apps/parent-mobile', 'node_modules/braces', 'braces', '3.0.3'],
    ['apps/parent-mobile', 'node_modules/node-forge', 'node-forge', '1.4.4'],
    ['apps/coach-mobile', 'node_modules/braces', 'braces', '3.0.3'],
    ['apps/coach-mobile', 'node_modules/node-forge', 'node-forge', '1.4.4'],
    ['.', 'node_modules/deepmerge', 'deepmerge', '4.3.1'],
    ['apps/parent-mobile', 'node_modules/deepmerge', 'deepmerge', '4.3.1'],
    ['apps/coach-mobile', 'node_modules/deepmerge', 'deepmerge', '4.3.1'],
    ['.', 'node_modules/exceljs/node_modules/glob', 'glob', '7.2.3'],
    ['.', 'node_modules/rimraf/node_modules/glob', 'glob', '7.2.3'],
    ['apps/parent-mobile', 'node_modules/@react-native/codegen/node_modules/glob', 'glob', '7.2.3'],
    ['apps/parent-mobile', 'node_modules/react-native/node_modules/glob', 'glob', '7.2.3'],
    ['apps/parent-mobile', 'node_modules/rimraf/node_modules/glob', 'glob', '7.2.3'],
    ['apps/coach-mobile', 'node_modules/@react-native/codegen/node_modules/glob', 'glob', '7.2.3'],
    ['apps/coach-mobile', 'node_modules/react-native/node_modules/glob', 'glob', '7.2.3'],
    ['apps/coach-mobile', 'node_modules/rimraf/node_modules/glob', 'glob', '7.2.3'],
    ['.','node_modules/@rollup/pluginutils/node_modules/picomatch','picomatch','2.3.2'],
    ['.','node_modules/micromatch/node_modules/picomatch','picomatch','2.3.2'],
    ['.','node_modules/picomatch','picomatch','4.0.4'],
    ['apps/parent-mobile','node_modules/anymatch/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/parent-mobile','node_modules/jest-util/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/parent-mobile','node_modules/micromatch/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/parent-mobile','node_modules/picomatch','picomatch','4.0.4'],
    ['apps/coach-mobile','node_modules/anymatch/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/coach-mobile','node_modules/jest-util/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/coach-mobile','node_modules/micromatch/node_modules/picomatch','picomatch','2.3.2'],
    ['apps/coach-mobile','node_modules/picomatch','picomatch','4.0.4'],
  ], 'Exact reviewed copy/version scope changed')
  assert.deepEqual(record.eligibleAdvisories, { braces: ['GHSA-vfj7-8cjw-p6xm'], 'node-forge': [], deepmerge: ['GHSA-gcqx-w48m-w2h4'], picomatch: ['GHSA-fc5q-39xc-vjpf'] })
  for (const t of record.targets) {
    const trees = t.name === 'picomatch'
      ? t.version === '2.3.2'
        ? ['a6dbe19a0f88505d86e7d142b0d55030ffdf9556a8b1cb7af6bfd6d424dcc55d', '1109dfe474c488ddcf1814da07bb0f16cd6c6ca825f1434069fa9ce00393a006']
        : ['a18d8dfe5f0fad86e51467433dd48c357af1504aa417cd37b64a95e1fde82e13', '46546600ee0e23dabc97afc1df3042ddf8af6371a4647297da95ba76de329281']
      : t.name === 'braces'
      ? ['ac0f50ef3e9a557dccb4805fc6bb0c8bf9b9502783b7d5baed4c9c8c55cd91a4', 'b024f34af0a56743116dec3c1da981519a0744e9dffe0dd1d31fecc1c0a50c77']
      : t.name === 'deepmerge'
        ? ['7ebc2bd97fe2ba61dbece477cdffea35fe840069176cd501ef26f95104d0b8a7', '286d2a30d121c50de539f45ff69196a5c0aa949f262302c3cb511c370376a432']
        : t.name === 'glob'
          ? ['e5934ac4474d9971f8e2ebe25e8073122e5fa05a037ffe4ebbe8d6027a02976b', 'c88ad563cec6a84b835eda010386afcd6794ee6660db63b389150462cc218d5f']
          : ['b92ebc38411ecbd2b62ef78814ca280b095e17bd0496547cf8b532321420d001', 'b92ebc38411ecbd2b62ef78814ca280b095e17bd0496547cf8b532321420d001']
    assert.deepEqual([t.originalTreeSha256, t.patchedTreeSha256], trees, 'Reviewed package-tree identities changed')
    assert.equal(t.mode, t.name === 'node-forge' ? 'official-maintained' : t.name === 'glob' ? 'reviewed-compatibility' : 'reviewed-source', 'Package verification mode changed')
    if (t.name === 'glob') {
      assert.equal(t.registryIntegrity, 'sha512-nFR0zLpU2YCaRxwoCJvL6UvCH2JFyFVIvwTLsIf21AuHlMskA1hhTdk+LlYJtOlYt9v6dvszD2BGRqBL+iQK9Q==', 'Reviewed glob integrity changed')
      assert.deepEqual(t.files.map(file => [file.path, file.originalBytes, file.patchedBytes]), [['glob.js', 19445, 19445], ['sync.js', 12020, 12020]], 'Both exact glob7 entrypoints must be corrected')
    }
    if (t.name === 'deepmerge') {
      assert.equal(t.registryIntegrity, 'sha512-3sUqbMEc77XqpdNO7FRyRog+eW3ph+GYCbj+rK+uYyRMuwsVy0rMiVtPn+QJlKFvWP/1PYpapqYn0Me2knFn+A==', 'Reviewed deepmerge integrity changed')
      assert.deepEqual(t.files.map(file => [file.path, file.originalBytes, file.patchedBytes]), [['dist/cjs.js', 4048, 4194], ['dist/umd.js', 4420, 4572], ['index.js', 3293, 3439]], 'All shipped deepmerge entrypoints and exact byte lengths must be corrected')
    }
    if (t.mode === 'official-maintained') {
      assert.equal(t.registryIntegrity, 'sha512-T6VRRpF3+czIGcXW/LOeoD7Ej28d8CF1UMEAbJyJRUtYMvyXAgxUPW2kbUibumvV9LiUQAznJOFyeYclzSJMMg==', 'Official node-forge integrity changed')
      assert.deepEqual(t.files, [], 'Official node-forge cannot accept local source patches')
    }
  }
  const expectedPatches = {
    'patches/braces-3.0.3.patch': 'e07abe26dbd330daea0e448ca1382327322dd5eccc08c5dd1a9b9f7bf5a6d699',
    'patches/node-forge-1.4.0.patch': '2de065ac998bf58917a14d0935112d97ec2957ac41b5f06958d500934f188ed4',
    'patches/deepmerge-4.3.1.patch': '6241e75cd0ebdeefbe93564d0f9a0da153bc6608add12970bd3c390910e7e4f4',
    'patches/glob-7.2.3-minimatch11.patch': '0521132b1174bc849cb0c95ef463c84eead81a5b3ecd54369aba7eb1a86a7273',
  }
  assert.deepEqual(Object.fromEntries(record.patches.map(p => [p.file, p.sha256])), expectedPatches)
  for (const p of record.patches) assert.equal(hash(fs.readFileSync(safe(root, 'security/' + p.file))), p.sha256, 'Patch bytes changed')
  const payloadFile = safe(root, 'security/patches/reviewed-source-manifest.json')
  assert.equal(hash(fs.readFileSync(payloadFile)), record.payloadSha256, 'Reviewed payload drift')
  const payload = JSON.parse(fs.readFileSync(payloadFile))
  assert.deepEqual(Object.keys(record.compatibilityUpstream).sort(), ['glob', 'minimatch'], 'Compatibility upstream scope changed')
  assert.deepEqual(record.compatibilityUpstream, JSON.parse(fs.readFileSync(safe(root, 'security/maintained-source-policy.json'))).glob7Compatibility.upstreamLatest, 'Compatibility upstream differs from the pinned maintenance policy')
  assert.deepEqual(record.glob7CompatibilityPublishedVersions, JSON.parse(fs.readFileSync(safe(root, 'security/maintained-source-policy.json'))).glob7Compatibility.publishedCompatibilityVersions, 'Compatibility publication inventory differs from the pinned maintenance policy')
  assert.deepEqual(record.officialCompatibilityDependencies.map(t => [t.scope, t.packagePath, t.name, t.version]), ['.', 'apps/parent-mobile', 'apps/coach-mobile'].flatMap(scope => [
    [scope, 'node_modules/minimatch', 'minimatch', '11.0.10'], [scope, 'node_modules/glob', 'glob', '15.0.0'],
  ]), 'Fixed official compatibility dependency scope changed')
  for (const t of record.officialCompatibilityDependencies) {
    assert.equal(t.mode, 'official-tooling')
    assert.deepEqual(t.files, [], 'Fixed official tooling must not receive source patches')
    assert.equal(t.originalTreeSha256, t.patchedTreeSha256, 'Fixed official tooling must remain unchanged')
    assert.equal(t.registryIntegrity, record.compatibilityUpstream[t.name].registryIntegrity, 'Fixed official tooling registry identity differs')
    assert.equal(t.originalTreeSha256, t.name === 'minimatch' ? 'ec1196f9267a5e046135ae10b11c47922cbd00ccd65461d48897491532213a49' : '8d22198e6679c03101c0602bfcb9d36424c00d654d998baf6568d5c654349bed', 'Fixed official tooling tree identity changed')
  }
  assert.equal(payload.qualificationManifestSha256, 'c6b590786dac4bf3ffeeec900f9d3e47e9550f649aa6c5820da83b3a64afc47d')
  for (const [file, expected] of Object.entries(record.implementationHashes)) assert.equal(textHash(fs.readFileSync(safe(root, file))), expected, `Implementation drift: ${file}`)
  for (const item of record.nativeInputs) assert.equal(textHash(fs.readFileSync(safe(root, item.path))), item.normalisedUtf8Sha256, `Native/dependency input drift: ${item.path}`)
  return { record, payload }
}
export function verifySource(root, record) {
  const git = (...args) => execFileSync('git', ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, '-C', root, ...args], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }).trim()
  const allowed = new Set([...Object.keys(record.implementationHashes), ...Object.keys(record.releasePreparation.changedSourceHashes), ...Object.keys(record.releasePreparation.binarySourceHashes), 'security/reviewed-source-remediations.json'])
  const changed = git('diff', '--name-only', record.baseline).split('\n').filter(Boolean)
  const untracked = git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)
  for (const file of [...changed, ...untracked]) {
    if (untracked.includes(file) && /^(?:output|\.security-artifacts|\.netlify)\//.test(file)) continue
    assert.ok(allowed.has(file), `Unapproved source change: ${file}`)
  }
  return { head: git('rev-parse', 'HEAD'), changed }
}
function discover(root, scope) {
  const copies = []
  const walk = (relative) => {
    const dir = safe(root, relative)
    for (const name of fs.readdirSync(dir).sort()) {
      if (name.startsWith('.')) continue
      if (name.startsWith('@')) {
        const namespace = safe(root, relative + '/' + name)
        for (const child of fs.readdirSync(namespace).sort()) visit(relative + '/' + name + '/' + child)
      } else visit(relative + '/' + name)
    }
  }
  const visit = relative => {
    if (['apps/parent-mobile/node_modules/football-player-live-match', 'apps/coach-mobile/node_modules/football-player-live-match'].includes(relative)) {
      const linked = path.join(root, relative)
      const expected = path.join(root, 'apps/mobile-core/modules/live-match')
      assert.ok(fs.lstatSync(linked).isSymbolicLink(), 'Local live match module must be a package link')
      assert.equal(fs.realpathSync(linked).toLowerCase(), fs.realpathSync(expected).toLowerCase(), 'Unexpected local live match module target')
      assert.ok(!fs.existsSync(path.join(expected, 'node_modules')), 'Local live match module must not hide installed dependencies')
      return
    }
    const dir = safe(root, relative)
    assert.ok(fs.statSync(dir).isDirectory(), 'Unexpected dependency entry')
    const metadata = path.join(dir, 'package.json')
    if (fs.existsSync(metadata)) {
      const pkg = JSON.parse(fs.readFileSync(metadata))
      if (['braces', 'node-forge', 'deepmerge', 'glob', 'minimatch', 'picomatch'].includes(pkg.name)) copies.push({ scope, packagePath: path.relative(path.resolve(root, scope), dir).replaceAll('\\', '/'), name: pkg.name, version: pkg.version })
    }
    if (fs.existsSync(path.join(dir, 'node_modules'))) walk(relative + '/node_modules')
  }
  walk((scope === '.' ? '' : scope + '/') + 'node_modules')
  return copies
}
export function verifyCopies(root, record, mode = 'patched') {
  const scopes = ['.', 'apps/parent-mobile', 'apps/coach-mobile']
  const targets = [...record.targets, ...record.officialCompatibilityDependencies]
  const expected = targets.map(({ scope, packagePath, name, version }) => ({ scope, packagePath, name, version }))
  const actual = scopes.flatMap(scope => discover(root, scope))
  const sort = items => items.map(x => JSON.stringify(x)).sort()
  assert.deepEqual(sort(actual), sort(expected), 'Physical affected-copy set differs from reviewed source and fixed official copies')
  const locks = new Map()
  for (const item of record.scopeLocks) {
    const scope = item.scope === 'root' ? '.' : item.scope
    const file = safe(root, (scope === '.' ? '' : scope + '/') + 'package-lock.json')
    const bytes = fs.readFileSync(file)
    assert.equal(textHash(bytes), item.normalisedUtf8Sha256, `Lock drift: ${scope}`)
    locks.set(scope, JSON.parse(bytes))
  }
  return targets.map(target => {
    const relative = (target.scope === '.' ? '' : target.scope + '/') + target.packagePath
    const dir = safe(root, relative)
    const entry = locks.get(target.scope).packages[target.packagePath]
    assert.equal(entry.version, target.version, 'Locked version drift')
    assert.equal(entry.integrity, target.registryIntegrity, 'Registry integrity drift')
    assert.ok(entry.resolved.startsWith('https://registry.npmjs.org/'), 'Unapproved registry source')
    const treeSha256 = hash(Buffer.from(JSON.stringify(inventory(dir))))
    assert.ok(treeSha256 === target.patchedTreeSha256 || (mode === 'install' && treeSha256 === target.originalTreeSha256), `Package tree drift: ${relative}`)
    return { target, relative, dir, treeSha256 }
  }).filter(copy => copy.target.mode !== 'official-tooling')
}
export function verifyReview(root, record, source, trustedReceiptSha256 = process.env.FOOTBALL_REVIEW_RECEIPT_SHA256) {
  const file = artifactPath(root, 'implementation-review.json')
  return verifyReviewBytes(root, record, source, fs.readFileSync(file), trustedReceiptSha256)
}
export function verifyReviewBytes(root, record, source, bytes, trustedReceiptSha256 = process.env.FOOTBALL_REVIEW_RECEIPT_SHA256) {
  // This pin is supplied by the trusted caller from the independent review result.
  // A self-authored local receipt, by itself, never authorises acceptance.
  assert.match(trustedReceiptSha256 || '', /^[a-f0-9]{64}$/, 'Trusted independent-review receipt SHA256 is required')
  assert.equal(hash(bytes), trustedReceiptSha256, 'Independent-review receipt is not the externally approved identity')
  const review = JSON.parse(bytes)
  assert.equal(review.status, 'ACCEPTED_LOCAL_IMPLEMENTATION')
  assert.ok(review.reviewer && review.reviewedAt)
  assert.equal(review.head, source.head, 'Independent review is not for this exact HEAD')
  assert.equal(review.recordSha256, hash(fs.readFileSync(path.join(root, 'security/reviewed-source-remediations.json'))), 'Review record drift')
  assert.equal(review.proposalSha256, record.adoptionProposalSha256, 'Review proposal identity mismatch')
  assert.equal(review.dependencyRemediationSha256, record.dependencyRemediationSha256, 'Review dependency-remediation identity mismatch')
  assert.equal(review.releasePreparationSha256, record.releasePreparationSha256, 'Review release-preparation identity mismatch')
  assert.equal(review.payloadSha256, record.payloadSha256, 'Review payload identity mismatch')
  assert.deepEqual(review.implementationHashes, record.implementationHashes, 'Review implementation identity mismatch')
  assert.deepEqual(review.nativeInputs, record.nativeInputs, 'Review native input identity mismatch')
  assert.equal(review.remediationMode, record.remediationMode, 'Independent review does not approve maintained source fixes')
  assert.equal(review.maintenancePolicySha256, record.adoptionProposalSha256, 'Independent maintenance authority mismatch')
  assert.ok(!Object.hasOwn(review, 'expiresAt'), 'Temporary review cannot authorise maintained source fixes')
  assert.ok(Date.parse(review.reviewedAt) <= Date.now(), 'Invalid review date')
  const dirty = execFileSync('git', ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, '-C', root, 'diff', 'HEAD', '--name-only'], { encoding: 'utf8' }).trim()
  assert.equal(dirty, '', 'Reviewed HEAD has tracked working changes')
  return review
}
export function verifyInstallation(root, record, source, copies, review) {
  verifyTar8ConsumerCompatibility(root)
  const receipt = JSON.parse(fs.readFileSync(artifactPath(root, 'backport-installation.json')))
  assert.equal(receipt.head, source.head, 'Installation HEAD differs from reviewed HEAD')
  assert.equal(receipt.recordSha256, hash(fs.readFileSync(path.join(root, 'security/reviewed-source-remediations.json'))), 'Installation record drift')
  assert.equal(receipt.installerSha256, record.implementationHashes['scripts/security-apply-reviewed-backports.mjs'], 'Installation used a different installer')
  assert.deepEqual(receipt.patches, record.patches, 'Installation patch identity drift')
  assert.deepEqual(receipt.copies, copies.map(({ relative, treeSha256 }) => ({ relative, treeSha256 })), 'Installation copy identity drift')
  assert.ok(Date.parse(receipt.installedAt) >= Date.parse(review.reviewedAt) && Date.parse(receipt.installedAt) <= Date.now(), 'Installation receipt is stale or invalid')
  assert.equal(receipt.publicationApproved, false)
  return receipt
}
export async function verifyUpstream(record, payload, request = fetch, root = process.cwd()) {
  let githubToken = ''
  if (request === fetch) {
    try {
      githubToken = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      // The official public API remains available when GitHub CLI is not signed in.
    }
  }
  const get = async url => {
    const github = url.startsWith('https://api.github.com/')
    const headers = { 'User-Agent': 'Football-local-security-verification', Accept: github ? 'application/vnd.github+json' : 'application/json' }
    if (github && githubToken) headers.Authorization = `Bearer ${githubToken}`
    const response = await request(url, { headers, signal: AbortSignal.timeout(20000) })
    assert.ok(response.ok, `Official upstream lookup failed: ${response.status}`)
    return response.json()
  }
  const receipts = []
  receipts.push(...await verifyTar8CompatibilityUpstream(root, get))
  for (const snapshot of payload.advisories) {
    const current = await get('https://api.github.com/advisories/' + snapshot.ghsaId)
    const semantic = { ghsaId: current.ghsa_id, cveId: current.cve_id, severity: current.severity, summary: current.summary, description: current.description, vulnerabilities: current.vulnerabilities, references: current.references, withdrawnAt: current.withdrawn_at }
    for (const field of Object.keys(semantic)) assert.deepEqual(semantic[field], snapshot[field], `Advisory meaning changed: ${snapshot.ghsaId}/${field}`)
    receipts.push({ type: 'advisory', id: current.ghsa_id, updatedAt: current.updated_at, semanticSha256: hash(Buffer.from(JSON.stringify(semantic))) })
  }
  for (const source of Object.values(record.sourceRevisions)) {
    const current = await get(`https://api.github.com/repos/${source.repository}/pulls/${source.number}`)
    assert.equal(current.head.sha, source.headSha, 'Upstream patch revision changed')
    assert.equal(current.base.sha, source.baseSha, 'Upstream patch base changed')
    assert.equal(current.state, source.state, 'Upstream patch status changed; replacement review required')
    assert.equal(current.merged, source.merged, 'Upstream merge changed; replacement review required')
    receipts.push({ type: 'pull-request', url: source.url, head: current.head.sha, state: current.state, merged: current.merged })
  }
  const packages = [...new Map(record.targets.map(target => [target.name, target])).values()]
  for (const target of packages) {
    // glob7 is retained only for its callback contract. It is not the latest
    // release and receives no advisory acceptance. Verify its exact published
    // metadata separately from the currently reviewed latest official release.
    if (target.name === 'glob') {
      const current = await get('https://registry.npmjs.org/glob/7.2.3')
      assert.equal(current.name, 'glob', 'Compatibility target identity changed')
      assert.equal(current.version, target.version, 'Compatibility target version changed')
      assert.equal(current.dist?.integrity, target.registryIntegrity, 'Compatibility target registry integrity changed')
      assert.equal(current.gitHead, 'c3cd57ae128faa0e9190492acc743bb779ac4054', 'Compatibility target source revision changed')
      receipts.push({ type: 'registry-target', name: 'glob', version: current.version, integrity: current.dist.integrity, gitHead: current.gitHead })
      const published = await get('https://registry.npmjs.org/glob')
      assert.equal(published.name, 'glob', 'Compatibility publication identity changed')
      const versions = Object.keys(published.versions).filter(version => /^[78]\./.test(version)).sort()
      assert.deepEqual(versions, record.glob7CompatibilityPublishedVersions, 'Official callback-compatible glob branch publication changed; replacement review required')
      receipts.push({ type: 'published-compatibility-branches', name: 'glob', versionsSha256: hash(Buffer.from(JSON.stringify(versions))) })
      continue
    }
    if (target.name === 'picomatch') {
      const repair = record.picomatchSourceRepair
      const current = await get('https://registry.npmjs.org/picomatch/latest')
      assert.equal(current.version, repair.publishedLatest.version, 'Picomatch official publication changed; replacement review required')
      assert.equal(current.dist?.integrity, repair.publishedLatest.registryIntegrity, 'Picomatch latest integrity changed')
      assert.equal(current.gitHead, repair.publishedLatest.gitHead, 'Picomatch latest revision changed')
      for (const version of Object.values(repair.versions)) {
        const metadata = await get('https://registry.npmjs.org/picomatch/' + version.version)
        assert.equal(metadata.name, 'picomatch', 'Picomatch registry package identity changed')
        assert.equal(metadata.version, version.version, 'Picomatch exact registry version changed')
        assert.equal(metadata.dist?.integrity, version.registryIntegrity, 'Picomatch registry integrity changed')
        assert.equal(metadata.gitHead, version.gitHead, 'Picomatch exact registry revision changed')
        receipts.push({ type: 'picomatch-registry-target', version: metadata.version, integrity: metadata.dist.integrity })
      }
      receipts.push({ type: 'picomatch-registry', latest: current.version, versions: Object.keys(repair.versions) })
      continue
    }
    const current = await get('https://registry.npmjs.org/' + target.name + '/latest')
    assert.equal(current.name, target.name, 'Official package identity changed')
    assert.equal(current.version, target.version, 'Official published version changed; replacement review required')
    assert.equal(current.dist?.integrity, target.registryIntegrity, 'Official published package integrity changed')
    receipts.push({ type: 'registry', name: target.name, latest: current.version, integrity: current.dist.integrity })
  }
  for (const target of Object.values(record.compatibilityUpstream)) {
    const current = await get('https://registry.npmjs.org/' + target.name + '/latest')
    assert.equal(current.name, target.name, 'Official compatibility package identity changed')
    assert.equal(current.version, target.version, 'Official compatibility published version changed; replacement review required')
    assert.equal(current.dist?.integrity, target.registryIntegrity, 'Official compatibility registry integrity changed')
    assert.equal(current.gitHead, target.gitHead, 'Official compatibility source revision changed')
    receipts.push({ type: 'registry', name: target.name, latest: current.version, integrity: current.dist.integrity, gitHead: current.gitHead })
  }
  return { checkedAt: new Date().toISOString(), receipts }
}
export function evaluateAudit(audit, lock, scope, record) {
  assert.ok(audit && audit.auditReportVersion === 2 && !audit.error && audit.vulnerabilities && typeof audit.vulnerabilities === 'object' && !Array.isArray(audit.vulnerabilities) && audit.metadata?.vulnerabilities, 'Invalid full audit data')
  const accepted = [], failures = [], observed = new Set()
  const roots = (start) => {
    // npm's Metro findings contain legitimate cross-package cycles. Walk the
    // complete reachable closure once, without dropping any unknown edge.
    const pending = [start], visited = new Set(), leaves = []
    while (pending.length) {
      const name = pending.pop()
      if (visited.has(name)) continue
      visited.add(name)
      const finding = audit.vulnerabilities[name]
      if (!finding || !Array.isArray(finding.via) || !finding.via.length) {
        failures.push(`Missing audit graph entry: ${scope}/${name}`)
        continue
      }
      for (const via of finding.via) {
        if (typeof via === 'string') {
          if (via === name) failures.push(`Self-referencing audit finding: ${scope}/${name}`)
          else pending.push(via)
        } else if (!via || typeof via !== 'object' || Array.isArray(via)) {
          failures.push(`Invalid advisory object: ${scope}/${name}`)
        } else leaves.push({ ...via, owner: name })
      }
    }
    return leaves
  }
  for (const [name, finding] of Object.entries(audit.vulnerabilities)) {
    assert.ok(finding && typeof finding === 'object' && !Array.isArray(finding), 'Invalid finding object')
    assert.ok(Array.isArray(finding.nodes) && Array.isArray(finding.via), 'Invalid finding paths or graph')
    const leaves = roots(name)
    if (!leaves.length || !Array.isArray(finding.nodes) || !finding.nodes.length) failures.push(`Untraceable audit finding: ${scope}/${name}`)
    if (!['info', 'low', 'moderate', 'high', 'critical'].includes(finding.severity)) failures.push(`Invalid finding severity: ${scope}/${name}`)
    for (const node of finding.nodes || []) if (typeof node !== 'string' || !lock.packages[node]) failures.push(`Unknown affected audit path: ${scope}/${node}`)
    for (const leaf of leaves) {
      const id = String(leaf.url || '').match(/GHSA-[a-z0-9-]+/i)?.[0]
      observed.add(id)
      const eligible = record.eligibleAdvisories[leaf.owner] || []
      const leafFinding = audit.vulnerabilities[leaf.owner]
      const paths = leafFinding?.nodes || []
      const covered = paths.length > 0 && paths.every(node => record.targets.some(t => t.scope === scope && t.name === leaf.owner && t.packagePath === node && lock.packages[node]?.version === t.version))
      const requiredSeverity = { 'GHSA-vfj7-8cjw-p6xm': 'high', 'GHSA-gcqx-w48m-w2h4': 'low', 'GHSA-fc5q-39xc-vjpf': 'high' }[id]
      if (!id || !eligible.includes(id) || !requiredSeverity || leaf.severity !== requiredSeverity || finding.severity !== requiredSeverity || (leaf.name && leaf.name !== leaf.owner) || !covered) failures.push(`Unaccepted advisory: ${scope}/${name}/${id || 'unknown'}`)
      else accepted.push({ scope, package: name, advisory: id, patchedPackage: leaf.owner, affectedPaths: paths })
    }
  }
  const count = Object.keys(audit.vulnerabilities).length
  for (const level of ['info', 'low', 'moderate', 'high', 'critical', 'total']) assert.ok(Number.isInteger(audit.metadata.vulnerabilities[level]) && audit.metadata.vulnerabilities[level] >= 0, 'Invalid audit count schema')
  for (const level of ['info', 'low', 'moderate', 'high', 'critical']) assert.equal(Object.values(audit.vulnerabilities).filter(f => f.severity === level).length, audit.metadata.vulnerabilities[level], 'Audit per-severity counts disagree')
  const metadataCount = ['info', 'low', 'moderate', 'high', 'critical'].reduce((n, level) => n + Number(audit.metadata.vulnerabilities[level] || 0), 0)
  assert.equal(count, metadataCount, 'Audit counts disagree with finding data')
  assert.equal(count, audit.metadata.vulnerabilities.total, 'Audit total disagrees with finding data')
  return { registryCounts: audit.metadata.vulnerabilities, acceptedSourceRemediations: failures.length ? [] : accepted, observedAdvisories: [...observed], failures }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const root = process.cwd(), { record, payload } = loadRecord(root)
  const source = verifySource(root, record), copies = verifyCopies(root, record)
  const review = verifyReview(root, record, source), upstream = await verifyUpstream(record, payload)
  const installation = verifyInstallation(root, record, source, copies, review)
  console.log(JSON.stringify({ source, copies: copies.map(({ relative, treeSha256 }) => ({ relative, treeSha256 })), review, installation, upstream }, null, 2))
}
