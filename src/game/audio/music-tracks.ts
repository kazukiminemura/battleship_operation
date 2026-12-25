import { localMusic } from './local-music'
import titleBgmUrl from '../../assets/audio/patrol/dawn-fleet.mp3?url'
import prepBgmUrl from '../../assets/audio/patrol/dockyard.mp3?url'
import prepAltBgmUrl from '../../assets/audio/patrol/chart-room.mp3?url'
import introBgmUrl from '../../assets/audio/patrol/night-patrol.mp3?url'
import bossBattleBgmUrl from '../../assets/audio/patrol/iron-tempest.mp3?url'
import undertowUrl from '../../assets/audio/patrol/undertow.mp3?url'
import firstSalvoUrl from '../../assets/audio/patrol/first-salvo.mp3?url'
import breakwaterUrl from '../../assets/audio/patrol/breakwater.mp3?url'
import crosscurrentUrl from '../../assets/audio/patrol/crosscurrent.mp3?url'
import daybreakUrl from '../../assets/audio/patrol/daybreak.mp3?url'
import bossBgmUrl from '../../assets/audio/patrol/black-signal.mp3?url'
import resultsBgmUrl from '../../assets/audio/patrol/homeward.mp3?url'
import defeatBgmUrl from '../../assets/audio/patrol/last-watch.mp3?url'
import drydock from '../../assets/audio/patrol/drydock.mp3?url'
import blueprint from '../../assets/audio/patrol/blueprint.mp3?url'
import glassSea from '../../assets/audio/patrol/glass-sea.mp3?url'
import silentBearing from '../../assets/audio/patrol/silent-bearing.mp3?url'
import northbound from '../../assets/audio/patrol/northbound.mp3?url'
import redShift from '../../assets/audio/patrol/red-shift.mp3?url'
import vector from '../../assets/audio/patrol/vector.mp3?url'
import ironRain from '../../assets/audio/patrol/iron-rain.mp3?url'
import ripCurrent from '../../assets/audio/patrol/rip-current.mp3?url'
import thinLine from '../../assets/audio/patrol/thin-line.mp3?url'
import skyfire from '../../assets/audio/patrol/skyfire.mp3?url'
import leviathan from '../../assets/audio/patrol/leviathan.mp3?url'
import whiteout from '../../assets/audio/patrol/whiteout.mp3?url'
import blackOrbit from '../../assets/audio/patrol/black-orbit.mp3?url'
import lastMeridian from '../../assets/audio/patrol/last-meridian.mp3?url'

export type BgmMode = 'title' | 'prep' | 'intro' | 'cruise' | 'normal' | 'boss' | 'bossBattle' | 'results' | 'defeat'

interface MusicSelection {
  urls: string[]
  volume: number
  /** When false or omitted, loop only the stage's selected track. */
  playlist?: boolean
}

// Stages 10 and 20 introduce new flagships. Reserve the finale for stage 30.
export function bossTrackIndex(stage: number): number {
  if (stage === 10) return 1
  if (stage === 20) return 2
  if (stage === 30) return 4
  return (stage - 1) % 4
}

const approach = localMusic?.approach ?? [introBgmUrl, glassSea, silentBearing, northbound]

export const BGM_TRACKS: Record<BgmMode, MusicSelection> = {
  title: { urls: [localMusic?.docks ?? titleBgmUrl], volume: 0.42 },
  prep: localMusic
    ? { urls: [localMusic.docks], volume: 0.30 }
    : { urls: [drydock, prepBgmUrl, blueprint, prepAltBgmUrl], volume: 0.30, playlist: true },
  intro: { urls: approach, volume: 0.36 },
  cruise: { urls: approach, volume: 0.24 },
  normal: {
    urls: localMusic?.battle ?? [
      undertowUrl, redShift, vector, firstSalvoUrl, ironRain, breakwaterUrl,
      ripCurrent, crosscurrentUrl, thinLine, skyfire, daybreakUrl,
    ],
    volume: 0.44,
    playlist: true,
  },
  boss: { urls: [bossBgmUrl], volume: 0.52 },
  bossBattle: {
    urls: localMusic?.bosses ?? [bossBattleBgmUrl, leviathan, whiteout, blackOrbit, lastMeridian],
    volume: 0.52,
  },
  defeat: { urls: [defeatBgmUrl], volume: 0.24 },
  results: { urls: [resultsBgmUrl], volume: 0.36 },
}
