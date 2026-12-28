import { loadSpriteSheet } from './canvas-utils'
import smokeUrl from '../../assets/muzzle/chase-smoke.png'
import shellUrl from '../../assets/flight/chase-shells.png'
import waterUrl from '../../assets/water/chase-water.png'
import wakeUrl from '../../assets/water/chase-wake.png'
import ordnanceUrl from '../../assets/flight/chase-ordnance.png'
import energyUrl from '../../assets/energy/chase-energy.png'

let smokeSheet: ReturnType<typeof loadSpriteSheet> | undefined
export function smokeArt() {
  return smokeSheet ??= loadSpriteSheet(smokeUrl)
}

function loadChaseArt() {
  const smoke = smokeArt()
  const shells = loadSpriteSheet(shellUrl)
  const water = loadSpriteSheet(waterUrl)
  const wake = loadSpriteSheet(wakeUrl)
  const ordnance = loadSpriteSheet(ordnanceUrl)
  const energy = loadSpriteSheet(energyUrl)
  return {
    smoke: smoke.image, shells: shells.image, water: water.image,
    wake: wake.image, ordnance: ordnance.image, energy: energy.image,
    ready: Promise.all([smoke.ready, shells.ready, water.ready, wake.ready, ordnance.ready, energy.ready]),
  }
}

// Don't fetch the additional atlases in the port, tactical view or gallery.
let sheets: ReturnType<typeof loadChaseArt> | undefined
export function chaseArt() {
  return sheets ??= loadChaseArt()
}

// Tint once per atlas. Simply reducing opacity turns overlapping plumes
// back to daylight white when several shells land together.
const moonlit = new WeakMap<HTMLImageElement, OffscreenCanvas>()
export function moonlitSheet(sheet: HTMLImageElement) {
  if (typeof OffscreenCanvas === 'undefined') return sheet
  const cached = moonlit.get(sheet)
  if (cached) return cached
  const canvas = new OffscreenCanvas(sheet.naturalWidth, sheet.naturalHeight)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(sheet, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = 'rgba(17, 51, 93, .58)'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  moonlit.set(sheet, canvas)
  return canvas
}
