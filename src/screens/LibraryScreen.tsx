import { NotYet, Panel } from '../components/ui.tsx'

/** §7-3 映像素材ライブラリの分類 */
const TAXONOMY: { root: string; children: string[] }[] = [
  { root: 'UNIVERSE', children: ['GALAXY', 'NEBULA', 'STARS', 'PLANETS', 'BLACK_HOLE', 'COSMIC_EVENTS'] },
  { root: 'EARTH', children: ['OCEAN', 'MOUNTAINS', 'ATMOSPHERE', 'GEOLOGY', 'CLIMATE'] },
  { root: 'LIFE', children: ['DNA', 'CELLS', 'MICROORGANISMS', 'PLANTS', 'ANIMALS', 'EVOLUTION'] },
  { root: 'HUMAN', children: ['BRAIN', 'CONSCIOUSNESS', 'CIVILIZATION', 'CULTURE', 'HISTORY'] },
  { root: 'ABSTRACT', children: [] },
  { root: 'SCIENCE', children: [] },
  { root: 'HISTORY', children: [] },
  { root: 'DATA', children: [] },
]

const META = ['ファイル名', 'カテゴリー', 'タグ', '解像度', '動画時間', 'ファイル形式', '出典', 'ライセンス', '商用利用条件', '保存場所']

export function LibraryScreen() {
  return (
    <div className="grid gap-5 p-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title="CATEGORIES">
        <ul className="space-y-3">
          {TAXONOMY.map((t) => (
            <li key={t.root}>
              <div className="font-mono text-[12px] tracking-[0.14em] text-ink">{t.root}/</div>
              {t.children.length > 0 && (
                <ul className="mt-1 ml-3 border-l border-line pl-3">
                  {t.children.map((c) => (
                    <li key={c} className="py-0.5 font-mono text-[11.5px] text-faint">
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <div className="flex flex-col gap-5">
        <Panel title="ASSETS">
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <div className="font-serif text-[22px] tracking-[0.08em]">素材はまだありません</div>
            <p className="max-w-lg text-[13px] leading-relaxed text-faint">
              現在の映像はすべてプロシージャル（Three.js）で生成しています。実写・3D 素材の取り込み、検索、プレビュー、ライセンス管理は PHASE 3 で実装します。
            </p>
          </div>
        </Panel>
        <Panel title="METADATA ・ 素材に付与する情報">
          <div className="flex flex-wrap gap-2">
            {META.map((m) => (
              <span key={m} className="rounded-md border border-line bg-deep px-2.5 py-1 text-[12px] text-mute">
                {m}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-faint">権利関係が不明な素材は公開用として使用できないよう、ライセンス未確認フラグで書き出しを止めます。</p>
        </Panel>
        <NotYet phase={3}>素材検索・タグ・お気に入り・プレビュー・素材追加</NotYet>
      </div>
    </div>
  )
}
