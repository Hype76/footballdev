export function formatTime(seconds) {
  const time = Math.floor(seconds)
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')
}
