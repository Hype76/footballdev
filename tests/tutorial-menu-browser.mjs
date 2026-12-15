import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { assertRenderedTextContrast } from './helpers/rendered-text-contrast.mjs'

const root = process.cwd()
const output = path.join(root, 'output/playwright/tutorial-menu')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
try {
  for (const app of ['coach', 'parent']) {
    const result = await build({
      stdin: { resolveDir: root, loader: 'jsx', contents: `
        import { createRoot } from 'react-dom/client'
        import { Linking, View } from 'react-native'
        import { TutorialMenu } from './apps/mobile-core/src/TutorialMenu.js'
        import { createParentMobileTheme } from './apps/mobile-core/src/parentThemeCore.js'
        const root = createRoot(document.getElementById('root'))
        Linking.openURL = async url => {
          if (window.offline) throw new Error('No browser')
          window.opened = url
        }
        window.renderMenu = (role, mode, beta) => {
          const t = createParentMobileTheme({ mode }).tokens
          root.render(<View style={{ minHeight: 600, padding: 16, backgroundColor: t.portalBackground }}>
            <TutorialMenu key={role} role={role} includeBeta={beta} text={t.textPrimary} accent={t.accentText} border={t.border} />
          </View>)
        }
      ` },
      plugins: [{
        name: 'native-icon-placeholder',
        setup(builder) {
          builder.onResolve({ filter: /^@expo\/vector-icons\/MaterialIcons$/ }, () => ({ path: 'icon', namespace: 'glyph' }))
          builder.onLoad({ filter: /.*/, namespace: 'glyph' }, () => ({
            contents: "import {View} from 'react-native'; export default ({size})=><View style={{width:size,height:size}}/>",
            loader: 'jsx', resolveDir: root,
          }))
        },
      }],
      write: false, bundle: true, jsx: 'automatic', loader: { '.js': 'jsx' },
      alias: {
        'react-native': path.join(root, 'apps', app + '-mobile/node_modules/react-native-web'),
        react: path.join(root, 'node_modules/react'),
        'react-dom': path.join(root, 'node_modules/react-dom'),
      },
      define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
    })
    const cases = app === 'coach'
      ? [['coach', 20, '02'], ['club', 4, '29'], ['coach', 22, '02', true]]
      : [['parent', 11, '01'], ['player', 1, '36'], ['fan', 1, '18']]
    for (const [width, mode] of [[320, 'light'], [390, 'dark']]) {
      const page = await browser.newPage({ viewport: { width, height: 780 } })
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      await page.setContent('<style>body {margin:0}</style><div id="root"></div>')
      await page.addScriptTag({ content: result.outputFiles[0].text })
      for (const [role, count, first, beta = false] of cases) {
        await page.evaluate(args => window.renderMenu(...args), [role, mode, beta])
        const menu = page.getByRole('button', { name: 'How To', expanded: false })
        await menu.click()
        const rows = page.getByRole('link')
        await rows.first().waitFor()
        assert.equal(await rows.count(), count)
        assert.equal(await page.getByText(/quick match or tournament/i).count(), beta ? 1 : 0)
        assert.equal(await page.getByText(/social media reports/i).count(), beta ? 1 : 0)
        assert.equal(await page.getByText(/free matchday account/i).count(), 0)
        assert.ok(await rows.evaluateAll(links => links.every(node => node.getBoundingClientRect().height >= 44)))
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await rows.first().click()
        assert.equal(await page.evaluate(() => window.opened), 'https://footballplayer.online/how-to/' + role + (beta ? '-beta' : '') + '/?guide=' + first)
        await assertRenderedTextContrast(page, role + ' tutorials ' + mode)
        await page.screenshot({ path: path.join(output, role + '-' + mode + (beta ? '-beta' : '') + '.png'), fullPage: true })
        await page.evaluate(() => { window.offline = true })
        await rows.first().click()
        await page.getByRole('alert').waitFor()
        await page.evaluate(() => { window.offline = false })
      }
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
  console.log('PASS More menu account switching, 12 audience and theme cases, controlled links, touch targets and browser errors')
} finally { await browser.close() }
