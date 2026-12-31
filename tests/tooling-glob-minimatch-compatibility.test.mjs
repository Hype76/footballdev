import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'

const root = process.cwd()
const expectedFiles = ['src/index.js', 'src/nested/player.js']
const normalize = files => files.map(file => file.replaceAll('\\', '/')).sort()
const baseline = 'a891ce5fea782b6f17052a1cee4c65c271717447'
const refreshBaseline = '55dd18fdabb49f6504d4beb0951c9c2112f51793'
const baselineFile = file => JSON.parse(execFileSync('git', ['show', `${refreshBaseline}:${file}`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
const toolingPackages = new Set(['glob', 'minimatch', 'path-scurry', 'test-exclude', '@eslint/config-array', '@eslint/object-schema', '@isaacs/nonrecursive-glob-match', '@isaacs/cliui', 'balanced-match', 'brace-expansion', 'concat-map', 'foreground-child', 'jackspeak', 'package-json-from-dist'])
const liveMatchPackages = new Set(['expo-task-manager', 'football-player-live-match', 'react-native-widget-extension', 'unimodules-app-loader', '@expo/config-plugins', '@expo/config-types', '@expo/plist', '@expo/require-utils', 'semver', 'xcode', 'argparse', 'sprintf-js'])
const qualifiedForge = {
  version: '1.4.5',
  resolved: 'https://registry.npmjs.org/node-forge/-/node-forge-1.4.5.tgz',
  integrity: 'sha512-z5BfO63F15VDXH2JaidFCClCyILPNIKoy1IewBTLXecAmQGNsSGbepQR+jOpam3QXvs94vj1VP6j6i4QtOojmA==',
}

// Reapply the exact approved security refresh, including only its known lock paths.
function applyApprovedSecurityRefresh(pkg, lock, scope) {
  // GHSA-rfgr-cjwv-66j6. Preserve the exact installed paths, major versions and dependency edges.
  const semverPatches = {
    '6.3.2': 'sha512-GYrCADwpu6yV5OAvchkQ27Z5wwMxWAEMg5NNWjyHh/5DboFFqbdbvYNIvZouQpxXyeMPoTOh0vdPYKlf0ZswdQ==',
    '7.8.6': 'sha512-9lpSSU4Mly3mrtruwLs1eLK6+gzbzqeBFwRNjIjE+9LuDpWdYctrQlQ3ej1Ilgi7gknpsTRnPoLP8DpCHqHIJw==',
  }
  let patched = 0
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (!key.endsWith('/semver') || entry.version === '7.8.6') continue
    assert.ok(['6.3.1', '7.8.0', '7.8.5'].includes(entry.version), key)
    const version = entry.version === '6.3.1' ? '6.3.2' : '7.8.6'
    Object.assign(entry, { version, resolved: 'https://registry.npmjs.org/semver/-/semver-' + version + '.tgz', integrity: semverPatches[version] })
    patched++
  }
  assert.equal(patched, scope === '.' ? 5 : 9)
  const prefix = scope === '.' ? '' : `${scope}/`
  const read = (rev, file) => JSON.parse(execFileSync('git', ['show', `${rev}:${prefix}${file}`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
  const pre = read('e7f79a70e099bdbf5bef1a66b00db51dc94a78de', 'package-lock.json')
  const post = read('c236771daa0260647681cdd92503a35d0304acb3', 'package-lock.json')
  const common = ['node_modules/@isaacs/fs-minipass', 'node_modules/chownr', 'node_modules/minipass', 'node_modules/minizlib', 'node_modules/tar', 'node_modules/tar/node_modules/yallist', 'node_modules/terser']
  const expected = scope === '.'
    ? ['', ...common, 'node_modules/fast-xml-builder', 'node_modules/fast-xml-parser', 'node_modules/puppeteer-core/node_modules/ws', 'node_modules/xml-naming', 'node_modules/ws']
    : [...common, 'node_modules/@react-native/dev-middleware/node_modules/ws', 'node_modules/expo/node_modules/ws', 'node_modules/react-native/node_modules/ws', 'node_modules/ws']
  const changed = [...new Set([...Object.keys(pre.packages), ...Object.keys(post.packages)])].filter(key => JSON.stringify(pre.packages[key]) !== JSON.stringify(post.packages[key]))
  assert.deepEqual(changed.sort(), expected.sort(), `${scope}: approved security refresh scope`)
  const versions = { 'node_modules/tar': '8.0.5', 'node_modules/terser': '5.51.4', 'node_modules/ws': scope === '.' ? '8.23.1' : '7.5.14', 'node_modules/@react-native/dev-middleware/node_modules/ws': '6.2.7', 'node_modules/react-native/node_modules/ws': '6.2.7', 'node_modules/expo/node_modules/ws': '8.23.1', 'node_modules/fast-xml-parser': '5.12.1', 'node_modules/fast-xml-builder': '1.3.2', 'node_modules/xml-naming': '0.3.1' }
  const integrities = {
    '8.0.5': 'sha512-iYroSHv/iVs5Bfy7uXCZVTye64oecqEETP3jvxksDcJlf8E3hreHYyhT+Qu7b+JgniditLaQbk4ZujNAnPEX9w==',
    '5.51.4': 'sha512-VPi1CkDvCWLGUVIToctNBG+NdHbSXwOPjHJnQ3pdB0XknaldnI76wSkAFOGxV2ZdkzOP5d6gpQ5c58XvDghRvw==',
    '5.12.1': 'sha512-wR8dO/fx+z8C5exuem1e7BKOWvjsuzvjS/tvA/Xu3Z1zQqJGcXrPzXbcAiaMgp2KjreEROcTkmnnisrcmJ2hYQ==',
    '1.3.2': 'sha512-OX91VSlShLPDgRZV7tk/YQ4l8tT75QziF5Ixg8g4PFbCVPjuTWwN+yQfAxLJ0dufJpprdOd6HlM74Jhd39TcBQ==',
    '0.3.1': 'sha512-EJ9yNAfjrIz2z7chbVlj4CD3HkPxXNPD6U6LzhKEfIFlRmEHtl7CN6C0qdPGL4hplTuj2wePPgIZN8aklE/2Og==',
    '6.2.7': 'sha512-Zf1UJBlTF9DUHCi6LG990YXwa3modcX6VsSQbZPzdp45f5aqSVmzMFJL+SliIpb4M719yQGYIw5D3CKYEmmB3g==',
    '7.5.14': 'sha512-u9Oi2nQ8SZnTUAf6spLLKF5TyqoG3Nbbrd4ai6Sjo4P24bycDewhQqtNMIg4bFpnpH/TD4qk4IuAVhT0HIIqug==',
    '8.23.1': 'sha512-1rzWDSN0NOi3tpwgHsQExjWRoKUGtjCkJ2gZRaaRtzhYLboMytOI9pj9PU7yCgY37auqdd4OyLofZDbkeuZmPA==',
  }
  for (const key of changed) {
    assert.deepEqual(lock.packages[key], pre.packages[key], `${scope}: unexpected preimage at ${key}`)
    if (post.packages[key]) {
      if (versions[key]) {
        assert.equal(post.packages[key].version, versions[key])
        assert.equal(post.packages[key].integrity, integrities[versions[key]])
      }
      lock.packages[key] = post.packages[key]
    } else delete lock.packages[key]
  }
  Object.assign(lock.packages['node_modules/tar'], {
    version: '8.1.12',
    resolved: 'https://registry.npmjs.org/tar/-/tar-8.1.12.tgz',
    integrity: 'sha512-4XjYPYgLAbjmPxcXv/3CNUO3aNJ17yVhYGbGLlI7ZUnT9BU8Jy24Vs1+6IhLzx3DGPdTom1SNkuvvXblX4CH2w==',
  })
  if (pkg) {
    if (scope === '.') {
      assert.equal(pkg.dependencies['fast-xml-parser'], '5.12.0')
      pkg.dependencies['fast-xml-parser'] = '5.12.1'
      assert.equal(pkg.overrides['ws@>=8.0.0 <8.21.0'], '8.21.0')
      delete pkg.overrides['ws@>=8.0.0 <8.21.0']
    } else {
      assert.equal(pkg.overrides['ws@>=6.0.0 <6.2.4'], '6.2.6')
      assert.equal(pkg.overrides['ws@>=7.0.0 <7.5.11'], '7.5.13')
      delete pkg.overrides['ws@>=6.0.0 <6.2.4']
      delete pkg.overrides['ws@>=7.0.0 <7.5.11']
      Object.assign(pkg.overrides, { 'ws@>=6.0.0 <7.0.0': '6.2.7', 'ws@>=7.0.0 <8.0.0': '7.5.14' })
    }
    Object.assign(pkg.overrides, { tar: '8.1.12', terser: '5.51.4', 'ws@>=8.0.0 <9.0.0': '8.23.1' })
  }
  if (scope === '.') {
    // GHSA-p4f5-76q4-ffq7. Only the Vite artifact and direct version change.
    const vite = lock.packages['node_modules/vite']
    assert.equal(vite.version, '7.3.7')
    if (pkg) pkg.devDependencies.vite = '7.3.8'
    lock.packages[''].devDependencies.vite = '7.3.8'
    Object.assign(vite, {
      version: '7.3.8', resolved: 'https://registry.npmjs.org/vite/-/vite-7.3.8.tgz',
      integrity: 'sha512-3tTi78MAKhVk9h+YZVXMQ8POmneJuE97QUPAWtJghHzhH7BAyiqQOC2KZh1DWOsu/USB2cRXhznPByaabvYXfw==',
    })
  }
}

function applyQualifiedForgeLock(lock) {
  const entry = lock.packages['node_modules/node-forge']
  assert.equal(entry.version, '1.4.3')
  Object.assign(entry, qualifiedForge)
}

// The mandatory production audit is now the fourth verified audit in this exact command.
// Its fixed configuration and failure cases are exercised by security-reviewed-backports.test.mjs.
function applyApprovedSupplyChainAuditDelta(previous, current) {
  assert.equal(previous.scripts['security:supply-chain'], 'node scripts/security-supply-chain-gate.mjs && npm audit --omit=dev --audit-level=low')
  assert.equal(current.scripts['security:supply-chain'], 'node scripts/security-supply-chain-gate.mjs')
  previous.scripts['security:supply-chain'] = current.scripts['security:supply-chain']
}

function applyApprovedXmlParserDelta(pkg, lock) {
  pkg.dependencies['fast-xml-parser'] = '5.12.0'
  lock.packages[''].dependencies['fast-xml-parser'] = '5.12.0'
  const packages = [
    ['@nodable/entities', '3.1.0', 'LsS/DjHr+uDM647Gru/cA8+J3a3HfhttwCKLyuoyN7yXTFCxKBtSgMQBvrW9yNPa2/zDRUNuGPaH5QUFoa4arQ=='],
    ['fast-xml-builder', '1.3.1', 'pIM/1n3ntFXKYrUZwW7QCK0gAW7XY+wzj1YMIV3tLDvPj/V+zTGJK5e3/4WJfwj0qWw2ElNXiTixda/R+3YSug=='],
    ['fast-xml-parser', '5.12.0', '/pXxRBtwxY9w8z7YbgsvIPPcPvFDsTbIkWwTQJhzNJPokj+TbN6ftmcv4j/pEQDvOCNnKGDzuk5Bo2oogIOiFg=='],
    ['is-unsafe', '2.0.3', 'ZBllczCCO267vgdFb6Tq3pv+LhHaCiGMdr+ZsuL+OopruAg7S+3ZDs1vD0RPC0uSrkjzbraxaGjtX1YBxjPeFQ=='],
    ['strnum', '2.5.1', 'UM4nTLWzQiDBseVxUGxN0wJzIk0UU89Qi7pKXz9qISo+lhviJikTuikBsK/oFRlpvYHvSdz0TVoLyQ+sEpYwxA=='],
  ]
  for (const [name, version, integrity] of packages) {
    Object.assign(lock.packages[`node_modules/${name}`], {
      version,
      resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`,
      integrity: `sha512-${integrity}`,
    })
  }
  Object.assign(lock.packages['node_modules/fast-xml-parser'].dependencies, {
    '@nodable/entities': '^3.1.0',
    'fast-xml-builder': '^1.3.1',
    'is-unsafe': '^2.0.3',
    strnum: '^2.5.1',
  })
}

function applyApprovedExcelArchiveDelta(pkg, lock) {
  if (pkg) pkg.overrides.exceljs = { ...pkg.overrides.exceljs, unzipper: '0.12.5' }
  const retiredPackages = [
    'big-integer',
    'binary',
    'buffer-indexof-polyfill',
    'buffers',
    'chainsaw',
    'fstream',
    'listenercount',
    'mkdirp',
    'rimraf',
    'traverse',
    'unzipper/node_modules/isarray',
    'unzipper/node_modules/readable-stream',
    'unzipper/node_modules/safe-buffer',
    'unzipper/node_modules/string_decoder'
  ]
  for (const name of retiredPackages) delete lock.packages['node_modules/' + name]
  for (const name of ['glob', 'jsonfile', 'path-scurry', 'universalify']) {
    delete lock.packages['node_modules/' + name].dev
  }
  const replacements = {
    "bluebird": {
      "version": "3.7.2",
      "resolved": "https://registry.npmjs.org/bluebird/-/bluebird-3.7.2.tgz",
      "integrity": "sha512-XpNj6GDQzdfW+r2Wnn7xiSAd7TM3jzkxGXBGTtWKuSXv1xUV+azxAm8jdWZN06QTQk+2N2XB9jRDkvbmQmcRtg==",
      "license": "MIT"
    },
    "node-int64": {
      "version": "0.4.0",
      "resolved": "https://registry.npmjs.org/node-int64/-/node-int64-0.4.0.tgz",
      "integrity": "sha512-O5lz91xSOeoXP6DulyHfllpq+Eg00MWitZIbtPfoSEvqIHdl5gfcY6hYzDWnj0qD5tz52PI08u9qUvSVeUBeHw==",
      "license": "MIT"
    },
    "unzipper": {
      "version": "0.12.5",
      "resolved": "https://registry.npmjs.org/unzipper/-/unzipper-0.12.5.tgz",
      "integrity": "sha512-tXYOi9R57Uj/2Z25SOs5RRSzq886MBQj2gY8dPL+xl/kv6s6SvByoKfAtvfVeEuhntWDgjd2o9p2lb4TVPAz0A==",
      "license": "MIT",
      "dependencies": {
        "bluebird": "~3.7.2",
        "duplexer2": "~0.1.4",
        "fs-extra": "11.3.1",
        "graceful-fs": "^4.2.2",
        "node-int64": "^0.4.0"
      }
    },
    "unzipper/node_modules/fs-extra": {
      "version": "11.3.1",
      "resolved": "https://registry.npmjs.org/fs-extra/-/fs-extra-11.3.1.tgz",
      "integrity": "sha512-eXvGGwZ5CL17ZSwHWd3bbgk7UUpF6IFHtP57NYYakPvHOs8GDgDe5KJI36jIJzDkJ6eJjuzRA8eBQb6SkKue0g==",
      "license": "MIT",
      "dependencies": {
        "graceful-fs": "^4.2.0",
        "jsonfile": "^6.0.1",
        "universalify": "^2.0.0"
      },
      "engines": {
        "node": ">=14.14"
      }
    }
  }
  for (const [name, entry] of Object.entries(replacements)) {
    lock.packages['node_modules/' + name] = entry
  }
}

function removeLegacyGlobPackages(packages, scope) {
  const common = ['node_modules/fs.realpath', 'node_modules/inflight', 'node_modules/path-is-absolute', 'node_modules/rimraf/node_modules/glob']
  const additional = scope === '.'
    ? ['node_modules/exceljs/node_modules/glob']
    : ['node_modules/@react-native/codegen/node_modules/glob', 'node_modules/react-native/node_modules/glob', 'node_modules/once', 'node_modules/wrappy']
  for (const file of [...common, ...additional]) {
    assert.ok(packages[file], 'Expected removable glob dependency: ' + file)
    delete packages[file]
  }
}

function applyApprovedRouterAndToolingPatches(pkg, lock, scope) {
  const artifacts = [
    ['cross-spawn', '7.0.6', '7.1.1', '5C1f5EJPk6MZcJQRmWrfv8T5Vo+9H/OIZTOJdrTAZlmQDeMdmZxMQD6IHJMkvmF253SajbDvJ8UHJy3xjj9tyA=='],
  ]
  if (scope === '.') {
    artifacts.push(
      ['react-router', '7.18.2', '7.18.5', 'dTgvcXDOrLPrlLHrcZAqWveiK1hMSqN+rGAJzegP8HtmNkfRxOoshGWBNX3ZJ0cZjOHkRdlUJtaIhZMLLyGyPw=='],
      ['react-router-dom', '7.18.2', '7.18.5', '9HcfDMU6JJ/fp6gJZYGwNE6RknVGS4kBjH1HkNw959mCJi70TVwdipQWv2FEol9uGpi+SZTFtVpJPtEQfayeOw=='],
    )
    if (pkg) pkg.dependencies['react-router-dom'] = '7.18.5'
    lock.packages[''].dependencies['react-router-dom'] = '7.18.5'
    lock.packages['node_modules/react-router-dom'].dependencies['react-router'] = '7.18.5'
  }
  for (const [name, previousVersion, version, integrity] of artifacts) {
    const entry = lock.packages['node_modules/' + name]
    assert.equal(entry.version, previousVersion)
    Object.assign(entry, { version, resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`, integrity: 'sha512-' + integrity })
  }
}

function applyApprovedCoachFileTools(pkg, lock) {
  const packages = [
    ['expo-document-picker', '14.0.8', '3tyQKpPqWWFlI8p9RiMX1+T1Zge5mEKeBuXWp1h8PEItFMUDSiOJbQ112sfdC6Hxt8wSxreV9bCRl/NgBdt+fA=='],
    ['expo-image-loader', '6.0.0', 'nKs/xnOGw6ACb4g26xceBD57FKLFkSwEUTDXEDF3Gtcu3MqF3ZIYd3YM+sSb1/z9AKV1dYT7rMSGVNgsveXLIQ=='],
    ['expo-image-picker', '17.0.11', '/apkoyukDvsCHHb9fzP+F34A1uQqSzUtYH/2P/xJACNEwq+mwEXjXvVU8bzlJq6ih0Qo1+tpVivIa7B9kYSwOQ=='],
    ['expo-sharing', '14.0.8', 'A1pPr2iBrxypFDCWVAESk532HK+db7MFXbvO2sCV9ienaFXAk7lIBm6bkqgE6vzRd9O3RGdEGzYx80cYlc089Q=='],
  ]
  for (const [name, version, integrity] of packages) {
    if (name !== 'expo-image-loader') {
      pkg.dependencies[name] = version
      lock.packages[''].dependencies[name] = version
    }
    const lockPath = `node_modules/${name}`
    assert.equal(lock.packages[lockPath], undefined)
    lock.packages[lockPath] = {
      version,
      resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
      integrity: `sha512-${integrity}`,
      license: 'MIT',
      ...(name === 'expo-image-picker' ? { dependencies: { 'expo-image-loader': '~6.0.0' } } : {}),
      peerDependencies: { expo: '*' },
    }
  }
}

function applyLiveMatchDelta(pkg) {
  if (pkg.name === 'parent-mobile') {
    pkg.version = '1.1.2'
    pkg.scripts.android = 'expo run:android'
    pkg.scripts.ios = 'expo run:ios'
  }
  pkg.scripts.postinstall = 'node ../scripts/mobile-apply-reviewed-glob-compat.mjs'
  pkg.dependencies['expo-task-manager'] = '~14.0.9'
  pkg.dependencies['football-player-live-match'] = 'file:../mobile-core/modules/live-match'
  pkg.dependencies['react-native-widget-extension'] = '^0.3.0'
}

function applyApprovedCoachNativeDelta(pkg, lock) {
  const nested = 'node_modules/expo/node_modules/expo-file-system'
  const direct = 'node_modules/expo-file-system'
  const entry = lock.packages[nested]
  assert.equal(entry?.version, '19.0.24')
  assert.equal(entry?.resolved, 'https://registry.npmjs.org/expo-file-system/-/expo-file-system-19.0.24.tgz')
  assert.equal(entry?.integrity, 'sha512-hZs0Ng+coNjx7YJ8MPwfJpoU1SRul6OZ9LZycFzozUeoR+denbyr944YrMP9NVn+Zf1tdC7p0K0zgah3ZySOYg==')
  assert.equal(lock.packages[direct], undefined)
  pkg.version = '1.1.2'
  assert.equal(pkg.scripts.android, 'expo start --android')
  assert.equal(pkg.scripts.ios, 'expo start --ios')
  pkg.scripts.android = 'expo start -a'
  pkg.scripts.ios = 'expo start -i'
  pkg.dependencies['expo-file-system'] = '19.0.24'
  lock.version = '1.1.2'
  lock.packages[''].version = '1.1.2'
  lock.packages[''].dependencies['expo-file-system'] = '19.0.24'
  lock.packages[direct] = entry
  delete lock.packages[nested]
}

function applyApprovedMobileVersion(scope, pkg, lock) {
  const version = scope === 'apps/coach-mobile' ? '1.6.0' : '1.5.0'
  if (pkg) pkg.version = version
  lock.version = version
  lock.packages[''].version = version
}

function applyApprovedCoachPdfCodecs(pkg, lock) {
  // Coach PDF badges reuse the existing Parent JavaScript codecs; no native modules.
  const direct = { buffer: '5.7.1', 'jpeg-js': '0.4.4', 'upng-js': '2.1.0' }
  const buffer = lock.packages['node_modules/buffer']
  assert.equal(buffer.version, direct.buffer)
  assert.equal(buffer.integrity, 'sha512-EHcyIPBQ4BSGlvjB16k5KgAJ27CIsHY/2JBmCRReo48y9rQ3MaUzWX3KVlBa4U7MyX02HdVj0K7C3WaB3ju7FQ==')
  for (const [name, version] of Object.entries(direct)) {
    assert.equal(lock.packages[''].dependencies[name], undefined)
    lock.packages[''].dependencies[name] = version
    if (pkg) {
      assert.equal(pkg.dependencies[name], undefined)
      pkg.dependencies[name] = version
    }
  }
  const entries = {
    'jpeg-js': { version: '0.4.4', integrity: 'sha512-WZzeDOEtTOBK4Mdsar0IqEU5sMr3vSV2RqkAIzUEV2BHnUfKGyswWFPFwK5EeDo93K3FohSHbLAjj0s1Wzd+dg==', license: 'BSD-3-Clause' },
    pako: { version: '1.0.11', integrity: 'sha512-4hLB8Py4zZce5s4yd9XzopqwVv/yGNhV1Bl8NTmCq1763HeK2+EwVTv+leGeL13Dnh2wfbqowVPXCIO0z4taYw==', license: '(MIT AND Zlib)' },
    'upng-js': { version: '2.1.0', integrity: 'sha512-d3xzZzpMP64YkjP5pr8gNyvBt7dLk/uGI67EctzDuVp4lCZyVMo0aJO6l/VDlgbInJYDY6cnClLoBp29eKWI6g==', license: 'MIT', dependencies: { pako: '^1.0.5' } },
  }
  for (const [name, entry] of Object.entries(entries)) {
    const key = `node_modules/${name}`
    assert.equal(lock.packages[key], undefined)
    lock.packages[key] = { ...entry, resolved: `https://registry.npmjs.org/${name}/-/${name}-${entry.version}.tgz` }
  }
}

test('official tooling updates preserve unrelated dependencies and the exact approved Coach native change', () => {
  for (const scope of ['.', 'apps/coach-mobile', 'apps/parent-mobile']) {
    const prefix = scope === '.' ? '' : `${scope}/`
    const previous = file => JSON.parse(execFileSync('git', ['show', `${baseline}:${prefix}${file}`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
    const before = previous('package.json')
    const previousLock = previous('package-lock.json')
    applyApprovedRouterAndToolingPatches(before, previousLock, scope)
    if (scope === '.') applyApprovedXmlParserDelta(before, previousLock)
    if (scope === 'apps/coach-mobile') {
      applyApprovedCoachNativeDelta(before, previousLock)
      applyApprovedCoachFileTools(before, previousLock)
      applyApprovedCoachPdfCodecs(before, previousLock)
    }
    if (scope !== '.') {
      applyLiveMatchDelta(before)
      applyApprovedMobileVersion(scope, before, previousLock)
    }
    applyApprovedSecurityRefresh(before, previousLock, scope)
    const current = baselineFile(`${prefix}package.json`)
    if (scope === '.') applyApprovedSupplyChainAuditDelta(before, current)
    if (scope === '.') applyApprovedExcelArchiveDelta(before, previousLock)
    const { overrides: oldOverrides, ...oldPackage } = before
    const { overrides, ...newPackage } = current
    assert.deepEqual(newPackage, oldPackage, `${scope} direct dependencies and scripts match the exact mobile feature additions`)
    delete oldOverrides['glob@>=9.0.0 <=14.0.1']
    assert.deepEqual(overrides, { ...oldOverrides, minimatch: '11.0.20', glob: '15.0.9', ...(scope === '.' ? { '@eslint/config-array': '0.23.5' } : { 'test-exclude': '8.0.0', 'node-forge': qualifiedForge.version }) })
    removeLegacyGlobPackages(previousLock.packages, scope)
    const oldLock = previousLock.packages
    const newLock = baselineFile(`${prefix}package-lock.json`).packages
    for (const file of new Set([...Object.keys(oldLock), ...Object.keys(newLock)])) {
      if (!file) continue
      const old = oldLock[file], next = newLock[file]
      if (old?.version === next?.version && old?.integrity === next?.integrity) continue
      const name = file.split('node_modules/').at(-1)
      const removedGlobCache = file === 'node_modules/path-scurry/node_modules/lru-cache' && old && !next
      assert.ok(removedGlobCache || toolingPackages.has(name) || liveMatchPackages.has(name) || scope !== '.' && name === 'node-forge' || file === '../mobile-core/modules/live-match', `Unexpected package artifact change: ${scope}/${file}`)
      if (name === 'node-forge') {
        assert.equal(next.version, qualifiedForge.version)
        assert.equal(next.integrity, qualifiedForge.integrity)
      }
      for (const entry of [old, next].filter(Boolean)) {
        assert.notEqual(entry.hasInstallScript, true, `${name} cannot add native installation scripts`)
        assert.equal(entry.os, undefined)
        assert.equal(entry.cpu, undefined)
      }
    }
  }
})

test('the current glob and minimatch update changes only reviewed tooling packages', () => {
  const candidate = '9ab4fe99cc751990976afc7a5041c5c6f6901147'
  const changedPackages = new Set(['node_modules/glob', 'node_modules/minimatch', 'node_modules/@isaacs/nonrecursive-glob-match', 'node_modules/path-scurry'])
  for (const scope of ['.', 'apps/coach-mobile', 'apps/parent-mobile']) {
    const prefix = scope === '.' ? '' : `${scope}/`
    const oldPackage = JSON.parse(execFileSync('git', ['show', `${candidate}:${prefix}package.json`], { encoding: 'utf8' }))
    const newPackage = baselineFile(`${prefix}package.json`)
    if (scope === '.') applyApprovedSupplyChainAuditDelta(oldPackage, newPackage)
    const oldLock = JSON.parse(execFileSync('git', ['show', `${candidate}:${prefix}package-lock.json`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
    applyApprovedRouterAndToolingPatches(oldPackage, oldLock, scope)
    if (scope === '.') applyApprovedXmlParserDelta(oldPackage, oldLock)
    if (scope === 'apps/coach-mobile') {
      applyApprovedCoachFileTools(oldPackage, oldLock)
      applyApprovedCoachPdfCodecs(oldPackage, oldLock)
    }
    if (scope !== '.') {
      assert.equal(oldPackage.overrides['node-forge'], '1.4.3')
      oldPackage.overrides['node-forge'] = qualifiedForge.version
      applyQualifiedForgeLock(oldLock)
      applyApprovedMobileVersion(scope, oldPackage, oldLock)
    }
    applyApprovedSecurityRefresh(oldPackage, oldLock, scope)
    if (scope === '.') applyApprovedExcelArchiveDelta(oldPackage, oldLock)
    oldPackage.overrides.minimatch = '11.0.20'
    delete oldPackage.overrides['glob@>=9.0.0 <=14.0.1']
    oldPackage.overrides.glob = '15.0.9'
    assert.deepEqual(newPackage, oldPackage)
    const newLock = baselineFile(`${prefix}package-lock.json`)
    assert.ok(oldLock.packages['node_modules/path-scurry/node_modules/lru-cache'])
    delete oldLock.packages['node_modules/path-scurry/node_modules/lru-cache']
    removeLegacyGlobPackages(oldLock.packages, scope)
    assert.deepEqual(Object.keys(newLock.packages).sort(), Object.keys(oldLock.packages).sort(), `${scope}: dependency set changed`)
    for (const [name, entry] of Object.entries(newLock.packages)) {
      if (!changedPackages.has(name)) assert.deepEqual(entry, oldLock.packages[name], `${scope}: unrelated dependency changed at ${name}`)
      if (name.endsWith('/glob')) assert.equal(entry.version, '15.0.9', `${scope}: affected glob version at ${name}`)
    }
    assert.equal(newLock.packages['node_modules/glob'].version, '15.0.9')
    assert.equal(newLock.packages['node_modules/minimatch'].version, '11.0.20')
    assert.equal(newLock.packages['node_modules/@isaacs/nonrecursive-glob-match'].version, '1.1.9')
  }
})

for (const scope of ['.', 'apps/coach-mobile', 'apps/parent-mobile']) {
  test(`${scope} retains real legacy and modern glob consumers with official security updates`, async () => {
    const require = createRequire(path.resolve(root, scope, 'package.json'))
    const lock = JSON.parse(fs.readFileSync(path.resolve(root, scope, 'package-lock.json')))
    const modules = Object.entries(lock.packages).filter(([name]) => /(?:^|\/)node_modules\/glob$/.test(name))
    assert.ok(modules.length > 0)
    const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'football-tooling-compat-'))
    try {
      fs.mkdirSync(path.join(fixture, 'src', 'nested'), { recursive: true })
      fs.writeFileSync(path.join(fixture, 'src', 'index.js'), 'export const ready = true\n')
      fs.writeFileSync(path.join(fixture, 'src', 'nested', 'player.js'), 'export const player = true\n')
      fs.writeFileSync(path.join(fixture, 'src', 'index.test.js'), 'test fixture\n')
      const options = { cwd: fixture, nodir: true, ignore: ['**/*.test.js'] }
      for (const [relative, pkg] of modules) {
        const glob = require(path.resolve(root, scope, relative))
        assert.equal(pkg.version, '15.0.20', 'All consumers must use the official fixed release')
        assert.deepEqual(normalize(glob.globSync('src/**/*.js', options)), expectedFiles)
        assert.deepEqual(normalize(await glob.glob('src/**/*.js', options)), expectedFiles)
        const controller = new AbortController()
        controller.abort(new Error('Fixture walk cancelled'))
        await assert.rejects(glob.glob('src/**/*.js', { ...options, signal: controller.signal }), /cancelled/)
      }
      const minimatch = require('minimatch')
      assert.equal(require('minimatch/package.json').version, '11.0.31')
      assert.equal(minimatch.minimatch('src/index.js', 'src/**/*.js'), true)
      assert.equal(new minimatch.Minimatch('src/**/*.js').match('src/nested/player.js'), true)
      assert.equal(new minimatch.Minimatch('src/**/*.js').match('src/notes.txt'), false)
      for (const options of [{}, { windowsPathsNoEscape: true }, { magicalBraces: true }, { windowsPathsNoEscape: true, magicalBraces: true }]) {
        for (const literal of ['!secret.txt', '#notes.md']) {
          const pattern = minimatch.escape(literal, options)
          assert.equal(minimatch.minimatch(literal, pattern, options), true)
          assert.equal(minimatch.minimatch('other.txt', pattern, options), false)
        }
      }
      assert.throws(() => new minimatch.Minimatch('@('.repeat(300) + 'a' + ')'.repeat(300)), /too many extglobs/)
      if (scope !== '.') {
        assert.equal(require('test-exclude/package.json').version, '8.0.0')
        const TestExclude = require('test-exclude')
        const exclude = new TestExclude({ cwd: fixture, include: ['src/**/*.js'], exclude: ['**/*.test.js'], extension: ['.js'] })
        assert.equal(exclude.shouldInstrument(path.join(fixture, 'src', 'index.js')), true)
        assert.equal(exclude.shouldInstrument(path.join(fixture, 'src', 'index.test.js')), false)
        assert.deepEqual(normalize(exclude.globSync()), expectedFiles)
        assert.deepEqual(normalize(await exclude.glob()), expectedFiles)
      }
    } finally {
      assert.ok(path.resolve(fixture).startsWith(path.resolve(os.tmpdir()) + path.sep))
      assert.ok(path.basename(fixture).startsWith('football-tooling-compat-'))
      fs.rmSync(fixture, { recursive: true, force: true })
    }
  })
}

test('large compiled patterns do not exhaust a constrained heap', () => {
  const source = `
    const { minimatch } = require('minimatch')
    for (let index = 0; index < 30; index++) {
      if (minimatch('a/b', '{a,b}/'.repeat(13) + '*' + index)) throw new Error('Unexpected match')
    }
  `
  execFileSync(process.execPath, ['--max-old-space-size=64', '-e', source], { cwd: root, timeout: 120000 })
})

test('the installed ESLint flat-configuration dependency supports its public ESM import', async () => {
  const { ConfigArray } = await import('@eslint/config-array')
  const config = new ConfigArray([{ files: ['**/*.js'] }], { basePath: root })
  await config.normalize()
  assert.equal(config.isFileIgnored(path.join(root, 'src', 'index.js')), false)
})

test('glob 15.0.9 and minimatch 11.0.20 change only the reviewed entries in each lock graph', () => {
  const candidate = '10d0e739f0ae06fb4577cde6931e00f9b8a56ef8'
  for (const scope of ['.', 'apps/coach-mobile', 'apps/parent-mobile']) {
    const prefix = scope === '.' ? '' : `${scope}/`
    const before = JSON.parse(execFileSync('git', ['show', `${candidate}:${prefix}package-lock.json`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }))
    const after = baselineFile(`${prefix}package-lock.json`)
    applyApprovedRouterAndToolingPatches(null, before, scope)
    const reviewed = after.packages['node_modules/glob']
    assert.equal(reviewed.version, '15.0.9')
    assert.deepEqual(reviewed.dependencies, { minimatch: '^11.0.19', 'path-scurry': '^4.1.4' })
    assert.equal(reviewed.integrity, 'sha512-EhPyXcDQZ2vj4bNPJp4+W69z70+i0WgA5CwgQhvGfJ7liP7r2hFHBC3n9W6eS/dxWqOgvWLHDw26W/PO7LVsAA==')
    assert.equal(before.packages['node_modules/glob'].version, '14.0.5')
    before.packages['node_modules/glob'] = reviewed
    const previousScurry = before.packages['node_modules/path-scurry']
    assert.equal(previousScurry.version, '3.0.0')
    const { dependencies: previousScurryDependencies, ...scurry } = previousScurry
    assert.deepEqual(previousScurryDependencies, { 'lru-cache': '^11.0.0', minipass: '^7.1.2' })
    before.packages['node_modules/path-scurry'] = {
      ...scurry,
      version: '4.1.4',
      resolved: 'https://registry.npmjs.org/path-scurry/-/path-scurry-4.1.4.tgz',
      integrity: 'sha512-BbWFe6YCp4XxBVXBsoZwkQWr+hvVJnfVQNIQ8uE1OqLklAdM2WMRtY4qrMQZHyLT7bQPrkoA4HZB7grXy9vCRw==',
      engines: { node: '20 || >=22' },
    }
    assert.ok(before.packages['node_modules/path-scurry/node_modules/lru-cache'])
    delete before.packages['node_modules/path-scurry/node_modules/lru-cache']
    const matcher = before.packages['node_modules/@isaacs/nonrecursive-glob-match']
    assert.equal(matcher.version, '1.1.0')
    Object.assign(matcher, {
      version: '1.1.9',
      resolved: 'https://registry.npmjs.org/@isaacs/nonrecursive-glob-match/-/nonrecursive-glob-match-1.1.9.tgz',
      integrity: 'sha512-uXuV6TxU6czn7KUFnzIMwFCv4WJjOQWFViuBHIagewb5IVG4wvziEE6PIecZ68onEFrvfIRFoI1CqsQrKnC3tA==',
    })
    const previousMinimatch = before.packages['node_modules/minimatch']
    assert.equal(previousMinimatch.version, '11.0.8')
    before.packages['node_modules/minimatch'] = {
      ...previousMinimatch,
      dependencies: { ...previousMinimatch.dependencies, '@isaacs/nonrecursive-glob-match': '^1.1.8' },
      version: '11.0.20',
      resolved: 'https://registry.npmjs.org/minimatch/-/minimatch-11.0.20.tgz',
      integrity: 'sha512-X7fy4MvfXcAfczUoo+PJm3HGgJQW6AeDXTjrfTSj3CQe7kWrSP34FataWix0jI5+nyhWFoLtnP9nuyKWjpOqhw==',
    }
    if (scope !== '.') {
      applyQualifiedForgeLock(before)
      applyApprovedMobileVersion(scope, null, before)
    }
    if (scope === 'apps/coach-mobile') applyApprovedCoachPdfCodecs(null, before)
    applyApprovedSecurityRefresh(null, before, scope)
    removeLegacyGlobPackages(before.packages, scope)
    if (scope === '.') applyApprovedExcelArchiveDelta(null, before)
    assert.deepEqual(after, before, `${scope}: only the exact qualified dependency changes are permitted`)
  }
})


// This exact refresh is layered over the previously approved historical gates.
const refreshArtifacts = {
  "tar@8.2.3": {
    "version": "8.2.3",
    "resolved": "https://registry.npmjs.org/tar/-/tar-8.2.3.tgz",
    "integrity": "sha512-we+Kl9CewW7UKfWyucbG0RaTM19pAroyV7nb1+/nW39rv04rj3Re08IAdsSACxGDbQLWbwTDuToWT0nWVJHBeQ=="
  },
  "glob@15.0.20": {
    "version": "15.0.20",
    "resolved": "https://registry.npmjs.org/glob/-/glob-15.0.20.tgz",
    "integrity": "sha512-zbhDoU5polLwHCs+HMtGxj9JmcOtIu/hZu1nJ2l5HPpG/63m5/RN+hxbbrkQ482YYTgcOLiU0XL8tTuHACVrzQ=="
  },
  "minimatch@11.0.31": {
    "version": "11.0.31",
    "resolved": "https://registry.npmjs.org/minimatch/-/minimatch-11.0.31.tgz",
    "integrity": "sha512-0VVQGntbs5RFfnaw6ANgBB/l2Vxwxah4TK+yhXnTkpSpnQiBksd+msHqiZj3qhn3iTwZpFWTXZPfnOQCMTtcfA=="
  },
  "path-scurry@4.1.8": {
    "version": "4.1.8",
    "resolved": "https://registry.npmjs.org/path-scurry/-/path-scurry-4.1.8.tgz",
    "integrity": "sha512-Mv6fY5Eyc8PaF4BzBYbAWaTzpcF8nEzFF9O6hRVuiPI7TdJg5HYVtqgkilP8HbGAHpfHzI5jtlaB8GDKFMAr3Q=="
  },
  "ws@8.23.4": {
    "version": "8.23.4",
    "resolved": "https://registry.npmjs.org/ws/-/ws-8.23.4.tgz",
    "integrity": "sha512-fCvBW950sCPQdxt9hnxMvBNfEuoVX+yoX47AfFV1lrNkH2UVa51ek9M44MbNYqJ8yL6akB3JNdzSYGjeDv3DMw=="
  },
  "ws@7.5.16": {
    "version": "7.5.16",
    "resolved": "https://registry.npmjs.org/ws/-/ws-7.5.16.tgz",
    "integrity": "sha512-8CbXTtQSYrAg8TnuSFQ6ZDRN/hNd5hgzFIaB5M+qintUkMQdDJZ0tfKFUP7J4ZMpv4QKhSohzr+DJvxOJx75PQ=="
  },
  "ws@6.2.9": {
    "version": "6.2.9",
    "resolved": "https://registry.npmjs.org/ws/-/ws-6.2.9.tgz",
    "integrity": "sha512-sicGBybJUapuqelKk7Y2LOEFUFYgDXBnEZYmHzXTTCLrrCnBrKBPOs7RflQOG4aHEh31Anf9C81XJLG4tdETpQ=="
  },
  "@isaacs/nonrecursive-glob-match@1.1.14": {
    "version": "1.1.14",
    "resolved": "https://registry.npmjs.org/@isaacs/nonrecursive-glob-match/-/nonrecursive-glob-match-1.1.14.tgz",
    "integrity": "sha512-eqjzNmPw1AyLqUOgS+CPLPCYk05vmZ1yXZeUg+Mv0Fg2YTCtPWVT87/Mf9Ybmhdvp4MSpUQofsme45w6pj+p9Q=="
  },
  "brace-expansion@5.1.6": {
    "version": "5.1.6",
    "resolved": "https://registry.npmjs.org/brace-expansion/-/brace-expansion-5.1.6.tgz",
    "integrity": "sha512-5lEFQ+l0ycwynRkc7f9Cny32Pe2tmBvE2G7qtlXR+bFo270j9N0v5pUDuJQDzbzFPwVjEEijs70FMeAnv4bsSw=="
  },
  "node-forge@1.7.0": {
    "version": "1.7.0",
    "resolved": "https://registry.npmjs.org/node-forge/-/node-forge-1.7.0.tgz",
    "integrity": "sha512-eE8X2Vwr9PRJiSjqY5fNwHJDOd5YWiCYv9x72Ur0NnK5NtqfMdgoKePqTZLgz59fOwdEzM/a/S9IK83AXN08XQ=="
  },
  "js-yaml@3.15.3": {
    "version": "3.15.3",
    "resolved": "https://registry.npmjs.org/js-yaml/-/js-yaml-3.15.3.tgz",
    "integrity": "sha512-QsPdBRWuIiRWy9ig+QjZEKaDTc89F1q8fvfiT2ZKPEm0iZbIxsL3zeivFQY0qyGNIartbFz2UEm8RGgMU5mVBQ=="
  },
  "js-yaml@4.3.3": {
    "version": "4.3.3",
    "resolved": "https://registry.npmjs.org/js-yaml/-/js-yaml-4.3.3.tgz",
    "integrity": "sha512-Ba8qCsNXxvfnGJyExbqwstn5IFwq8XC2HkzWmJasttDy0B+wDPhZ6CfwcSpSUcgjChic8VBPQG0yumFhofT0rQ=="
  },
  "ua-parser-js@0.7.42": {
    "version": "0.7.42",
    "resolved": "https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-0.7.42.tgz",
    "integrity": "sha512-ul+kFKZWeI3tW5+h4OQdzAOtNh8U8da1AHgoh4BC7u0vPm8dA5RRm1+Wk6Rz0jLXme7E5xgYkJNtOQWj5+szrg=="
  },
  "ua-parser-js@1.0.42": {
    "version": "1.0.42",
    "resolved": "https://registry.npmjs.org/ua-parser-js/-/ua-parser-js-1.0.42.tgz",
    "integrity": "sha512-aJEnHmvqbgJ9BB5LNNApWxdALWqKVLqCJI5hYeDTO63gGhcHbS9dPcn77WoaFE6vkXTX/5P21yuM/G39p3r4Pg=="
  }
}

test('reviewed refresh preserves the exact package and lock graphs', () => {
  for (const scope of ['.', 'apps/coach-mobile', 'apps/parent-mobile']) {
    const prefix = scope === '.' ? '' : `${scope}/`
    const beforePackage = baselineFile(`${prefix}package.json`)
    const before = baselineFile(`${prefix}package-lock.json`)
    const overrides = beforePackage.overrides
    const replaceOverride = (oldKey, oldValue, newKey, newValue) => {
      assert.equal(overrides[oldKey], oldValue)
      delete overrides[oldKey]
      overrides[newKey] = newValue
    }
    replaceOverride(scope === '.' ? 'brace-expansion@>=3.0.0 <5.0.12' : 'brace-expansion@>=5.0.0 <5.0.12', '5.0.12', scope === '.' ? 'brace-expansion@>=3.0.0 <5.1.6' : 'brace-expansion@>=5.0.0 <5.1.6', '5.1.6')
    replaceOverride('js-yaml@>=4.0.0 <4.3.2', '4.3.2', 'js-yaml@>=4.0.0 <4.3.3', '4.3.3')
    for (const [name, oldVersion, version] of [['glob', '15.0.9', '15.0.20'], ['minimatch', '11.0.20', '11.0.31'], ['tar', '8.1.12', '8.2.3'], ['ws@>=8.0.0 <9.0.0', '8.23.1', '8.23.4']]) replaceOverride(name, oldVersion, name, version)
    if (scope !== '.') {
      replaceOverride('js-yaml@>=3.0.0 <3.15.1', '3.15.2', 'js-yaml@>=3.0.0 <3.15.3', '3.15.3')
      for (const [name, oldVersion, version] of [['node-forge', '1.4.5', '1.7.0'], ['ws@>=6.0.0 <7.0.0', '6.2.7', '6.2.9'], ['ws@>=7.0.0 <8.0.0', '7.5.14', '7.5.16']]) replaceOverride(name, oldVersion, name, version)
      assert.equal(overrides['ua-parser-js@>=0.7.0 <1.0.0'], undefined)
      assert.equal(overrides['ua-parser-js@>=1.0.0 <2.0.0'], undefined)
      Object.assign(overrides, { 'ua-parser-js@>=0.7.0 <1.0.0': '0.7.42', 'ua-parser-js@>=1.0.0 <2.0.0': '1.0.42' })
    }
    assert.deepEqual(JSON.parse(fs.readFileSync(`${prefix}package.json`)), beforePackage, `${scope}: package manifest`)
    const updates = {
      'node_modules/@isaacs/nonrecursive-glob-match': ['1.1.9', '@isaacs/nonrecursive-glob-match@1.1.14'],
      'node_modules/brace-expansion': ['5.0.12', 'brace-expansion@5.1.6'],
      'node_modules/glob': ['15.0.9', 'glob@15.0.20'],
      'node_modules/minimatch': ['11.0.20', 'minimatch@11.0.31'],
      'node_modules/path-scurry': ['4.1.4', 'path-scurry@4.1.8'],
      'node_modules/tar': ['8.1.12', 'tar@8.2.3'],
      'node_modules/ws': scope === '.' ? ['8.23.1', 'ws@8.23.4'] : ['7.5.14', 'ws@7.5.16'],
      ...(scope === '.' ? { 'node_modules/js-yaml': ['4.3.2', 'js-yaml@4.3.3'] } : {
        'node_modules/@expo/xcpretty/node_modules/js-yaml': ['4.3.2', 'js-yaml@4.3.3'],
        'node_modules/js-yaml': ['3.15.2', 'js-yaml@3.15.3'],
        'node_modules/node-forge': ['1.4.5', 'node-forge@1.7.0'],
        'node_modules/@react-native/dev-middleware/node_modules/ws': ['6.2.7', 'ws@6.2.9'],
        'node_modules/react-native/node_modules/ws': ['6.2.7', 'ws@6.2.9'],
        'node_modules/expo/node_modules/ws': ['8.23.1', 'ws@8.23.4'],
        'node_modules/ua-parser-js': ['0.7.41', 'ua-parser-js@0.7.42'],
        'node_modules/fbjs/node_modules/ua-parser-js': ['1.0.41', 'ua-parser-js@1.0.42'],
      }),
    }
    for (const [key, [oldVersion, artifact]] of Object.entries(updates)) {
      assert.equal(before.packages[key]?.version, oldVersion, `${scope}: baseline ${key}`)
      Object.assign(before.packages[key], refreshArtifacts[artifact])
    }
    before.packages['node_modules/glob'].dependencies = { minimatch: '^11.0.31', 'path-scurry': '^4.1.8' }
    before.packages['node_modules/minimatch'].dependencies = { '@isaacs/nonrecursive-glob-match': '^1.1.14', 'brace-expansion': '^5.1.6' }
    assert.deepEqual(JSON.parse(fs.readFileSync(`${prefix}package-lock.json`)), before, `${scope}: exact lock graph`)
  }
})
