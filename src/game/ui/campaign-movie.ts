import type { CampaignMovie } from '../data/campaign-movies'
import { drawMovieSea, movieFleet } from './movie-sea'
import { drawMovieInsert } from './movie-insert'
import './campaign-movie.css'

const cuts = [0, 4.5, 9.5, 14, 17] as const

/** A modal keeps the underlying port or battle inert until the last cut. */
export function playCampaignMovie(movie: CampaignMovie, onStart: () => void): Promise<void> {
  const { phase, chapter, captions } = movie
  const dialog = document.createElement('dialog')
  dialog.dataset.campaignMovie = String(phase.number)
  dialog.setAttribute('aria-label', phase.name + ' 序幕')
  dialog.innerHTML = `
    <canvas width="1600" height="900" aria-hidden="true"></canvas>
    <header><span></span><button type="button">スキップ</button></header>
    <div aria-live="polite" aria-atomic="true">
      <p></p>
      <section hidden><small></small><strong></strong><span></span></section>
    </div>
    <footer aria-hidden="true"></footer>`
  const ctx = dialog.querySelector('canvas')!.getContext('2d', { alpha: false })
  if (!ctx) return Promise.resolve()
  const caption = dialog.querySelector('p')!
  const title = dialog.querySelector('section')!
  const progress = dialog.querySelector('footer')!
  dialog.querySelector('header span')!.textContent = phase.number === 1
    ? '序章　／　宮古諸島'
    : `第${phase.number - 1}部　→　第${phase.number}部`
  title.querySelector('small')!.textContent = `第 ${phase.number} 部`
  title.querySelector('strong')!.textContent = phase.name
  title.querySelector('span')!.textContent = `第${phase.first}話　${chapter.area}　「${chapter.title}」`
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const fleet = movieFleet(phase.number)
  let frame = 0, elapsed = 0, last = 0, shot = -1

  return new Promise(resolve => {
    function finish() {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', resetClock)
      dialog.close()
      dialog.remove()
      resolve()
    }
    function resetClock() { last = 0 }
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      if (document.hidden || now - last < 1000 / 30 - .5) return
      if (last) elapsed += (now - last) / 1000
      last = now
      if (elapsed >= cuts[4]) return finish()

      const index = elapsed < cuts[1] ? 0 : elapsed < cuts[2] ? 1 : elapsed < cuts[3] ? 2 : 3
      const local = elapsed - cuts[index]!
      const end = cuts[index + 1]! - elapsed
      const changed = shot !== index
      if (changed) {
        shot = index
        caption.textContent = index === 3 ? '' : captions[index]
        title.hidden = index !== 3
        caption.hidden = !title.hidden
      }
      if (reduced && !changed) return
      const time = reduced ? 2.5 : local
      const fade = reduced ? 1 : Math.min(1, local * 3, end * 3)
      ctx.save()
      if (index === 1) {
        drawMovieInsert(ctx, phase.number, time)
      } else {
        const zoom = index === 0 ? 1.06 - time * .012 : 1 + time * .016
        ctx.translate(800 * (1 - zoom), 450 * (1 - zoom))
        ctx.scale(zoom, zoom)
        const seaTime = index === 0 ? time : (index === 3 ? 12.5 : 8) + time
        drawMovieSea(ctx, phase.number, seaTime, fleet)
      }
      ctx.restore()
      ctx.fillStyle = `rgba(1, 7, 13, ${1 - fade * (index === 3 ? .42 : 1)})`
      ctx.fillRect(0, 0, 1600, 900)
      caption.style.opacity = title.style.opacity = String(fade)
      progress.style.transform = `scaleX(${elapsed / cuts[4]})`
    }
    dialog.querySelector('button')!.onclick = finish
    dialog.oncancel = event => { event.preventDefault(); finish() }
    dialog.onkeydown = event => {
      event.stopPropagation()
      if (['Space', 'Enter', 'Escape'].includes(event.code)) {
        event.preventDefault()
        if (!event.repeat) finish()
      }
    }
    document.body.append(dialog)
    dialog.showModal()
    document.addEventListener('visibilitychange', resetClock)
    // Don't start the opening shot until its vessels are decoded. A missing
    // render must never prevent the player from reaching the next screen.
    void Promise.allSettled(fleet.map(image => image.decode())).then(() => {
      if (!dialog.open) return
      onStart()
      frame = requestAnimationFrame(draw)
    })
  })
}
