import { APP_DOWNLOAD_LINKS } from '../../../src/lib/app-download-links.js'
import { FOOTBALL_PLAYER_ORIGIN } from '../../../src/lib/email-branding.js'
import { MATCHDAY_GUIDE_PATH, matchdayGuideLinks } from '../../../src/lib/matchday-guide.js'

const guide = FOOTBALL_PLAYER_ORIGIN + MATCHDAY_GUIDE_PATH
// Public artwork only. Playback always goes through the signed-in guide.
const cover = 'https://hvapkizujvsahvgspser.supabase.co/storage/v1/object/public/fp-tutorials/v1/email/matchday-guide-333bc7777cc8219b.jpg'
const app = APP_DOWNLOAD_LINKS.coach
const subject = 'Set up your free Matchday team'
const preheader = 'Add players, invite parents and share a fixture. Watch the full guide or jump straight to a chapter.'
const chapterUrl = key => guide + '?chapter=' + key
const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"'

export function buildFreeMatchdayEmail() {
  const chapters = matchdayGuideLinks.map(({ key, label }, index) => `
    <tr><td style="border-top:1px solid #dee5e4">
      <a href="${chapterUrl(key)}" style="display:block;padding:17px 0 17px 35px;text-indent:-35px;text-decoration:none;color:#101c22;font-size:16px;font-weight:700;line-height:23px">
        <span style="float:right;text-indent:0;color:#28623f;font-size:20px" aria-hidden="true">&#8594;</span>
        <span style="display:inline-block;width:35px;text-indent:0;font-size:13px;font-weight:bold;color:#417455;vertical-align:1px" aria-hidden="true">0${index + 1}</span>${label}
      </a>
    </td></tr>`).join('')
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${subject}</title>
  <style>
    body,table,td,a{font-family:Arial,Helvetica,sans-serif}
    img{border:0;display:block;outline:none;text-decoration:none;height:auto}
    table{border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt}
    @media only screen and (max-width:520px){
      .outer{padding:0!important}
      .wrap{border-radius:0!important}
      .inset{padding-left:22px!important;padding-right:22px!important}
      .headline{font-size:31px!important;line-height:35px!important}
      .cta{width:100%!important}
    }
    @media only screen and (max-width:355px){
      .headline{font-size:27px!important;line-height:32px!important}
    }
  </style>
</head>
<body bgcolor="#edf1f2" style="margin:0;padding:0;background-color:#edf1f2;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preheader}</div>
  <table ${table} width="100%" bgcolor="#edf1f2"><tr><td class="outer" align="center" style="padding:32px 12px">
    <!--[if mso]><table role="presentation" width="620" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
    <table ${table} class="wrap" width="100%" bgcolor="#ffffff" style="max-width:620px;background-color:#ffffff;border-radius:20px;overflow:hidden">
      <tr><td bgcolor="#0b1014" style="font-size:0;line-height:0">
        <a href="${guide}" style="display:block;color:#ffffff;font-size:20px;line-height:28px">
          <img src="${cover}" width="620" style="width:100%;max-width:620px;height:auto;display:block;border:0" alt="Football Player | Watch the free Matchday setup guide">
        </a>
      </td></tr>
      <tr><td class="inset" align="left" bgcolor="#0b1014" style="padding:28px 40px 36px;font-family:Arial,Helvetica,sans-serif;background-color:#0b1014;color:#ffffff">
        <p style="margin:0 0 12px;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:1.6px;color:#c2ff35">COACH GUIDE &nbsp; / &nbsp; UNDER 5 MINUTES</p>
        <h1 class="headline" style="margin:0;font-weight:700;font-size:38px;line-height:43px;letter-spacing:-1.2px;color:#ffffff">Get ready for kick&#8209;off.</h1>
        <p style="margin:14px 0 24px;font-size:17px;line-height:26px;color:#d2dce0">See how to add your squad, invite parents and share a fixture with your team on the free Matchday plan.</p>
        <table ${table} class="cta"><tr>
          <td align="center" bgcolor="#c2ff35" style="background-color:#c2ff35;border-radius:28px;mso-padding-alt:16px 26px">
            <a href="${guide}" style="display:block;padding:16px 22px;font-family:Arial,Helvetica,sans-serif;color:#0b1014;font-size:17px;line-height:21px;font-weight:bold;text-decoration:none">
              <span aria-hidden="true" style="font-size:14px">&#9654;</span>&nbsp; Watch the setup guide
            </a>
          </td>
        </tr></table>
        <p style="margin:16px 0 0;color:#bbc7cb;font-size:14px;line-height:21px">Sign in with your Coach account to watch on your phone or computer. English captions are available.</p>
      </td></tr>
      <tr><td class="inset" align="left" style="padding:31px 40px 23px;font-family:Arial,Helvetica,sans-serif">
        <h2 style="margin:0 0 16px;color:#101c22;font-size:23px;line-height:29px;letter-spacing:-0.6px">Jump to a chapter</h2>
        <table ${table} width="100%">${chapters}</table>
      </td></tr>
      <tr><td class="inset" align="center" bgcolor="#e5edeb" style="padding:26px 40px 28px;font-family:Arial,Helvetica,sans-serif;background-color:#e5edeb;color:#101c22">
        <h2 style="margin:0 0 17px;font-size:18px;line-height:23px;color:#101c22">Get the Coach app</h2>
        <table ${table} width="100%" style="max-width:300px;table-layout:fixed"><tr>
          <td width="50%" align="right" valign="middle" style="padding-right:6px"><a href="${app.apple}"><img width="132" style="width:100%;max-width:132px;height:auto;border:0;display:block" src="${FOOTBALL_PLAYER_ORIGIN}/email-apps/app-store-badge.png" alt="Download for iPhone"></a></td>
          <td width="50%" align="left" valign="middle" style="padding-left:6px"><a href="${app.android}"><img width="132" style="width:100%;max-width:132px;height:auto;border:0;display:block" src="${FOOTBALL_PLAYER_ORIGIN}/email-apps/google-play-badge.png" alt="Download for Android"></a></td>
        </tr></table>
        <p style="margin:20px 0 0;font-size:14px;line-height:20px"><a href="${app.web}" style="color:#164b37;font-weight:bold">Sign in on the website</a></p>
      </td></tr>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
    <p style="margin:20px 18px;color:#546469;font-size:12px;line-height:18px">Football Player &nbsp; / &nbsp; Free Matchday coach guide</p>
  </td></tr></table>
</body>
</html>`
  const text = [
    'FOOTBALL PLAYER  /  FREE MATCHDAY', subject, '', preheader,
    'Watch the setup guide in under five minutes with English captions.', guide,
    'Sign in with your Coach account to watch on your phone or computer.', '',
    'Jump to a chapter', ...matchdayGuideLinks.map(({ key, label }) => label + '\n' + chapterUrl(key)), '',
    app.name, 'iPhone ' + app.apple, 'Android ' + app.android, 'Sign in on the website ' + app.web,
  ].join('\n')
  return { subject, html, text }
}
