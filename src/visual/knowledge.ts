import type { KnowledgeClass } from '../../shared/scene.ts'

/** 分類ごとの控えめな色（ネオンにしない / §5-1） */
export const KNOWLEDGE_TONE: Record<KnowledgeClass, string> = {
  VERIFIED: '#8ccfff',
  THEORY: '#9fb6e0',
  HYPOTHESIS: '#d6b978',
  UNKNOWN: '#a8a3bf',
  PHILOSOPHY: '#d9a98a',
  SPECULATION: '#8a93a6',
}

