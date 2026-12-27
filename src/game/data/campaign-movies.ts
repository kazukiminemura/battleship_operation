import { campaignPhases } from './campaign-phases'
import { campaignStory } from './campaign-story'

// Each sequence follows the same three cuts: horizon, evidence, destination.
const captions = [
  [
    '宮古の港に、定期船の灯がひとつ近づいていた。',
    '「入港よし」　港長はまだ、無線に手を伸ばしてもいない。',
    '船の灯が消えた。捜索船のために、沖を開けよう。',
  ],
  [
    '「おかえり」　今度こそ、港長の声が船を迎えた。',
    '数日後、船長から手紙が届いた。瀬戸内の便は、すべて欠航。',
    '玄界灘で、行き場を失った船が夜を明かしていた。',
  ],
  [
    '鳴門の時刻表に、朝七時の便が戻った。',
    '始発まであとわずか。見張りが数えた敵艦隊は、十。',
    '先頭の旗艦が紀伊水道に入った。始発便の進路上だ。',
  ],
  [
    '七時。子どもたちを乗せた通学船が、定刻に着いた。',
    '四分後、同じ入港報告が、沖の浮標から流れた。',
    '宮古から再び入電。「録音が終わるまで、受信所を頼む」',
  ],
  [
    '対馬沖。「疾風」が沈む寸前、無線に息づかいが混じった。',
    '「助けてくれ」　八重が受話器を握りしめた。「弟の凪です」',
    '玄界灘の波間で、まだかすかに声が続いている。',
  ],
  [
    '「天蓋」が雲の下に消えると、海峡の先に灯がともった。',
    '一隻、また一隻。船長たちが自分の手で舵を切る。',
    '帰港船団の行く手に敵旗艦。紀伊水道へ先回りしよう。',
  ],
] as const

export const campaignMovies = campaignPhases.map(phase => ({
  phase,
  chapter: campaignStory[phase.first - 1]!,
  captions: captions[phase.number - 1]!,
}))
export type CampaignMovie = typeof campaignMovies[number]

export function movieAfterVictory(stage: number) {
  return campaignMovies.find(movie => movie.phase.first === stage + 1 && movie.phase.number > 1)
}
