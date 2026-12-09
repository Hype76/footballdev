import { useState } from 'react'
import { clubTvChristmasSaveInterval } from '../lib/club-matchday-tv.js'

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
