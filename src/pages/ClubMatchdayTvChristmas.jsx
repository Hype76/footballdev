import { useEffect, useRef, useState } from 'react'
import sleigh from '../assets/club-tv-christmas/sleigh.webp'
import { clubTvChristmasSaveInterval } from '../lib/club-matchday-tv.js'

const SLEIGH_INTERVAL_MS = 20 * 60 * 1000

const presentThrows = [
  { time: 1.55, drift: '-76px', colour: '#d93846', ribbon: '#ffe5a4' },
  { time: 3.65, drift: '-68px', colour: '#207654', ribbon: '#f9d188' },
  { time: 6.55, drift: '97px', colour: '#e39c30', ribbon: '#fff3d5' },
  { time: 9.65, drift: '-108px', colour: '#b82e55', ribbon: '#ffdc88' },
  { time: 12.65, drift: '132px', colour: '#286da2', ribbon: '#fff2c7' },
]

const sleighLegs = [
  { pivot: [105, 263], delay: 0, points: [[10,334],[10,241],[61,231],[80,245],[105,247],[115,256],[135,269],[125,291],[101,306],[51,339]] },
  { pivot: [222, 288], delay: -.25, points: [[190,283],[211,268],[233,279],[264,292],[287,305],[327,344],[322,372],[274,374],[245,356],[219,324],[192,309]] },
  { pivot: [391, 319], delay: -.11, points: [[327,314],[345,302],[365,303],[393,312],[425,322],[441,339],[406,359],[416,396],[377,407],[327,373]] },
  { pivot: [498, 329], delay: -.36, points: [[477,321],[497,309],[527,324],[552,335],[576,357],[605,378],[605,432],[548,427],[517,403],[493,370],[473,345]] },
  { pivot: [654, 347], delay: -.22, points: [[605,349],[627,337],[648,333],[676,341],[699,356],[717,366],[695,386],[690,416],[652,417],[606,399]] },
  { pivot: [782, 355], delay: -.47, points: [[760,352],[784,342],[816,354],[846,360],[861,376],[904,400],[906,442],[842,447],[805,430],[780,395],[762,371]] },
]
const santaArm = [[989,108],[1027,88],[1064,93],[1079,116],[1090,146],[1091,171],[1106,191],[1093,216],[1067,213],[1046,191],[1014,162],[989,139]]
const originalGift = [[895,0],[1104,0],[1100,79],[1086,108],[1071,110],[1056,96],[1021,90],[998,115],[930,116],[897,96]]
const heldGift = [[905,22],[939,8],[978,5],[1000,28],[1008,73],[983,97],[936,113],[908,94]]
const frame = [[0,0],[1440,0],[1440,480],[0,480],[0,0]]

const imagePoint = ([x, y]) => `${x / 14.4}% ${y / 4.8}%`
const clipLayer = points => `polygon(${points.map(imagePoint).join(', ')})`
const sleighBody = `polygon(evenodd, ${[
  ...frame,
  ...[santaArm, originalGift, ...sleighLegs.map(leg => leg.points)].flatMap(points => [...points, points[0], frame[0]]),
].map(imagePoint).join(', ')})`
const throwDelays = presentThrows.map(({ time }) => `${(time - .4).toFixed(2)}s`).join(', ')

function SleighArt({ releasePoint }) {
  return <div className="season-sleigh-art" style={{ '--sleigh-art': `url("${sleigh}")`, '--sleigh-throw-delays': throwDelays }}>
    {sleighLegs.map(({ pivot, delay, points }) =>
      <span key={pivot[0]} className="season-sleigh-leg" style={{ clipPath: clipLayer(points), transformOrigin: imagePoint(pivot), animationDelay: `${delay}s` }} />
    )}
    <img className="season-sleigh-body" src={sleigh} alt="" draggable={false} style={{ clipPath: sleighBody }} />
    <div className="season-sleigh-arm" style={{ transformOrigin: imagePoint([1089, 193]) }}>
      <span className="season-sleigh-arm-art" style={{ clipPath: clipLayer(santaArm) }} />
      <span className="season-sleigh-held-gift" style={{ clipPath: clipLayer(heldGift) }} />
      <span ref={releasePoint} className="season-sleigh-release" />
    </div>
  </div>
}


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
  const releasePoint = useRef(null)
  function releasePresent(event) {
    if (event.target !== event.currentTarget || !releasePoint.current) return
    const present = event.currentTarget
    const hand = releasePoint.current.getBoundingClientRect()
    const overlay = present.parentElement.getBoundingClientRect()
    present.style.setProperty('--gift-x', `${hand.x - overlay.x}px`)
    present.style.setProperty('--gift-y', `${hand.y - overlay.y}px`)
  }

  return <div className="season-sleigh-overlay" aria-hidden="true">
    <div className="season-sleigh-flight" onAnimationEnd={event => {
      if (event.target === event.currentTarget) onFinish()
    }}>
      <SleighArt releasePoint={releasePoint} />
    </div>
    {presentThrows.map(({ time, drift, colour, ribbon }) =>
      <span key={time} className="season-sleigh-present" onAnimationStart={releasePresent}
        style={{ '--gift-delay': `${time}s`, '--gift-drift': drift, '--gift-colour': colour, '--gift-ribbon': ribbon }} />
    )}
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
