import passage from '../../assets/campaign/passage.png'
import harbor from '../../assets/campaign/harbor.png'
import home from '../../assets/campaign/home.png'
import flagship from '../../assets/campaign/flagship.png'
import screen from '../../assets/campaign/screen.png'
import rescue from '../../assets/campaign/rescue.png'

const views = [[passage], [harbor, home], [flagship, screen], [passage], [rescue], [home, harbor]]

export function movieFleet(phase: number) {
  return views[phase - 1]!.map(url => {
    const image = new Image()
    image.src = url
    return image
  })
}

// Original campaign backgrounds. All motion is sampled from the movie clock.
type Ink = string | CanvasGradient
const horizons = [
  // zenith, haze, horizon, ocean, glint, light source x/y
  ['#040e23', '#18557a', '#7cc3ce', '#041428', '#b1edff', 1080, 202],
  ['#335478', '#ea9180', '#ffe2ad', '#112c43', '#fff2b1', 620, 344],
  ['#241f39', '#c74133', '#ffbf60', '#1e1424', '#ffdb75', 940, 369],
  ['#0b1630', '#1f5c6b', '#70b6aa', '#02132a', '#69ffe4', 470, 254],
  ['#071020', '#273949', '#8ba1a5', '#030f20', '#ccdcea', 1080, 306],
  ['#275786', '#ed9b54', '#ffde83', '#153349', '#fff9c8', 1180, 312],
] as const

const { sin, cos, PI } = Math
const noise = (i: number) => Math.abs(sin(i * 117.37 + 37) * 21680.1) % 1

export function drawMovieSea(ctx: CanvasRenderingContext2D, phase: number, seconds: number, fleet: HTMLImageElement[]): void {
  const [top, haze, rim, ocean, glint, sun, altitude] = horizons[phase - 1] ?? horizons[0]
  const t = seconds
  const storm = phase === 5
  const night = phase === 1 || phase === 4 || storm
  const shadow = night ? '#051022' : '#111b2b'
  const box = (color: Ink, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function shape(color: Ink, ...points: number[]) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!)
    ctx.closePath()
    ctx.fill()
  }
  function disc(color: Ink, x: number, y: number, radius: number) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, PI * 2)
    ctx.fill()
  }
  function glow(color: string, x: number, y: number, r: number) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, r)
    light.addColorStop(0, color)
    light.addColorStop(1, color.slice(0, 7) + '00')
    box(light, x - r, y - r, 2 * r, 2 * r)
  }
  ctx.save()
  const sky = ctx.createLinearGradient(0, 0, 0, 420)
  sky.addColorStop(0, top)
  sky.addColorStop(.68, haze)
  sky.addColorStop(1, rim)
  box(sky, 0, 0, 1600, 421)
  if (night && !storm) {
    for (let i = 0; i < 180; i++) {
      box('#deffffba', noise(i) * 1600, noise(i + 200) * 292, 1.6, 1.2 + sin(t * 2 + i))
    }
  }
  glow(glint + '68', sun, altitude, 340)
  if (!storm) {
    glow(glint + 'a0', sun, altitude, 108)
    disc('#ffffe1', sun, altitude, night ? 29 : 56)
  }

  // Wind-sheared clouds and breaks in the cloud cover.
  for (let i = 0; i < 54; i++) {
    const x = ((noise(i + 301) * 2400 + (storm ? 65 : 9) * t) % 2400) - 600
    const y = 32 + noise(i + 402) * 350
    const w = 420 * noise(i + 900) + 90
    const h = (385 - y) * (storm ? .26 : .095) * noise(i + 502)
    shape(storm ? '#08131f60' : top + '38', x, y, x + w * .28, y - h * .4, x + w * .31, y - h,
      x + w * .72, y - h * .55, x + w, y + 1, x + w * .58, y + h * .2)
    box(rim + '53', x + w * .1, y + h * .23, w * .48, 1.4)
  }
  for (let i = 0; i < 5; i++) {
    const x = sun + (i - 2) * 142 + sin(t * .22 + i) * 20
    shape(glint + '0c', sun, altitude - 55, x, 420, x + 90, 420)
  }

  // Successive shores leave an open shipping lane between the islands.
  for (let layer = 0; layer < 3; layer++) {
    const y = 419 + layer * 4
    const drift = t * (layer + 1) * 3
    const gap = phase === 3 ? 930 : 800
    const contour = [-10, y]
    for (let x = -10; x <= 1610; x += 10) {
      const u = x + drift + layer * 920 + phase * 270
      const height = Math.max(0, Math.abs(x - gap) / 670 - layer * .28)
      const ridge = 118 + 48 * sin(u * .014) + 28 * cos(u * .028) + 9 * sin(u * .081) + 5 * sin(u * .26)
      contour.push(x, y - height * ridge)
    }
    shape([top + '49', top + '94', shadow + 'de'][layer]!, ...contour, 1610, y)
  }

  const sea = ctx.createLinearGradient(0, 420, 0, 900)
  sea.addColorStop(0, haze)
  sea.addColorStop(.37, ocean)
  sea.addColorStop(1, shadow)
  box(sea, 0, 420, 1600, 480)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 420, 1600, 480)
  ctx.clip()
  ctx.translate(sun, 420)
  ctx.scale(.53, 1)
  glow(glint + 'aa', 0, 0, 364)
  ctx.restore()
  for (let i = 0; i < 1200; i++) {
    const depth = noise(i + 1301)
    const wave = sin(t * 1.85 + i)
    const x = noise(i + 4) * 1720 - 60 + 11 * wave
    const y = 420 + depth * depth * 474 + depth * wave * 4
    const w = 9 + depth * 102 * noise(i + 3301)
    const color = Math.abs(x - sun) < 55 + depth * 186 && wave > -.2
      ? glint + 'a0' : i % 3 ? shadow + '65' : rim + '43'
    shape(color, x - w, y, x + w * .28, y - 1 - depth * 2, x + w, y, x, y + depth * 4)
  }

  function ship(cx: number, cy: number, size: number, speed: number, distant = false) {
    const hull = fleet[distant ? 1 : 0]!
    if (!hull.naturalWidth) return
    ctx.save()
    const x = cx + speed * t
    const y = cy + (storm ? 9 : 2) * sin(t * 1.75 + cx) * size
    ctx.translate(x, y)
    ctx.scale(speed < 0 ? -size : size, size)
    const slope = (phase === 2 && !distant) || (phase === 3 && distant) || (phase === 6 && distant) ? -.12 : .10
    if (speed) {
      ctx.save()
      ctx.transform(1, slope, 0, 1, 0, 0)
      shape('#d8ffff5c', -490, 24, -80, -5, 131, -4, 80, 6, -290, 16)
      for (let i = 0; i < 56; i++) {
        const age = (noise(i) + t * .27) % 1
        box('#def6ff88', 123 - age * 521, 2 + noise(i + 77) * age * 20, 28 * (1 - age), 1.8)
      }
      ctx.restore()
    }
    ctx.rotate((storm ? .046 : .008) * sin(t * 1.75 + cx + 1))
    // Break up the reflected decks in the moving surface beneath the waterline.
    ctx.save()
    ctx.globalAlpha *= .22
    ctx.transform(1, 2 * slope, 0, -1, 0, 0)
    for (let i = 0; i < 30; i++) {
      const ripple = (2 + i * .34) * sin(t * 2 + i * 1.7)
      ctx.drawImage(hull, 0, 480 - i * 16, 1024, 13, -170 + ripple, 32 - (i + 1) * 5.33, 340, 4)
    }
    ctx.restore()
    if (distant) ctx.globalAlpha *= .82
    ctx.drawImage(hull, -170, -127.5, 340, 170)
    for (let i = 0; i < 38; i++) {
      const x = noise(i + 82) * 268 - 136
      box('#d5f3ff67', x, x * slope + 8 + sin(i + 2 * t) * 3, 7 + noise(i) * 20, 1)
    }
    ctx.restore()
  }

  function lighthouse(x: number, direction: number) {
    ctx.save()
    ctx.translate(x, 490)
    ctx.scale(direction, 1)
    shape(shadow, -600, -120, -122, -68, -77, -55, 40, -43, 81, -23, 140, -16, 174, 2, -600, 45)
    shape('#bac3bd', -15, -42, -8, -150, 8, -150, 16, -42)
    shape('#455362', -15, -42, -8, -150, 0, -150, -2, -42)
    box('#a4493b', -11, -111, 22, 19)
    box(shadow, -17, -154, 34, 7)
    box('#ffefc1', -8, -171, 16, 17)
    shape(shadow, -14, -171, 0, -185, 14, -171)
    const beam = ctx.createLinearGradient(0, 0, 1050, 0)
    beam.addColorStop(0, '#ffebb689')
    beam.addColorStop(1, '#ffefbd00')
    const sweep = 42 + sin(t * 1.02) * 132
    shape(beam, 0, -163, 1050, sweep - 232, 1050, sweep - 88)
    glow('#fff3a9cc', 0, -163, 42 + sin(t * 1.02) * 16)
    ctx.restore()
  }

  switch (phase) {
    case 1:
      lighthouse(287 - t * 3, 1)
      ctx.save()
      ctx.globalAlpha *= Math.min(1, Math.max(0, (10 - t) / 4))
      ship(626, 561, 1.58, 43)
      ctx.restore()
      break
    case 2:
      ship(332, 474, .61, 0)
      ship(806, 503, .85, 0, true)
      ship(1197, 610, 1.64, 0)
      break
    case 3:
      for (let i = 0; i < 5; i++) ship(275 + i * 285, 464, .45, -12, true)
      ship(1170, 619, 2.42, -43)
      break
    case 4:
      ship(347, 485, .72, 17)
      for (let i = 0; i < 54; i++) {
        const d = i / 54
        const pulse = Math.max(0, cos(i * .37 - 4 * t))
        glow('#38ffe856', 1030 - d * 504 + sin(d * 8) * 130, 435 + d * d * 445, (6 + d * 32) * (1 + pulse))
      }
      break
    case 5: {
      ship(282, 535, 1.55, 26)
      const y = 564 + 8 * sin(t * 2)
      shape(shadow, 909, y - 23, 998, y - 23, 981, y, 922, y)
      box(shadow, 951, y - 61, 4, 40)
      const pulse = Math.max(0, sin(t * 4))
      glow('#ff4724', 953, y - 62, 24 + 88 * pulse)
      disc('#fff2bf', 953, y - 62, 6)
      for (let i = 0; i < 600; i++) {
        const x = (noise(i) * 1720 + 440 * t) % 1720 - 60
        const r = (noise(i + 802) * 1000 + 960 * t) % 1000 - 50
        shape('#bce3ff58', x, r, x + 12, r + 27, x + 10, r + 27)
      }
      break
    }
    case 6:
      for (let i = 0; i < 5; i++) ship(160 + i * 247, 449 + 15 * i, .36 + .08 * i, 14, true)
      lighthouse(1420 - t * 3, -1)
      ship(290, 631, 1.8, 46)
      break
  }
  if (!night && phase !== 3) {
    for (let i = 0; i < 9; i++) {
      const x = 530 + noise(i) * 550 - t * 30
      const y = 146 + noise(i + 20) * 132 + 8 * sin(t + i)
      const wing = 6 * sin(t * 4 + i)
      shape(shadow, x - 14, y + wing, x, y, x + 14, y + wing, x, y + 3)
    }
  }
  ctx.restore()
}
