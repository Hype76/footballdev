// Select the film for the device. A narrow window, rotation or fullscreen
// can change the layout, but must never replace the film during playback.
export function tutorialCut(device = globalThis.navigator, screen = globalThis.screen) {
  const ua = device?.userAgent || ''
  if (device?.userAgentData?.mobile || /iPhone|iPod|Windows Phone|Android.*Mobile|Opera Mini|Mobi.*Firefox/i.test(ua)) return 'phone'
  if (/iPad|Tablet|Android|Macintosh|Windows NT|X11/.test(ua) && !/Mobile/.test(ua)) return 'wide'
  const shortSide = Math.min(screen?.width, screen?.height)
  return device?.maxTouchPoints > 0 && shortSide > 0 && shortSide <= 600 ? 'phone' : 'wide'
}
