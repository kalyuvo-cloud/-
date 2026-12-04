import type { Lighting, SceneCommand, VisualMode } from '../../shared/scene.ts'
import type { HeroName } from './heroes.ts'

/**
 * Look = プロシージャル映像エンジンへ渡すパラメータ一式。
 * SceneCommand（意味）→ Look（見た目）への変換をここに集約する。
 * Phase 3 で実写・3D 素材が入っても、素材がない場合のフォールバックとして使い続ける。
 */
export interface Look {
  bgTop: [number, number, number]
  bgBottom: [number, number, number]
  nebulaA: [number, number, number]
  nebulaB: [number, number, number]
  nebula: number
  stars: number
  core: number
  coreColor: [number, number, number]
  dust: number
  grid: number
  rings: number
  /** 全体の時間進行速度 */
  speed: number
  /** 主役の 3D オブジェクト */
  hero: HeroName
}

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const PALETTES: Record<Lighting, Pick<Look, 'bgTop' | 'bgBottom' | 'nebulaA' | 'nebulaB' | 'coreColor'>> = {
  DARK_COSMIC: { bgTop: hex('#04060c'), bgBottom: hex('#080b12'), nebulaA: hex('#1b2c55'), nebulaB: hex('#3a2346'), coreColor: hex('#cfe6ff') },
  NEBULA_BLUE: { bgTop: hex('#050a18'), bgBottom: hex('#0a1430'), nebulaA: hex('#2a6fb0'), nebulaB: hex('#5b3d8f'), coreColor: hex('#8ccfff') },
  WARM_GOLD: { bgTop: hex('#0b0806'), bgBottom: hex('#15100a'), nebulaA: hex('#6b4a1e'), nebulaB: hex('#3a2a40'), coreColor: hex('#f3dca4') },
  DAWN: { bgTop: hex('#0a0c1c'), bgBottom: hex('#2a1a24'), nebulaA: hex('#b0624a'), nebulaB: hex('#3d4f8a'), coreColor: hex('#ffd9a8') },
  OCEAN: { bgTop: hex('#020a10'), bgBottom: hex('#04202c'), nebulaA: hex('#0f5f72'), nebulaB: hex('#123b5c'), coreColor: hex('#9fe6ff') },
  MONOCHROME: { bgTop: hex('#070707'), bgBottom: hex('#111111'), nebulaA: hex('#3a3a3a'), nebulaB: hex('#1f1f24'), coreColor: hex('#ffffff') },
}

const MODE_BASE: Record<VisualMode, Omit<Look, keyof (typeof PALETTES)['DARK_COSMIC'] | 'hero'>> = {
  CINEMATIC: { nebula: 0.85, stars: 1, core: 0, dust: 0.6, grid: 0, rings: 0, speed: 1 },
  SCIENCE: { nebula: 0.35, stars: 0.7, core: 0, dust: 0.4, grid: 0, rings: 0.8, speed: 1 },
  PHILOSOPHY: { nebula: 0.55, stars: 0.35, core: 0.25, dust: 1, grid: 0, rings: 0, speed: 0.55 },
  NATURE: { nebula: 0.7, stars: 0.25, core: 0.35, dust: 0.8, grid: 0, rings: 0, speed: 0.7 },
  HISTORY: { nebula: 0.5, stars: 0.5, core: 0.1, dust: 0.7, grid: 0, rings: 0, speed: 0.6 },
  DATA: { nebula: 0.2, stars: 0.3, core: 0, dust: 0.25, grid: 0.9, rings: 0, speed: 0.8 },
}

/** subject 単位の上書き（エピソード1で使うものを中心に） */
const SUBJECT_TWEAKS: Record<string, Partial<Look>> = {
  VOID: { nebula: 0.05, stars: 0.04, core: 0, dust: 0.35, speed: 0.35 },
  QUANTUM_VACUUM: { nebula: 0.15, stars: 0.05, core: 0.08, dust: 1, speed: 1.6 },
  BIG_BANG: { nebula: 0.9, stars: 0.6, core: 1, dust: 1, speed: 1.4 },
  INFLATION: { nebula: 1, stars: 0.8, core: 0.55, dust: 0.9, speed: 1.8 },
  EARLY_UNIVERSE: { nebula: 1, stars: 0.7, core: 0.4, dust: 0.8 },
  FIRST_STARS: { nebula: 0.8, stars: 1, core: 0.3, dust: 0.5 },
  SPACETIME: { rings: 0.4, grid: 0.55, nebula: 0.3 },
  TIME: { core: 0.2, dust: 0.9, speed: 0.4 },
  OPEN_QUESTION: { nebula: 0.3, stars: 0.5, core: 0.15, speed: 0.4 },
  // 3D オブジェクト
  GALAXY: { hero: 'GALAXY', nebula: 0.35, stars: 0.8, core: 0, dust: 0.3, rings: 0, grid: 0 },
  MILKY_WAY: { hero: 'GALAXY', nebula: 0.35, stars: 0.8, core: 0, dust: 0.3, rings: 0, grid: 0 },
  PLANET: { hero: 'PLANET', nebula: 0.25, stars: 0.7, core: 0, dust: 0.15, rings: 0, grid: 0 },
  EARTH: { hero: 'PLANET', nebula: 0.25, stars: 0.7, core: 0, dust: 0.15, rings: 0, grid: 0 },
  EARLY_EARTH: { hero: 'PLANET', nebula: 0.3, stars: 0.6, core: 0.1, dust: 0.3, rings: 0, grid: 0 },
  DNA: { hero: 'DNA', nebula: 0.3, stars: 0.25, core: 0, dust: 0.5, rings: 0, grid: 0, speed: 0.8 },
}

export function lookFor(cmd: SceneCommand): Look {
  const base: Look = { ...PALETTES[cmd.visual.lighting], ...MODE_BASE[cmd.scene.mode], hero: 'NONE' }
  const tweak = SUBJECT_TWEAKS[cmd.scene.subject] ?? {}
  const look: Look = { ...base, ...tweak }
  if (!cmd.visual.particles) look.dust = 0
  return look
}

export const LOOK_KEYS_NUM = ['nebula', 'stars', 'core', 'dust', 'grid', 'rings', 'speed'] as const
export const LOOK_KEYS_VEC = ['bgTop', 'bgBottom', 'nebulaA', 'nebulaB', 'coreColor'] as const
