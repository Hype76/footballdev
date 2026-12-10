import { useEffect, useState } from 'react'
import sleigh from '../assets/club-tv-christmas/sleigh.webp'
import { clubTvChristmasSaveInterval } from '../lib/club-matchday-tv.js'

const SLEIGH_INTERVAL_MS = 20 * 60 * 1000

const presentThrows = [
  { '--gift-x': '90%', '--gift-y': '14%', '--gift-delay': '1.6s', '--gift-drift': '-76px', '--gift-colour': '#d93846', '--gift-ribbon': '#ffe5a4' },
  { '--gift-x': '18%', '--gift-y': '29%', '--gift-delay': '4.3s', '--gift-drift': '-68px', '--gift-colour': '#207654', '--gift-ribbon': '#f9d188' },
  { '--gift-x': '76%', '--gift-y': '25%', '--gift-delay': '7.2s', '--gift-drift': '97px', '--gift-colour': '#e39c30', '--gift-ribbon': '#fff3d5' },
  { '--gift-x': '26%', '--gift-y': '45%', '--gift-delay': '10.4s', '--gift-drift': '-108px', '--gift-colour': '#b82e55', '--gift-ribbon': '#ffdc88' },
  { '--gift-x': '65%', '--gift-y': '38%', '--gift-delay': '13.3s', '--gift-drift': '132px', '--gift-colour': '#286da2', '--gift-ribbon': '#fff2c7' },
]

const flakes = Array.from({ length: 24 }, (_, index) => ({
  '--snow-left': ((index * 31.7) % 100) + '%',
  '--snow-size': (2 + index % 3) + 'px',
  '--snow-delay': -(index * .82) + 's',
  '--snow-time': (6 + index % 6) + 's',
}))

export function SeasonalSnow() {
  return <span className="season-snow" aria-hidden="true">
    {flakes.map((style, index) => <i key={index} style={style} />)}
  </span>
}

export function SeasonSleighFlight({ onFinish }) {
  return <div className="season-sleigh-overlay" aria-hidden="true">
    <div className="season-sleigh-flight" onAnimationEnd={event => {
      if (event.target === event.currentTarget) onFinish()
    }}>
      <img src={sleigh} alt="" draggable={false} />
    </div>
    {presentThrows.map(style => <span className="season-sleigh-present" key={style['--gift-delay']} style={style} />)}
  </div>
}

export function SeasonSleigh() {
  const [flying, setFlying] = useState(false)
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const stopForReducedMotion = () => { if (motion.matches) setFlying(false) }
    const timer = window.setInterval(() => {
      if (!document.hidden && !motion.matches) setFlying(true)
    }, SLEIGH_INTERVAL_MS)
    motion.addEventListener('change', stopForReducedMotion)
    return () => {
      window.clearInterval(timer)
      motion.removeEventListener('change', stopForReducedMotion)
    }
  }, [])
  return flying ? <SeasonSleighFlight onFinish={() => setFlying(false)} /> : null
}

export function SeasonDribble() {
  const [lap, setLap] = useState(() => ({ number: 0, untilSave: clubTvChristmasSaveInterval() }))
  const saved = lap.untilSave === 1

  function startNextLap(event) {
    if (event.target !== event.currentTarget) return
    setLap({ number: lap.number + 1, untilSave: saved ? clubTvChristmasSaveInterval() : lap.untilSave - 1 })
  }

  return <div className="season-footer">
    <p>Merry Christmas <span>from everyone at the club</span></p>
    <div key={lap.number} className="season-pitch" data-outcome={saved ? 'save' : 'goal'} aria-hidden="true">
      <span className="season-reindeer season-reindeer-far"><i /><b /></span>
      <span className="season-reindeer season-reindeer-near"><i /><b /></span>
      <div className="season-run" onAnimationIteration={startNextLap}>
        <div className="season-weave">
          <span className="season-santa" />
          <span className="season-santa-finish" />
          <span className="season-santa-lift" />
          <span className="season-santa-return" />
          <span className="season-santa-tumble" />
          <span className="season-santa-sprint" />
          {saved ? <span className="season-santa-cry"><i /><b /></span> : null}
          <span className="season-ball-touch"><i className="season-ball" /></span>
        </div>
      </div>
      <span className="season-net" />
      <span className="season-elf" />
      <span className="season-shot"><i className="season-ball" /></span>
      <span className="season-goal-call">{saved ? 'SAVED!' : 'GOAL!'}</span>
    </div>
  </div>
}
