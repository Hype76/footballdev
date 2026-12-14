import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'

export async function renderPublication(text, format, executablePath) {
  const browser = await puppeteer.launch({
    executablePath: executablePath || await chromium.executablePath(),
    args: executablePath ? [] : [...chromium.args, '--disable-background-networking'],
    headless: true, timeout: 10000,
  })
  try {
    const page = await browser.newPage()
    await page.setJavaScriptEnabled(false)
    await page.setOfflineMode(true)
    await page.setViewport({ width: 1080, height: 1080 })
    const safe = text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    const [title, ...lines] = safe.split('\n')
    await page.setContent('<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
      '<style>*{box-sizing:border-box}body{margin:0;background:#092f29;color:white;font:36px/1.4 sans-serif;padding:80px;overflow-wrap:anywhere}' +
      'header{border-top:12px solid #d7ff2f;padding-top:26px;color:#d7ff2f;letter-spacing:4px;font:bold 25px sans-serif}' +
      'h1{font:bold 62px/1.1 sans-serif;margin:58px 0 40px}main{white-space:pre-wrap}' +
      '@media print{body{font-size:15pt;background:white;color:#092f29;padding:0}header{color:#116151;font-size:11pt}h1{font-size:25pt;margin:24pt 0}}</style>' +
      '<header>FOOTBALL PLAYER &nbsp; / &nbsp; MATCH REPORT</header><h1>' + title + '</h1><main>' + lines.join('\n').trim() + '</main>')
    if (format === 'png') return await page.screenshot({ type: 'png', fullPage: true })
    return await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' } })
  } finally {
    await browser.close()
  }
}
