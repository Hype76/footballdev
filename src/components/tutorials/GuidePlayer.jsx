import { useEffect, useRef, useState } from 'react'
import { formatTime } from './guide-time.js'
import './guides.css'

export function GuidePlayer({ title, cut, details, media, onRetry, initialChapter }) {
  const { steps, seconds } = details
  const start = initialChapter ? Math.max(0, steps.findIndex(([, label]) => label === initialChapter)) : 0
  const video = useRef(null)
  const pendingSeek = useRef(start ? steps[start][0] : null)
  const chapters = useRef(null)
  const [position, setPosition] = useState(start)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const list = chapters.current
    const active = list?.children[position]
    if (!active || list.scrollHeight <= list.clientHeight) return
    const top = active.offsetTop
    if (top < list.scrollTop || top + active.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 2)
    }
  }, [position])

  function seek(index) {
    const player = video.current
    const time = steps[index][0]
    if (player.readyState) player.currentTime = time
    else pendingSeek.current = time
    setPosition(index)
    // Keep play within the tap so iOS can start audio, even before metadata arrives.
    player.play().catch(() => { if (player.error) setFailed(true) })
    const bounds = player.getBoundingClientRect()
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) player.scrollIntoView({ block: 'center' })
  }

  function syncPosition(event) {
    const time = event.currentTarget.currentTime
    if (pendingSeek.current === null) setPosition(Math.max(0, steps.findLastIndex(([start]) => start <= time + 0.025)))
  }

  return <div className="fp-playback" data-format={cut}>
    <div className="fp-film">
      <video
        ref={video}
        controls playsInline crossOrigin="anonymous" preload="none"
        aria-label={title} poster={media.poster} src={media.video}
        onLoadedMetadata={event => {
          if (pendingSeek.current !== null) event.currentTarget.currentTime = pendingSeek.current
          pendingSeek.current = null
        }}
        onError={() => setFailed(true)}
        onTimeUpdate={syncPosition}
      >
        <track kind="captions" srcLang="en" label="English" src={media.captions} />
      </video>
      {failed && <div className="fp-video-error" role="alert">
        This video couldn’t load.
        <button type="button" onClick={() => {
          setFailed(false)
          if (onRetry) onRetry()
          else video.current.load()
        }}>Try again</button>
      </div>}
      <div className="fp-film-info">
        <span>{initialChapter ? steps[position][1] : details.surface}</span>
        <span>English captions <span aria-hidden="true">·</span> {formatTime(seconds)}</span>
      </div>
    </div>
    <section className="fp-chapters" aria-label="Video chapters">
      <h2>Chapters</h2>
      <ol ref={chapters}>
        {steps.map(([time, label], index) => <li key={time}>
          <button type="button" aria-current={position === index ? 'step' : undefined} onClick={() => seek(index)}>
            <span className="fp-clock">{formatTime(time)}</span>
            <span>{label}</span>
          </button>
        </li>)}
      </ol>
    </section>
  </div>
}
