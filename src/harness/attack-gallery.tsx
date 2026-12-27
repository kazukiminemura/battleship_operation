import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { muzzleReady } from '../game/rendering/muzzle-art'
import { flightReady } from '../game/rendering/flight-art'
import { impactReady } from '../game/rendering/impact-art'
import { groundReady } from '../game/rendering/ground-art'
import { drawSinkingHull, sinkingReady } from '../game/rendering/sinking-hull'
import { drawSinking, sinkingTicks, wreckTicks } from '../game/rendering/sinking'
import { drawWaterImpact, waterReady } from '../game/rendering/water-impact'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { blastReady } from '../game/rendering/blast-art'
import { attackCatalog, type Attack } from '../game/data/attack-catalog'
import { effectName, paintAttack, phases, targetReady } from './attack-preview'
import './attack-gallery.css'

const groups = [...new Set(attackCatalog.map(a => a.group))]
const effects = [...new Set(attackCatalog.map(effectName))]
// Lead with a cross-section of effects before the long list of calibre variants.
const examples = effects.map(effect => attackCatalog.find(a => effectName(a) === effect)!)
const ordered = [...examples, ...attackCatalog.filter(a => !examples.includes(a))]
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replaceAll(' ', '')

function Strip({ attack, playing }: { attack: Attack; playing: boolean }) {
  const strip = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const canvases = strip.current!.querySelectorAll('canvas')
    let frame = 0
    function draw(now?: number) {
      canvases.forEach((canvas, i) => paintAttack(canvas.getContext('2d')!, attack, phases[i]!,
        now === undefined ? undefined : (now - started) % 1800 / 1800))
      if (playing) frame = requestAnimationFrame(draw)
    }
    const started = performance.now()
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry?.isIntersecting) {
        canvases.forEach(canvas => { canvas.width = 220; canvas.height = 106 })
        draw(playing ? performance.now() : undefined)
      } else {
        canvases.forEach(canvas => { canvas.width = 0 })
      }
    }, { rootMargin: '160px' })
    observer.observe(strip.current!)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [attack, playing])
  return <span className="strip" ref={strip}>{phases.map(phase =>
    <span key={phase}><small>{phase}</small><canvas aria-label={phase} width="0" height="106" /></span>
  )}</span>
}

function SinkingPreview({ playing, toggle }: { playing: boolean; toggle: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    let frame = 0
    const start = performance.now()
    function draw(now: number) {
      // Hold the intact ship briefly before the first magazine ignites.
      const age = playing ? Math.floor((now - start) * TICKS_PER_SECOND / 1000) % (wreckTicks + 13) - 13 : 13
      ctx.clearRect(0, 0, 760, 186)
      drawWaterImpact(ctx, 160, 127, 43, (age + 3) / 40, 2)
      drawWaterImpact(ctx, 609, 104, 39, (age - 4) / 40, 16, 'fan')
      drawSinkingHull(ctx, 380, 121, 284, Math.max(0, age) / sinkingTicks)
      drawSinking(ctx, 380, 121, 280, -50, 132, age, 7)
      if (playing) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [playing])
  return <button className="sinking" aria-pressed={playing} onClick={toggle}>
    <span className="identity"><strong>着水と撃沈</strong>
      <span className="meta">水柱・誘爆・船体の沈下</span>
      <span className="action">{playing ? 'Ⅱ　停止' : '▶　再生'}</span>
    </span>
    <canvas ref={ref} width="760" height="186" aria-label="戦艦の撃沈演出" />
  </button>
}

function Gallery() {
  const [group, setGroup] = useState('')
  const [effect, setEffect] = useState('')
  const [query, setQuery] = useState('')
  const [playing, setPlaying] = useState('')
  const filtered = ordered.filter(a => (!group || a.group === group) && (!effect || effectName(a) === effect)
    && normalize(a.name + a.group + a.id + effectName(a)).includes(normalize(query)))
  function reset() {
    setPlaying('')
    window.scrollTo(0, 0)
  }
  return <>
    <header>
      <div className="wordmark">BATTLESHIP OPERATION　/　VFX</div>
      <h1>攻撃エフェクト一覧</h1>
      <p>兵装を選ぶと、各場面を同時にリピート再生します。比較用に倍率と再生時間を調整しています。</p>
    </header>
    <SinkingPreview playing={playing === 'sinking'} toggle={() => setPlaying(playing === 'sinking' ? '' : 'sinking')} />
    <section aria-label="絞り込み">
      <div className="filters">
        <input type="search" placeholder="兵装名・口径・IDで検索" aria-label="兵装を検索" value={query}
          onChange={e => { reset(); setQuery(e.target.value) }} />
        <select aria-label="兵装の種類" value={group} onChange={e => { reset(); setGroup(e.target.value) }}>
          <option value="">全{groups.length}種類</option>
          {groups.map(g => <option key={g}>{g}</option>)}
        </select>
        <select aria-label="飛翔エフェクト" value={effect} onChange={e => { reset(); setEffect(e.target.value) }}>
          <option value="">全エフェクト</option>
          {effects.map(e => <option key={e}>{e}</option>)}
        </select>
        <button onClick={() => { reset(); setQuery(''); setGroup(''); setEffect('') }}>クリア</button>
        <output>{filtered.length} / {ordered.length} 件</output>
      </div>
      <div className="columns"><span>兵装名 ／ 種類</span>{phases.map(p => <span key={p}>{p}</span>)}</div>
    </section>
    {!filtered.length && <p>該当する兵装がありません。絞り込みをクリアしてください。</p>}
    {filtered.map(attack => {
      const active = playing === attack.id
      return <button key={attack.id} className="row" aria-pressed={active} title={attack.id}
        onClick={() => setPlaying(active ? '' : attack.id)}>
        <span className="identity">
          <span className="meta">{attack.group}　／　{effectName(attack)}</span>
          <strong>{attack.name}</strong>
          <span className="action">{active ? 'Ⅱ　停止' : '▶　再生'}</span>
        </span>
        <Strip attack={attack} playing={active} />
      </button>
    })}
  </>
}

// The blast sprite must be available before painting the static comparison frames.
void Promise.allSettled([blastReady, muzzleReady, flightReady, impactReady, targetReady, waterReady, sinkingReady, groundReady]).then(() => {
  createRoot(document.getElementById('effects')!).render(<Gallery />)
})
