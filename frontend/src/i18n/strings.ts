import { en, type Dict } from './en'
import { es } from './es'

export type { Dict }
export type Key = keyof Dict

export const LANGS = ['en', 'es'] as const
export type Lang = (typeof LANGS)[number]
export const STRINGS: Record<Lang, Dict> = { en, es }
