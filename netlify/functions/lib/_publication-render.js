import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'

const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

// Only typeset the recognised fixture block. Custom edits, restricted reports
// and Quick Match exports can always fall back to their original plain text.
export function socialLayout(text) {
  const parts = escape(text).split('\n\n')
  const index = parts.slice(0,2).findIndex(part => /^[^\n]+\n[^\n]*\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) \d{1,2} [A-Za-z]+ \d{4}[^\n]*$/.test(part))
  if (index < 0 || (index === 1 && parts[0].includes('\n'))) return ''
  const [fixture, details] = parts[index].split('\n')
  const score = fixture.split(/ (\d{1,3})-(\d{1,3}) /)
  if (score.length !== 4 || !score[0] || !score[3]) return ''
  const [home, homeGoals, awayGoals, away] = score
  const paragraph = line => /^((?:Parents’ )?Player of the Match(?: \(joint winners\))?): (.+)$/.test(line)
    ? '<p class="award">' + line + '</p>' : '<p>' + line + '</p>'
  return `<style>
    *{box-sizing:border-box}
    body{margin:0;overflow-wrap:anywhere;background:#f8f9f4;color:#122b26;font:35px/1.3 Arial,sans-serif}
    article{min-height:${text.length < 490 ? 1080 : 1350}px;display:flex;flex-direction:column}
    header{position:relative;isolation:isolate;background:linear-gradient(115deg,#06251e,#0b483c);color:#fff;padding:42px 62px 38px;overflow:hidden}
    header:before,header:after{content:"";position:absolute;z-index:-1;border:3px solid #ffffff10}
    header:before{border-radius:50%;width:490px;height:490px;top:-30px;right:-45px}
    header:after{top:0;bottom:0;right:202px;border-width:0 0 0 3px}
    .brand{display:flex;align-items:center;color:#caff3c;font:bold 23px Arial,sans-serif;letter-spacing:2.5px;margin-bottom:23px}
    .brand b{margin-left:auto;color:#dcece5;font-size:20px;letter-spacing:4px}
    .brand:before{content:"";background:#caff3c;height:24px;width:9px;box-shadow:14px 0 #caff3c,28px 0 #caff3c;transform:skewX(-20deg);margin-right:44px}
    .team{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:24px;align-items:center;font-weight:700;font-size:40px;letter-spacing:-.8px;line-height:1.1;padding:10px 0}
    .team+.team{border-top:2px solid #ffffff35}
    .team strong{color:#caff3c;font:bold 76px/.95 Arial,sans-serif;letter-spacing:-3px}
    .details{color:#dcece5;font-size:27px;margin-top:20px;word-spacing:2px}
    main{flex:1;padding:44px 62px;display:flex;flex-direction:column}
    h1{font:bold 58px/1.04 Arial,sans-serif;letter-spacing:-2px;text-wrap:balance;margin:0 0 12px;color:#0a4237}
    p{white-space:pre-wrap;margin:20px 0 0;text-wrap:pretty}
    p:first-child{margin-top:0}
    .award{border-top:3px solid #b9d1c7;padding-top:22px;font-weight:bold;color:#0b5242}
    .award:last-child{margin-top:auto;position:relative;top:12px}
    @media screen{
      ${text.length < 490 ? 'main{font-size:42px;justify-content:center;padding-block:60px}h1{font-size:72px}.award:last-child{margin-top:32px}' : ''}
    }
    @media print{
      body{font-size:14pt;background:white}
      article{display:block;min-height:0}
      header{padding:20pt 23pt;break-inside:avoid}
      .brand,.brand b{font-size:9pt;letter-spacing:1.4pt}
      .brand{margin-bottom:9pt}
      .brand:before{height:13px;width:5px;box-shadow:8px 0 #caff3c,16px 0 #caff3c;margin-right:28px}
      .team{font-size:17pt;letter-spacing:-.25pt;padding:5pt 0}
      .team strong{font-size:32pt;letter-spacing:-1pt}
      .details{font-size:11pt;margin-top:9pt}
      main{display:block;padding:19pt 0 0}
      h1{font-size:26pt;letter-spacing:-.8pt;break-after:avoid}
      p,.award:last-child{margin-top:10pt;top:0;orphans:3;widows:3}
      .award{padding-top:10pt;break-inside:avoid}
    }
  </style><article><header><div class="brand">FOOTBALL PLAYER <b>MATCH REPORT</b></div>
    <div class="team"><span>${home}</span><strong>${homeGoals}</strong></div>
    <div class="team"><span>${away}</span><strong>${awayGoals}</strong></div>
    <div class="details">${details}</div></header>
    <main>${index === 1 ? '<h1>' + parts[0] + '</h1>' : ''}${parts.slice(index + 1).map(paragraph).join('')}</main></article>`
}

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
    const [title, ...lines] = escape(text).split('\n')
    const layout = socialLayout(text) || (
      '<style>*{box-sizing:border-box}body{margin:0;background:#092f29;color:white;font:36px/1.4 sans-serif;padding:80px;overflow-wrap:anywhere}' +
      'header{border-top:12px solid #d7ff2f;padding-top:26px;color:#d7ff2f;letter-spacing:4px;font:bold 25px sans-serif}' +
      'h1{font:bold 62px/1.1 sans-serif;margin:58px 0 40px}main{white-space:pre-wrap}' +
      '@media print{body{font-size:15pt;background:white;color:#092f29;padding:0}header{color:#116151;font-size:11pt}h1{font-size:25pt;margin:24pt 0}}</style>' +
      '<header>FOOTBALL PLAYER &nbsp; / &nbsp; MATCH REPORT</header><h1>' + title + '</h1><main>' + lines.join('\n').trim() + '</main>')
    await page.setContent('<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' + layout)
    if (format === 'png') return await page.screenshot({ type: 'png', fullPage: true })
    return await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' } })
  } finally {
    await browser.close()
  }
}
