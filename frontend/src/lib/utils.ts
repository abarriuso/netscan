import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Without the names of our own type sizes it takes `text-figure` for a colour,
// and drops it as soon as a real colour comes after it.
const merge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['giant', 'title', 'heading', 'figure'] }] } },
})

/** Joins class names; of two that contradict each other, the last one wins. */
export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs))
}
