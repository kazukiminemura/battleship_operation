const files = import.meta.glob<string>(
  '@local-bgm/*.mp3', { eager: true, query: '?url', import: 'default' },
)

export function selectLocalMusic(urls: Record<string, string>) {
  const get = (name: string) => urls[`/src/assets/audio/local/${name}.mp3`]
  const docks = get('docks')
  const patrol = get('druna-skass')
  const raid = get('night-raid')
  const storm = get('sturmwind')
  const wind = get('wirbelwind')
  const armor = get('brillodein')
  const ice = get('muspelheim')
  if (!docks || !patrol || !raid || !storm || !wind || !armor || !ice) return null
  return {
    docks,
    approach: [patrol],
    battle: [raid, storm, wind],
    bosses: [armor, storm, wind, armor, ice],
  }
}

export const localMusic = selectLocalMusic(files)
