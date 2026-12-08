import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { evaluateAudit, verifyCopies, loadRecord, verifyReview, hash, inventory, artifactPath, verifyReleasePreparation } from '../scripts/security-verify-reviewed-backports.mjs'
import { prepareWrites } from '../scripts/security-apply-reviewed-backports.mjs'

const root = process.cwd()
const policy = JSON.parse(fs.readFileSync(path.join(root, 'security/reviewed-source-remediations.json')))
const clone = value => JSON.parse(JSON.stringify(value))
const scope = 'apps/parent-mobile'
const lock = { packages: { 'node_modules/braces': { version: '3.0.3' }, 'node_modules/micromatch': { version: '4.0.8' } } }
const advisory = { url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }
const fixture = () => ({ auditReportVersion: 2, vulnerabilities: {
  braces: { severity: 'high', via: [{ ...advisory }], nodes: ['node_modules/braces'] },
  micromatch: { severity: 'high', via: ['braces'], nodes: ['node_modules/micromatch'] },
}, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 2, critical: 0, total: 2 } } })

test('registry findings remain visible when exact source remediation covers every propagated finding', () => {
  const audit = fixture(), original = JSON.stringify(audit)
  const result = evaluateAudit(audit, lock, scope, policy)
  assert.deepEqual(result.failures, [])
  assert.equal(result.acceptedSourceRemediations.length, 2)
  assert.equal(result.registryCounts.high, 2)
  assert.equal(JSON.stringify(audit), original)
})
test('new, mixed, untraceable, cyclic and uncovered advisory paths fail closed', () => {
  for (const mutate of [
    a => a.vulnerabilities.braces.via.push({ ...advisory, url: 'https://github.com/advisories/GHSA-new-unknown' }),
    a => a.vulnerabilities.braces.via.push('missing-package'),
    a => a.vulnerabilities.braces.via.push('braces'),
    a => { a.vulnerabilities.braces.via = ['micromatch'] },
    a => { a.vulnerabilities.braces.via = [] },
    a => { a.vulnerabilities.braces.nodes.push('node_modules/extra/node_modules/braces') },
    a => { a.vulnerabilities.braces.via[0].severity = 'critical' },
    a => { a.vulnerabilities.micromatch.nodes = [] },
  ]) {
    const audit = fixture(); mutate(audit)
    if (audit.vulnerabilities.braces.via[0]?.severity === 'critical') {
      // The propagated finding remains high in this malformed fixture.
      assert.ok(evaluateAudit(audit, lock, scope, policy).failures.length > 0)
    } else {
      const result = evaluateAudit(audit, lock, scope, policy)
      assert.ok(result.failures.length > 0)
      assert.deepEqual(result.acceptedSourceRemediations, [])
    }
  }
  const changed = clone(lock); changed.packages['node_modules/braces'].version = '3.0.2'
  assert.ok(evaluateAudit(fixture(), changed, scope, policy).failures.length > 0)
})
test('missing, invalid, API-error and inconsistent audit data cannot be accepted', () => {
  for (const audit of [null, {}, { error: { code: 'ENET' } }, { vulnerabilities: [], metadata: { vulnerabilities: {} } }]) {
    assert.throws(() => evaluateAudit(audit, lock, scope, policy))
  }
  const audit = fixture(); audit.metadata.vulnerabilities.high = 0
  assert.throws(() => evaluateAudit(audit, lock, scope, policy), /counts disagree/)
  for (const value of [-1, 0.5, '2', null]) {
    const altered = fixture(); altered.metadata.vulnerabilities.high = value
    assert.throws(() => evaluateAudit(altered, lock, scope, policy), /count/)
  }
})
test('the real Metro cross-package cycle remains fully traceable to reviewed roots', () => {
  const audit = fixture(), metroLock = clone(lock)
  for (const [name, via] of Object.entries({ metro: ['metro-config', 'metro-file-map', 'metro-transform-worker'], 'metro-config': ['metro'], 'metro-transform-worker': ['metro'], 'metro-file-map': ['micromatch'] })) {
    audit.vulnerabilities[name] = { severity: 'high', via, nodes: ['node_modules/' + name] }
    metroLock.packages['node_modules/' + name] = { version: '0.83.8' }
  }
  audit.metadata.vulnerabilities.high = 6
  audit.metadata.vulnerabilities.total = 6
  const result = evaluateAudit(audit, metroLock, scope, policy)
  assert.deepEqual(result.failures, [])
  assert.equal(result.acceptedSourceRemediations.length, 6)
  const closed = clone(audit)
  closed.vulnerabilities['metro-file-map'].via = ['metro-config']
  closed.vulnerabilities.metro.via = ['metro-config', 'metro-file-map', 'metro-transform-worker']
  assert.ok(evaluateAudit(closed, metroLock, scope, policy).failures.some(x => x.includes('Untraceable')))
  const missing = clone(audit); missing.vulnerabilities['metro-config'].via.push('missing-entry')
  const rejected = evaluateAudit(missing, metroLock, scope, policy)
  assert.ok(rejected.failures.length > 0)
  assert.deepEqual(rejected.acceptedSourceRemediations, [])
  const hiddenAdvisory = clone(audit)
  hiddenAdvisory.vulnerabilities['metro-transform-worker'].via.push({ ...advisory, url: 'https://github.com/advisories/GHSA-new-unknown' })
  const hiddenRejected = evaluateAudit(hiddenAdvisory, metroLock, scope, policy)
  assert.ok(hiddenRejected.failures.some(x => x.includes('GHSA-new-unknown')))
  assert.deepEqual(hiddenRejected.acceptedSourceRemediations, [])
})
test('all owned physical copies, complete package contents and lock identities are verified', () => {
  // This is an integration check against freshly installed, actually patched dependencies.
  const record = loadRecord(root).record
  assert.equal(verifyCopies(root, record).length, 21)
})
test('an additional nested vulnerable package and an unpatched copy stop verification', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-backport-check-'))
  try {
    for (const target of [...policy.targets, ...policy.officialCompatibilityDependencies]) {
      const relative = (target.scope === '.' ? '' : target.scope + '/') + target.packagePath
      fs.cpSync(path.join(root, relative), path.join(directory, relative), { recursive: true })
    }
    for (const item of policy.scopeLocks) {
      const relative = (item.scope === 'root' ? '' : item.scope + '/') + 'package-lock.json'
      fs.copyFileSync(path.join(root, relative), path.join(directory, relative))
    }
    assert.equal(verifyCopies(directory, policy).length, 21)
    for (const file of ['node_modules/minimatch/dist/commonjs/index.js', 'node_modules/glob/dist/commonjs/index.min.js', 'apps/coach-mobile/node_modules/rimraf/rimraf.js', 'apps/parent-mobile/node_modules/rimraf/rimraf.js']) {
      const source = path.join(directory, file), bytes = fs.readFileSync(source)
      fs.appendFileSync(source, '\n// unreviewed tooling drift\n')
      assert.throws(() => verifyCopies(directory, policy), /tree drift/)
      fs.writeFileSync(source, bytes)
    }
    const unexpectedGlob = path.join(directory, 'node_modules/rimraf/node_modules/glob')
    fs.mkdirSync(unexpectedGlob, { recursive: true })
    fs.writeFileSync(path.join(unexpectedGlob, 'package.json'), JSON.stringify({ name: 'glob', version: '7.2.3' }))
    assert.throws(() => verifyCopies(directory, policy), /copy set/)
    assert.ok(path.resolve(unexpectedGlob).startsWith(path.resolve(directory) + path.sep))
    fs.rmSync(unexpectedGlob, { recursive: true })
    const extra = path.join(directory, 'node_modules/braces/node_modules/braces')
    fs.mkdirSync(extra, { recursive: true })
    fs.writeFileSync(path.join(extra, 'package.json'), JSON.stringify({ name: 'braces', version: '3.0.3' }))
    assert.throws(() => verifyCopies(directory, policy), /copy set/)
    fs.rmSync(path.join(directory, 'node_modules/braces/node_modules'), { recursive: true })
    const officialSource = path.join(directory, 'apps/parent-mobile/node_modules/node-forge/lib/rsa.js')
    const officialBytes = fs.readFileSync(officialSource)
    fs.appendFileSync(officialSource, '\n// official package drift\n')
    assert.throws(() => verifyCopies(directory, policy), /tree drift/)
    fs.writeFileSync(officialSource, officialBytes)
    const source = path.join(directory, 'apps/parent-mobile/node_modules/braces/lib/compile.js')
    fs.appendFileSync(source, '\n// drift\n')
    assert.throws(() => verifyCopies(directory, policy), /tree drift/)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
test('a self-issued review, wrong receipt hash or stale HEAD never authorises acceptance', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-review-check-'))
  try {
    fs.mkdirSync(path.join(directory, '.security-artifacts'))
    const receipt = Buffer.from(JSON.stringify({ status: 'ACCEPTED_LOCAL_IMPLEMENTATION', reviewer: 'test-only', reviewedAt: new Date().toISOString(), head: 'wrong-head' }))
    fs.writeFileSync(path.join(directory, '.security-artifacts/implementation-review.json'), receipt)
    assert.throws(() => verifyReview(directory, policy, { head: 'expected-head' }, ''), /Trusted independent-review/)
    assert.throws(() => verifyReview(directory, policy, { head: 'expected-head' }, '0'.repeat(64)), /externally approved identity/)
    assert.throws(() => verifyReview(directory, policy, { head: 'expected-head' }, hash(receipt)), /exact HEAD/)
  } finally { fs.rmSync(directory, { recursive: true, force: true }) }
})
test('incomplete payload or wrong prospective complete tree causes zero writes', () => {
  const { record, payload } = loadRecord(root), copies = verifyCopies(root, record)
  const before = copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir)))))
  const incomplete = clone(payload); incomplete.libraries[0].files.pop()
  assert.throws(() => prepareWrites(record, incomplete, copies), /Incomplete payload/)
  const wrongTree = copies.map(copy => ({ ...copy, target: { ...copy.target, patchedTreeSha256: '0'.repeat(64) }, treeSha256: '0'.repeat(64) }))
  assert.throws(() => prepareWrites(record, payload, wrongTree), /Prospective postimage tree mismatch/)
  assert.deepEqual(copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir))))), before)
})

test('deepmerge correction covers only the exact advisory and copy in each owned scope', () => {
  for (const owned of ['.', 'apps/parent-mobile', 'apps/coach-mobile']) {
    const scopeName = owned
    const locks = { packages: { 'node_modules/deepmerge': { version: '4.3.1' }, 'node_modules/dependent': { version: '1.0.0' } } }
    const audit = { auditReportVersion: 2, vulnerabilities: {
      deepmerge: { severity: 'low', via: [{ severity: 'low', url: 'https://github.com/advisories/GHSA-gcqx-w48m-w2h4' }], nodes: ['node_modules/deepmerge'] },
      dependent: { severity: 'low', via: ['deepmerge'], nodes: ['node_modules/dependent'] },
    }, metadata: { vulnerabilities: { info: 0, low: 2, moderate: 0, high: 0, critical: 0, total: 2 } } }
    const before = JSON.stringify(audit)
    assert.equal(evaluateAudit(audit, locks, scopeName, policy).acceptedSourceRemediations.length, 2)
    assert.equal(JSON.stringify(audit), before)
    for (const change of [
      value => { value.vulnerabilities.deepmerge.via.push({ severity: 'low', url: 'https://github.com/advisories/GHSA-deepmerge-unknown' }) },
      value => { value.vulnerabilities.deepmerge.nodes.push('node_modules/extra/node_modules/deepmerge') },
    ]) {
      const altered = clone(audit); change(altered)
      const result = evaluateAudit(altered, locks, scopeName, policy)
      assert.ok(result.failures.length)
      assert.deepEqual(result.acceptedSourceRemediations, [])
    }
    const wrongVersion = clone(locks); wrongVersion.packages['node_modules/deepmerge'].version = '4.3.0'
    assert.ok(evaluateAudit(audit, wrongVersion, scopeName, policy).failures.length)
  }
})

test('all deepmerge entrypoints are prepared atomically with exact preimages and no unreviewed writes', () => {
  const { record, payload } = loadRecord(root)
  const copies = verifyCopies(root, record, 'install').filter(copy => copy.target.name === 'deepmerge')
  assert.equal(copies.length, 3)
  const before = copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir)))))
  const writes = prepareWrites(record, payload, copies)
  assert.equal(writes.length, copies.filter(copy => copy.treeSha256 !== copy.target.patchedTreeSha256).length * 3)
  for (const copy of copies) assert.deepEqual(copy.target.files.map(file => file.path), ['dist/cjs.js', 'dist/umd.js', 'index.js'])
  const incomplete = clone(payload)
  incomplete.libraries.find(item => item.name === 'deepmerge').files.pop()
  assert.throws(() => prepareWrites(record, incomplete, copies), /Incomplete/)
  const substituted = clone(payload)
  substituted.libraries.find(item => item.name === 'deepmerge').files[0].contentBase64 = Buffer.from('unreviewed').toString('base64')
  assert.throws(() => prepareWrites(record, substituted, copies), /source hash/)
  const unsafePayload = clone(payload), unsafeCopies = copies.map(copy => ({ ...copy, target: clone(copy.target) }))
  unsafePayload.libraries.find(item => item.name === 'deepmerge').files[0].path = '../index.js'
  for (const copy of unsafeCopies) copy.target.files[0].path = '../index.js'
  assert.throws(() => prepareWrites(record, unsafePayload, unsafeCopies), /Unsafe payload/)
  assert.deepEqual(copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir))))), before)
})

test('official-maintained copies receive no old source patch and reject substitution', () => {
  const { record, payload } = loadRecord(root)
  const copies = verifyCopies(root, record).filter(copy => copy.target.mode === 'official-maintained')
  assert.equal(copies.length, 2)
  const before = copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir)))))
  const archived = clone(payload)
  archived.libraries.find(item => item.name === 'node-forge').files[0].contentBase64 = Buffer.from('must never be written').toString('base64')
  assert.deepEqual(prepareWrites(record, archived, copies), [])
  for (const mutate of [
    target => { target.version = '1.4.0' },
    target => { target.files = [{ path: 'lib/rsa.js' }] },
    target => { target.patchedTreeSha256 = '0'.repeat(64) },
  ]) {
    const altered = copies.map(copy => ({ ...copy, target: clone(copy.target) }))
    mutate(altered[0].target)
    assert.throws(() => prepareWrites(record, payload, altered))
  }
  assert.deepEqual(copies.map(copy => hash(Buffer.from(JSON.stringify(inventory(copy.dir))))), before)
})

test('official node-forge receives no advisory acceptance even at a pinned package path', () => {
  const official = policy.targets.find(target => target.name === 'node-forge')
  const audit = { auditReportVersion: 2, vulnerabilities: { 'node-forge': {
    name: 'node-forge', severity: 'high', via: [{ name: 'node-forge', severity: 'high', url: 'https://github.com/advisories/GHSA-86w9-cpqp-85rv' }],
    nodes: ['node_modules/node-forge'],
  } }, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 } } }
  const result = evaluateAudit(audit, { packages: { 'node_modules/node-forge': { version: official.version } } }, official.scope, policy)
  assert.deepEqual(result.acceptedSourceRemediations, [])
  assert.ok(result.failures.some(value => value.includes('Unaccepted advisory')))
})
test('artifact junctions cannot redirect receipts or audit reports outside the checkout', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-artifact-check-'))
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'football-outside-check-'))
  try {
    fs.symlinkSync(outside, path.join(directory, '.security-artifacts'), process.platform === 'win32' ? 'junction' : 'dir')
    assert.throws(() => artifactPath(directory, 'backport-installation.json'), /Linked path forbidden/)
    assert.deepEqual(fs.readdirSync(outside), [])
  } finally {
    fs.unlinkSync(path.join(directory, '.security-artifacts'))
    fs.rmSync(directory, { recursive: true, force: true })
    fs.rmSync(outside, { recursive: true, force: true })
  }
})
test('an exact pinned review receipt cannot bless dirty tracked source', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'football-dirty-check-'))
  const git = args => execFileSync('git', ['-c', `safe.directory=${directory.replaceAll('\\', '/')}`, '-C', directory, ...args], { encoding: 'utf8' }).trim()
  try {
    git(['init', '--quiet'])
    fs.writeFileSync(path.join(directory, 'source.txt'), 'reviewed\n')
    git(['add', 'source.txt'])
    git(['-c', 'user.name=Local test', '-c', 'user.email=local-test@example.invalid', 'commit', '--quiet', '-m', 'Test fixture'])
    const head = git(['rev-parse', 'HEAD'])
    fs.mkdirSync(path.join(directory, 'security'))
    const recordBytes = Buffer.from(JSON.stringify(policy))
    fs.writeFileSync(path.join(directory, 'security/reviewed-source-remediations.json'), recordBytes)
    const receipt = Buffer.from(JSON.stringify({ status: 'ACCEPTED_LOCAL_IMPLEMENTATION', reviewer: 'test-only', reviewedAt: new Date().toISOString(), head, recordSha256: hash(recordBytes), proposalSha256: policy.adoptionProposalSha256, dependencyRemediationSha256: policy.dependencyRemediationSha256, releasePreparationSha256: policy.releasePreparationSha256, payloadSha256: policy.payloadSha256, implementationHashes: policy.implementationHashes, nativeInputs: policy.nativeInputs, remediationMode: policy.remediationMode, maintenancePolicySha256: policy.adoptionProposalSha256 }))
    fs.writeFileSync(artifactPath(directory, 'implementation-review.json'), receipt)
    fs.writeFileSync(path.join(directory, 'source.txt'), 'drift\n')
    assert.throws(() => verifyReview(directory, policy, { head }, hash(receipt)), /tracked working changes/)
  } finally { fs.rmSync(directory, { recursive: true, force: true }) }
})

test('root provisioner rejects a substituted external receipt before any artifact mutation', () => {
  const snapshot = () => fs.existsSync('.security-artifacts') ? fs.readdirSync('.security-artifacts').sort().map(name => [name, hash(fs.readFileSync('.security-artifacts/' + name))]) : []
  const before = snapshot()
  assert.throws(() => execFileSync(process.execPath, ['scripts/security-provision-root-backport.mjs'], { cwd: root, stdio: 'pipe', env: { ...process.env, FOOTBALL_REVIEW_RECEIPT_BASE64: Buffer.from('{"substituted":true}').toString('base64'), FOOTBALL_REVIEW_RECEIPT_SHA256: '0'.repeat(64) } }), error => /Receipt does not match externally approved SHA256/.test(String(error.stderr)))
  assert.deepEqual(snapshot(), before)
})

test('binary release assets use exact byte hashes and reject drift, omissions and overlapping hash modes', () => {
 const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'marketing-asset-pin-'))
 try {
  const file = 'public/marketing-v70/assets/synthetic.bin', bytes = Buffer.from([0xff,0x00,0x0d,0x0a,0x80])
  fs.mkdirSync(path.dirname(path.join(temporary,file)),{recursive:true}); fs.writeFileSync(path.join(temporary,file),bytes)
  const preparation = { changedSourceHashes:{}, binarySourceHashes:{[file]:hash(bytes)} }
  verifyReleasePreparation(temporary,preparation)
  fs.writeFileSync(path.join(temporary,file),Buffer.from([0xfe,0x00,0x0d,0x0a,0x80]))
  assert.throws(()=>verifyReleasePreparation(temporary,preparation),/binary asset drift/)
  assert.throws(()=>verifyReleasePreparation(temporary,{...preparation,changedSourceHashes:{[file]:hash(bytes)}}),/Ambiguous/)
  fs.unlinkSync(path.join(temporary,file)); assert.throws(()=>verifyReleasePreparation(temporary,preparation))
 } finally { fs.rmSync(temporary,{recursive:true,force:true}) }
})


// Exercise the actual fixed audit loop without live registry calls or review fabrication.
async function productionAuditLoop({ production, verified = true, malformed = false, exitStatus = 1 }) {
  const source = fs.readFileSync('scripts/security-supply-chain-gate.mjs', 'utf8')
  const start = source.indexOf('const auditRuns = ['), end = source.indexOf("\nawait writeFile(artifactPath(root, 'raw-audits.json')", start)
  assert.ok(start >= 0 && end > start)
  const clean = { auditReportVersion: 2, vulnerabilities: {}, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } } }
  const target = policy.targets.find(item => item.scope === '.' && item.name === 'picomatch')
  const scopeLock = { packages: { [target.packagePath]: { version: target.version } } }
  const commands = []
  const dependencies = {
    root, npmExecutable: 'pinned-npm-cli.js', process, path, assert, evaluateAudit,
    remediation: { record: policy }, verified,
    readFile: async () => JSON.stringify(scopeLock),
    spawnSync: (_node, args, options) => {
      commands.push({ args, cwd: options.cwd })
      const isProduction = args.includes('--omit=dev')
      return { status: isProduction ? exitStatus : 0, signal: null, stdout: isProduction ? malformed ? 'registry unavailable' : JSON.stringify(production) : JSON.stringify(clean), stderr: isProduction ? 'raw production diagnostics' : '' }
    },
  }
  const result = await new Function(...Object.keys(dependencies), 'return (async () => { const failures = [], rawAudits = [], sourceReports = [], observedAdvisories = new Set(); let validAuditRuns = 0, zeroFindingRuns = 0, audit; ' + source.slice(start, end) + '; return { failures, rawAudits, sourceReports, validAuditRuns, zeroFindingRuns }; })()')(...Object.values(dependencies))
  return { ...result, commands }
}
const picomatchProductionAudit = () => ({ auditReportVersion: 2, vulnerabilities: { picomatch: { name: 'picomatch', severity: 'high', via: [{ name: 'picomatch', severity: 'high', url: 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf' }], nodes: [policy.targets.find(item => item.scope === '.' && item.name === 'picomatch').packagePath] } }, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 } } })

test('fixed fourth production audit preserves raw findings and requires exact source verification', async () => {
  const production = picomatchProductionAudit(), result = await productionAuditLoop({ production })
  assert.equal(result.commands.length, 4)
  assert.deepEqual(result.commands.map(call => call.args), [
    ['pinned-npm-cli.js', 'audit', '--json'], ['pinned-npm-cli.js', 'audit', '--json'], ['pinned-npm-cli.js', 'audit', '--json'],
    ['pinned-npm-cli.js', 'audit', '--omit=dev', '--audit-level=low', '--json'],
  ])
  assert.equal(result.commands[3].cwd, root)
  assert.equal(result.validAuditRuns, 4); assert.equal(result.zeroFindingRuns, 3)
  assert.deepEqual(result.failures, [])
  const raw = result.rawAudits[3], accepted = result.sourceReports[3]
  assert.equal(raw.mode, 'production'); assert.equal(raw.exitStatus, 1)
  assert.equal(raw.stdout, JSON.stringify(production)); assert.equal(raw.stderr, 'raw production diagnostics')
  assert.equal(accepted.acceptedSourceRemediations.length, 1)
  const unverified = await productionAuditLoop({ production, verified: false })
  assert.deepEqual(unverified.sourceReports[3].acceptedSourceRemediations, [])
  assert.ok(unverified.failures.some(failure => failure.includes('No advisory acceptance')))
  assert.equal(JSON.parse(fs.readFileSync('package.json')).scripts['security:supply-chain'], 'node scripts/security-supply-chain-gate.mjs')
})

test('fourth production audit fails closed for unknown advisories, malformed lookup and contradictory exit', async () => {
  const unknown = picomatchProductionAudit(); unknown.vulnerabilities.picomatch.via[0].url = 'https://github.com/advisories/GHSA-unknown-production'
  const result = await productionAuditLoop({ production: unknown })
  assert.ok(result.failures.some(failure => failure.includes('Unaccepted advisory')))
  assert.deepEqual(result.sourceReports[3].acceptedSourceRemediations, [])
  for (const options of [{ malformed: true }, { exitStatus: 0 }, { exitStatus: 2 }]) {
    const invalid = await productionAuditLoop({ production: picomatchProductionAudit(), ...options })
    assert.equal(invalid.validAuditRuns, 3)
    assert.ok(invalid.failures.some(failure => failure.includes('Audit invalid for ./production')))
    assert.equal(invalid.rawAudits.length, 4)
  }
})
