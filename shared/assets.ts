/**
 * ORIGIN VISUAL — 素材ライブラリの共有型（§7-3）
 *
 * 素材ファイルは ASSETS/ 配下に §7-3 のフォルダ構成で置く。
 * メタデータは素材の隣の「<ファイル名>.meta.json」に保存する（フォルダごと移動しても失われない）。
 */

export const ASSET_TREE: Record<string, string[]> = {
  UNIVERSE: ['GALAXY', 'NEBULA', 'STARS', 'PLANETS', 'BLACK_HOLE', 'COSMIC_EVENTS'],
  EARTH: ['OCEAN', 'MOUNTAINS', 'ATMOSPHERE', 'GEOLOGY', 'CLIMATE'],
  LIFE: ['DNA', 'CELLS', 'MICROORGANISMS', 'PLANTS', 'ANIMALS', 'EVOLUTION'],
  HUMAN: ['BRAIN', 'CONSCIOUSNESS', 'CIVILIZATION', 'CULTURE', 'HISTORY'],
  ABSTRACT: [],
  SCIENCE: [],
  HISTORY: [],
  DATA: [],
  /** 編集（PHASE 6）で使う音声素材。映像には表示されない */
  AUDIO: ['BGM', 'SFX', 'AMBIENCE', 'VOICE'],
}

export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'avif'] as const
export const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v'] as const
export const AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] as const
export type AssetKind = 'image' | 'video' | 'audio'

/** ライセンス区分。権利関係が不明なものは公開用に使わない（§7-3） */
export const LICENSES = ['unknown', 'own', 'public_domain', 'cc0', 'cc_by', 'cc_by_sa', 'cc_by_nc', 'agency', 'licensed', 'other'] as const
export type License = (typeof LICENSES)[number]
export const LICENSE_LABEL: Record<License, string> = {
  unknown: '不明',
  own: '自作',
  public_domain: 'パブリックドメイン',
  cc0: 'CC0',
  cc_by: 'CC BY',
  cc_by_sa: 'CC BY-SA',
  cc_by_nc: 'CC BY-NC（非営利のみ）',
  agency: '機関の利用規約（NASA/ESA/JAXA 等）',
  licensed: '購入・契約ライセンス',
  other: 'その他',
}

export const COMMERCIAL = ['unknown', 'allowed', 'not_allowed'] as const
export type CommercialUse = (typeof COMMERCIAL)[number]

/**
 * 素材の性質（§11: 生成映像を実際の観測映像に見せない）。
 * 出力のラベル表示はこの値で決まる。不明な素材を「観測」と表示することはない。
 */
export const NATURES = ['unknown', 'observation', 'footage', 'simulation', 'illustration', 'ai_generated'] as const
export type AssetNature = (typeof NATURES)[number]
export const NATURE_LABEL: Record<AssetNature, { en: string; ja: string }> = {
  unknown: { en: 'IMAGE', ja: 'イメージ映像' },
  observation: { en: 'OBSERVATION', ja: '観測データ' },
  footage: { en: 'FOOTAGE', ja: '実写映像' },
  simulation: { en: 'SIMULATION', ja: '科学的シミュレーション' },
  illustration: { en: 'VISUALIZATION', ja: 'CG表現' },
  ai_generated: { en: 'AI GENERATED', ja: 'AI生成映像' },
}

/** ユーザーが編集できるメタデータ（.meta.json に保存される） */
export interface AssetMeta {
  title: string
  tags: string[]
  source: string
  source_url: string
  /** 映像に表示するクレジット（例: NASA, ESA, CSA, STScI） */
  credit: string
  license: License
  commercial: CommercialUse
  nature: AssetNature
  favorite: boolean
  notes: string
}

export interface Asset extends AssetMeta {
  id: string
  filename: string
  /** ASSETS/ からの相対パス（/ 区切り） */
  path: string
  /** UNIVERSE / UNIVERSE/GALAXY など */
  category: string
  kind: AssetKind
  format: string
  bytes: number
  width?: number
  height?: number
  /** 秒（動画・音声） */
  duration?: number
  modified: string
  /** 公開用に使えるか（ライセンス確認済み・商用利用可） */
  publishable: boolean
}

export const EMPTY_META: AssetMeta = {
  title: '',
  tags: [],
  source: '',
  source_url: '',
  credit: '',
  license: 'unknown',
  commercial: 'unknown',
  nature: 'unknown',
  favorite: false,
  notes: '',
}

export function isPublishable(m: Pick<AssetMeta, 'license' | 'commercial'>): boolean {
  return m.license !== 'unknown' && m.license !== 'cc_by_nc' && m.commercial === 'allowed'
}

/** 公開不可の理由（UI 表示用） */
export function publishIssues(m: Pick<AssetMeta, 'license' | 'commercial' | 'source'>): string[] {
  const out: string[] = []
  if (m.license === 'unknown') out.push('ライセンス未確認')
  if (m.license === 'cc_by_nc') out.push('非営利ライセンス')
  if (m.commercial === 'unknown') out.push('商用利用条件 未確認')
  if (m.commercial === 'not_allowed') out.push('商用利用不可')
  if (!m.source) out.push('出典未記入')
  return out
}

function pickEnum<T extends string>(list: readonly T[], v: unknown, d: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d
}
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** 外部入力（.meta.json / API リクエスト）を安全な AssetMeta に正規化 */
export function normalizeMeta(input: unknown, base: AssetMeta = EMPTY_META): AssetMeta {
  const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const has = (k: string) => Object.prototype.hasOwnProperty.call(o, k)
  const url = has('source_url') ? str(o.source_url, 500).trim() : base.source_url
  return {
    title: has('title') ? str(o.title, 120) : base.title,
    tags: has('tags')
      ? [...new Set((Array.isArray(o.tags) ? o.tags : typeof o.tags === 'string' ? o.tags.split(/[,、\s]+/) : []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean))].slice(0, 30)
      : base.tags,
    source: has('source') ? str(o.source, 200) : base.source,
    // javascript: などは拒否（UI でリンクとして表示するため）
    source_url: url === '' || /^https?:\/\//i.test(url) ? url : base.source_url,
    credit: has('credit') ? str(o.credit, 120) : base.credit,
    license: has('license') ? pickEnum(LICENSES, o.license, 'unknown') : base.license,
    commercial: has('commercial') ? pickEnum(COMMERCIAL, o.commercial, 'unknown') : base.commercial,
    nature: has('nature') ? pickEnum(NATURES, o.nature, 'unknown') : base.nature,
    favorite: has('favorite') ? o.favorite === true : base.favorite,
    notes: has('notes') ? str(o.notes, 2000) : base.notes,
  }
}

export function kindOf(filename: string): AssetKind | null {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  if ((IMAGE_EXT as readonly string[]).includes(ext)) return 'image'
  if ((VIDEO_EXT as readonly string[]).includes(ext)) return 'video'
  if ((AUDIO_EXT as readonly string[]).includes(ext)) return 'audio'
  return null
}

export const ASSET_API = '/api/assets'
export const assetFileUrl = (id: string) => `${ASSET_API}/${id}/file`
export const assetThumbUrl = (id: string) => `${ASSET_API}/${id}/thumb`
