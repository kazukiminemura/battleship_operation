// Original 1600 × 900 campaign inserts. All movement is sampled from the movie clock.
type Context = CanvasRenderingContext2D
type Paint = string | CanvasGradient
const tau = 2 * Math.PI
const clamp = (n: number) => Math.max(0, Math.min(1, n))
function noise(i: number) {
  const n = Math.sin(i * 1234.567) * 43758.5453
  return n - Math.floor(n)
}

function box(c: Context, x: number, y: number, w: number, h: number, paint: Paint, r = 0) {
  c.fillStyle = paint
  if (!r) return c.fillRect(x, y, w, h)
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

function disc(c: Context, x: number, y: number, radius: number, paint: Paint) {
  c.fillStyle = paint
  c.beginPath()
  c.arc(x, y, radius, 0, tau)
  c.fill()
}

function stroke(c: Context, path: Path2D, color: Paint, width: number) {
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke(path)
}

function metal(c: Context, y: number, height: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, y, 0, y + height)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

function glow(c: Context, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  box(c, x - radius, y - radius, radius * 2, radius * 2, g)
}

function label(c: Context, text: string, x: number, y: number, size: number, color: string) {
  c.fillStyle = color
  c.font = 'bold ' + size + 'px "Yu Mincho", serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(text, x, y)
}

function dial(c: Context, x: number, y: number, radius: number, angle: number) {
  c.save()
  c.translate(x, y)
  c.scale(radius / 100, radius / 100)
  disc(c, 3, 12, 108, '#061014')
  disc(c, 0, 0, 104, metal(c, -100, 200, '#ffe8aa', '#72664c', '#d9b570', '#403322'))
  disc(c, 0, 0, 96, '#0a141b')
  c.rotate(angle)
  for (let i = 0; i < 60; i++) {
    c.rotate(tau / 60)
    box(c, -2, -95, 4, 16, '#657071')
  }
  c.rotate(-angle)
  disc(c, 0, 0, 80, metal(c, -80, 160, '#62767b', '#18252a', '#10171b'))
  disc(c, 0, 0, 65, metal(c, -65, 130, '#13222a', '#394448'))
  c.rotate(angle)
  box(c, -4, -78, 8, 34, '#ffe7ad', 3)
  c.restore()
}

function radio(c: Context, t: number, distress: boolean) {
  const beam = distress ? '#ffc46b' : '#7dffcd'
  const pulse = (time: number) => {
    if (!distress) return clamp((2.9 - time) * 8) * (.22 + .78 * Math.sin(time * 5) ** 2)
    const beat = Math.floor(time * 7)
    return [0, 2, 4, 8, 9, 10, 12, 13, 14, 16, 17, 18, 22, 24, 26].includes(beat) ? .8 : .035
  }
  box(c, 0, 0, 1600, 900, '#071519')
  c.translate(800, 405)
  c.rotate(distress ? .06 : -.044)
  c.scale(1 + t * .018, 1 + t * .018)
  box(c, -860, -382, 1720, 800, metal(c, -382, 800, '#83928a', '#404e50', '#1b2f36', '#061218'), 40)
  for (let i = 0; i < 180; i++) box(c, 1700 * noise(i) - 850, noise(i + 81) * 780 - 380, 68, 1, '#ffffff10')
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      box(c, side * 674 - 93, -291 + i * 18, 186, 10, '#829092', 5)
      box(c, side * 674 - 93, -293 + i * 18, 186, 10, '#061318', 5)
    }
    dial(c, side * 674, 45, 110, side * .5 + .65 * Math.sin(t))
    label(c, side === 1 ? '同　調' : '音　量', side * 674, 207, 24, '#e7d4af')
  }
  box(c, -513, -310, 1026, 515, metal(c, -310, 515, '#0a181a', '#b9ad86', '#687370'), 44)
  box(c, -507, -304, 1014, 503, '#091317', 42)
  box(c, -477, -276, 954, 444, distress ? '#251b10' : '#072924', 32)
  glow(c, 0, -45, 450, distress ? '#ff891a26' : '#34ffb626')
  for (let i = -4; i <= 4; i++) {
    box(c, i * 100, -265, 1, 425, beam + '29')
    box(c, -465, i * 45 - 54, 930, 1, beam + '29')
  }
  const trace = new Path2D()
  for (let x = 0; x <= 918; x += 2) {
    const time = t - (918 - x) / 610
    const envelope = time < 0 ? 0 : pulse(time)
    const y = 99 * envelope * (Math.sin(132 * time) + .36 * Math.sin(399 * time))
    trace.lineTo(x - 459, y - 100 + 2 * Math.sin(600 * time))
  }
  stroke(c, trace, beam + '24', 18)
  stroke(c, trace, beam + '44', 8)
  stroke(c, trace, beam, 3)
  const message = distress ? '救難信号' : '入港よし'
  label(c, message.slice(0, 1 + Math.floor(t * 3)), 0, 89, 68, beam)
  for (let y = -260; y < 160; y += 6) box(c, -465, y, 930, 2, '#020b1022')
  label(c, distress ? '玄界灘　　受信機' : '宮古港　　受信機', 0, -343, 26, '#ffedc8')
  box(c, -434, 245, 868, 91, '#070d0f', 8)
  for (let i = 0; i < 80; i++) box(c, -403 + i * 10.2, 260, 3, i % 5 ? 24 : 57, '#d8bb79')
  box(c, 75 + 38 * Math.sin(t), 249, 6, 80, '#fa6842')
  const strength = pulse(t)
  disc(c, 383, -341, 18, '#070c0e')
  disc(c, 383, -341, 12, strength > .1 ? beam : '#422c24')
  glow(c, 383, -341, 76, beam + (strength > .1 ? '80' : '12'))
  if (distress) {
    // Rain streaks on the bridge glass, briefly catching the signal lamp.
    glow(c, -675, -255, 674, '#d2441766')
    glow(c, 702, 145, 607, '#39598a99')
    for (let i = 1; i <= 115; i++) {
      const x = noise(i) * 1620 - 810
      const y = (noise(i * 7) * 960 + t * (18 + noise(i * 3) * 85)) % 960 - 470
      const r = 1.8 + noise(i * 19) * 4
      disc(c, x, y, r, '#05091366')
      disc(c, x, y + r * .42, r * .42, '#f8e0a855')
      box(c, x - r / 2, y - r * 9, r, r * 9, '#ccefff12', r)
    }
  }
}

function timetable(c: Context, t: number) {
  box(c, 0, 0, 1600, 900, '#382719')
  for (let i = 0; i < 245; i++) box(c, 0, noise(i) * 900, 1600, 3, '#0b0c0e33')
  c.translate(790, 415 + 80 * Math.exp(-4 * t))
  c.rotate(-.105 + t * .012)
  box(c, -581, -328, 1240, 960, '#0c0707a0')
  box(c, -607, -361, 1220, 960, metal(c, -360, 800, '#c3a478', '#f3dfaf', '#bc996a'))
  for (let i = 0; i < 1300; i++) box(c, -600 + 1200 * noise(i), 900 * noise(i * 7.2) - 355, 4, 2, '#5636101a')
  const ink = '#283339'
  label(c, '瀬戸内航路　定期船時刻表', 0, -265, 60, ink)
  box(c, -546, -205, 1092, 5, ink)
  const destinations = ['下　関', '別　府', '松　山', '広　島', '高　松', '鳴　門']
  destinations.forEach((port, i) => {
    const y = i * 87 - 151
    label(c, '第 ' + (i + 1) + ' 便', -398, y, 32, ink)
    label(c, port, -97, y, 40, ink)
    label(c, String(7 + i * 2).padStart(2, '0') + '：00', 184, y, 42, ink)
    box(c, -546, y + 44, 1092, 2, ink)
    if (t > .35 + i * .32) {
      label(c, '欠 航', 420, y, 40, '#a82c1e')
      box(c, -528, y - 2, 829, 4, '#972618cc')
    }
  })
  for (const x of [-546, -255, 60, 297, 543]) box(c, x, -205, 3, 534, ink)
  box(c, -607, 2, 1220, 43, metal(c, 2, 43, '#3d24082a', '#fff5d07a', '#fff5d000'))
  if (t > 2.5) {
    c.rotate(-.195)
    const s = 1 + .65 * Math.exp(-29 * (t - 2.5))
    c.scale(s, s)
    box(c, -287, -82, 574, 164, '#e6c792de')
    const path = new Path2D()
    path.rect(-287, -82, 574, 164)
    path.rect(-273, -68, 546, 136)
    stroke(c, path, '#a22618', 8)
    label(c, '全 便 欠 航', 0, 0, 98, '#a22618')
  }
  glow(c, -640 + t * 94, -330, 845, '#fff2b54a')
}

function plot(c: Context, t: number) {
  box(c, 0, 0, 1600, 900, '#07171a')
  c.translate(800, 415)
  c.scale(1 + t * .033, .88 + t * .033)
  c.rotate(-.09 + t * .015)
  glow(c, 0, 0, 820, '#1e797c')
  for (let i = -10; i <= 10; i++) {
    box(c, 98 * i, -620, 1, 1250, '#90decd43')
    box(c, -970, 98 * i, 1940, 1, '#90decd43')
  }
  for (const path of [
    'M-940 -670 L-270 -670 -290 -514 -350 -482 -352 -380 -410 -339 -405 -304 -378 -294 -430 -225 -420 -140 -505 -40 -486 0 -548 36 -570 13 -615 97 -665 124 -733 289 -940 336Z',
    'M940 -650 L525 -650 535 -451 486 -315 436 -292 417 -218 488 -154 490 -114 478 -84 509 -66 568 -106 629 -62 666 61 713 95 743 202 730 244 780 306 940 323Z',
  ]) {
    const coast = new Path2D(path)
    stroke(c, coast, '#58ad9b39', 65)
    stroke(c, coast, '#58ad9b66', 23)
    stroke(c, coast, '#95d3b1', 4)
    c.fillStyle = '#314e47'
    c.fill(coast)
  }
  const rings = new Path2D()
  for (let i = 1; i <= 5; i++) {
    rings.moveTo(i * 108, 0)
    rings.arc(0, 0, 108 * i, 0, tau)
  }
  stroke(c, rings, '#a0e8d98a', 1.6)
  c.save()
  c.rotate(t * 1.65)
  for (let i = 0; i < 32; i++) {
    c.rotate(-.019)
    box(c, 0, -4, 540, 9, '#aeffce14')
  }
  c.restore()
  label(c, '紀 伊 水 道', 0, -314, 32, '#c7f7dc')
  const contacts = [[0, -183], [-150, -110], [142, -112], [-267, -36], [266, -42],
    [-350, 61], [351, 38], [-166, 96], [154, 100], [0, 191]] as const
  contacts.forEach(([x, y], i) => {
    const a = t - i * .29
    if (a < 0) return
    c.save()
    c.translate(x * (1 - .014 * a), y + a * 15)
    glow(c, 0, 0, 85, '#ff3423aa')
    c.rotate(Math.PI / 4)
    const mark = new Path2D()
    mark.rect(-17, -17, 34, 34)
    stroke(c, mark, '#ff8c69', 6)
    box(c, -9, -9, 18, 18, '#ff6646')
    if (a < .7) {
      c.globalAlpha = 1 - a / .7
      const ping = new Path2D()
      ping.arc(0, 0, 32 + 96 * a, 0, tau)
      stroke(c, ping, '#ffc09f', 4)
    }
    c.restore()
  })
}

function cable(c: Context, t: number) {
  box(c, 0, 0, 1600, 900, metal(c, 0, 850, '#277483', '#123f52', '#061722', '#020a10'))
  glow(c, 510, -140, 700, '#89f3ef9c')
  for (let i = 0; i < 19; i++) {
    const x = noise(i) * 1800 + Math.sin(t + i) * 32
    const beam = new Path2D()
    beam.moveTo(x, 0)
    beam.lineTo(x - 386, 702)
    beam.lineTo(x - 240 + noise(i + 3) * 64, 702)
    beam.lineTo(x + 34, 0)
    c.fillStyle = metal(c, 0, 640, '#bcffff12', '#60bff000')
    c.fill(beam)
  }
  const bed = new Path2D('M0 465 Q260 510 570 472 T1050 492 T1600 403 V900 H0Z')
  c.fillStyle = metal(c, 455, 430, '#123644', '#010713')
  c.fill(bed)
  for (let i = 0; i < 185; i++) {
    const r = 6 + noise(i * 4) * 52
    const y = noise(i * 17) * 410 + 519
    const x = 1650 * noise(i) - t * r * .2
    c.beginPath()
    c.ellipse(x, y, r * 1.7, r * .64, .6 * noise(i * 3) - .3, 0, tau)
    c.fillStyle = metal(c, y - r, r, '#1c4651', '#091828', '#030916')
    c.fill()
  }
  c.save()
  c.translate(810 - t * 29, 449 + 8 * Math.sin(t))
  c.rotate(-.186)
  box(c, -1220, -48, 2440, 114, metal(c, -48, 114, '#458798', '#152f3f', '#09111a', '#020912'))
  for (let i = -78; i <= 78; i++) {
    const rib = new Path2D()
    rib.moveTo(i * 14, -46)
    rib.quadraticCurveTo(i * 14 + 37, -3, i * 14 + 44, 65)
    stroke(c, rib, '#0109178f', 4)
  }
  for (const side of [-1, 1]) {
    box(c, side * 168 - 64, -71, 128, 160, metal(c, -71, 160, '#8fb9be', '#305468', '#041121', '#162b3b'), 14)
    for (let i = -2; i <= 2; i++) box(c, side * 168 + 24 * i, -65, 6, 149, '#051523ad')
  }
  box(c, -151, -98, 302, 214, metal(c, -98, 214, '#b9d8cb', '#44626a', '#17252a', '#050a17'), 23)
  box(c, -100, -53, 200, 105, '#020c12', 18)
  for (let i = 0; i < 3; i++) {
    const x = 1100 - (t * 980 + i * 195) % 2400
    glow(c, x, -30, 260, '#44ffd97d')
    box(c, x - 50, -24, 100, 8, '#87fff2a0', 4)
    if (Math.abs(x) < 130) glow(c, 0, 0, 356, '#4effd3a0')
    disc(c, 48 * (i - 1), 0, 12, Math.abs(x) < 130 ? '#eeffff' : '#296765')
  }
  c.restore()
  for (let i = 0; i < 280; i++) {
    disc(c, (noise(i) * 1740 + 1700 - t * 17) % 1700, (900 + 900 * noise(i * 7) - t * 32) % 900, 1 + noise(i * 5) * 3, '#a8e7ed66')
  }
}

function helm(c: Context, t: number) {
  box(c, 0, 0, 1600, 900, metal(c, 0, 720, '#4a7890', '#ffdd90', '#995439', '#351e19'))
  box(c, 0, 327, 1600, 440, metal(c, 327, 440, '#bb9873', '#435a63', '#0e1921'))
  disc(c, 1065, 232, 69, '#fffbd0')
  for (let i = 0; i < 340; i++) {
    const distance = i / 340
    box(c, 1065 + (noise(i) - .5) * (230 + distance * 470) + Math.sin(t * 2 + i) * 16,
      328 + distance * 269, 10 + 65 * noise(i * 3), 3, '#fff0a9aa')
  }
  for (const x of [202, 804, 1402]) {
    box(c, x, 0, 38, 620, '#241e1b')
    box(c, x + 33, 0, 6, 620, '#876342')
  }
  box(c, 0, 530, 1600, 388, metal(c, 530, 355, '#75462c', '#311e1b', '#1b1211'))
  // The navigator's pencilled course on the chart to starboard.
  c.save()
  c.translate(1164, 537)
  c.rotate(.08)
  box(c, -291, -145, 626, 350, '#31241b', 12)
  box(c, -277, -132, 598, 324, '#ddc390')
  for (let i = 0; i < 12; i++) box(c, i * 50 - 250, -132, 1, 324, '#56442c66')
  for (let i = 0; i < 6; i++) box(c, -277, -112 + i * 54, 598, 1, '#56442c66')
  c.fillStyle = '#9e8b56'
  c.fill(new Path2D('M-277 -132 H321 V-75 L236 -99 197 -53 144 -51 71 -29 12 -42 -98 0 -140 46 -220 12 -277 82Z'))
  const route = new Path2D('M-241 123 Q-76 48 49 54 T207 -43')
  c.setLineDash([14, 8])
  stroke(c, route, '#982f1d', 5)
  c.setLineDash([])
  disc(c, 207, -43, 12, '#982f1d')
  label(c, '紀伊水道', 120, -85, 33, '#32251b')
  label(c, '帰港船団', -48, 122, 33, '#32251b')
  c.restore()
  c.save()
  c.translate(483, 496)
  c.rotate(.47 * Math.cos(t * .91) - .36)
  const wood = metal(c, -410, 820, '#f6b458', '#9e4621', '#4c2213', '#9a4524', '#391c14')
  const rim = new Path2D()
  rim.arc(0, 0, 302, 0, tau)
  stroke(c, rim, '#291b15', 84)
  stroke(c, rim, wood, 74)
  for (let i = 0; i < 8; i++) {
    c.rotate(tau / 8)
    const shaft = c.createLinearGradient(-27, 0, 27, 0)
    shaft.addColorStop(0, '#381810')
    shaft.addColorStop(.25, '#c17640')
    shaft.addColorStop(.8, '#5c2415')
    shaft.addColorStop(1, '#35190f')
    box(c, -26, -450, 52, 445, shaft, 26)
    for (const y of [-397, -359, -249, -227, -143]) box(c, -31, y, 62, 14, '#cf964f', 5)
    disc(c, 0, -302, 16, '#371a0f')
    disc(c, 0, -304, 12, '#ebbe6f')
  }
  disc(c, 0, 0, 134, '#381d12')
  disc(c, 0, 0, 127, metal(c, -127, 250, '#fff6b9', '#bc8f45', '#623417', '#dc9a50'))
  disc(c, 0, 0, 94, '#4c321c')
  dial(c, 0, 0, 86, 0)
  c.restore()
  glow(c, 1065, 232, 592, '#ffeb9263')
}

export function drawMovieInsert(c: Context, phase: number, seconds: number): void {
  c.save()
  switch (phase) {
    case 2: timetable(c, seconds); break
    case 3: plot(c, seconds); break
    case 4: cable(c, seconds); break
    case 6: helm(c, seconds); break
    default: radio(c, seconds, phase === 5)
  }
  c.restore()
  c.save()
  const vignette = c.createRadialGradient(800, 395, 260, 800, 395, 922)
  vignette.addColorStop(0, 'transparent')
  vignette.addColorStop(.7, '#0107124a')
  vignette.addColorStop(1, '#010611db')
  box(c, 0, 0, 1600, 900, vignette)
  c.restore()
}
