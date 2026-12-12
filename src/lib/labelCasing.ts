export type LabelCaseMode = 'title' | 'sentence' | 'upper' | 'lower'

const MINOR_TITLE_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'for',
  'from',
  'in',
  'nor',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
])

export function formatLabelCase(text: string, mode: LabelCaseMode): string {
  if (!text || !text.trim()) return text

  switch (mode) {
    case 'upper':
      return text.toUpperCase()
    case 'lower':
      return text.toLowerCase()
    case 'sentence': {
      const lower = text.toLowerCase()
      return lower.replace(
        /(^\s*|[.!?]\s+|\n\s*)([a-z])/g,
        (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`
      )
    }
    case 'title': {
      const tokens = text.split(/(\s+)/)
      const wordIndices: number[] = []
      tokens.forEach((tok, idx) => {
        if (tok && !/^\s+$/.test(tok)) {
          wordIndices.push(idx)
        }
      })
      const firstWordIdx = wordIndices[0]
      const lastWordIdx = wordIndices[wordIndices.length - 1]

      return tokens
        .map((tok, idx) => {
          if (!tok || /^\s+$/.test(tok)) return tok
          const lower = tok.toLowerCase()
          const isEdgeWord = idx === firstWordIdx || idx === lastWordIdx
          const prevNonSpaceIdx = wordIndices[wordIndices.indexOf(idx) - 1]
          const afterPunct =
            prevNonSpaceIdx !== undefined &&
            /[:\-–—\n]$/.test(tokens[prevNonSpaceIdx])

          if (!isEdgeWord && !afterPunct && MINOR_TITLE_WORDS.has(lower)) {
            return lower
          }
          return lower.replace(/^([^a-z0-9]*)([a-z])/, (_, lead: string, ch: string) => {
            return `${lead}${ch.toUpperCase()}`
          })
        })
        .join('')
    }
  }
}

export const LABEL_CASE_OPTIONS: {
  id: LabelCaseMode
  label: string
  example: string
}[] = [
  { id: 'title', label: 'Title Case', example: 'Aa Bb' },
  { id: 'sentence', label: 'Sentence case', example: 'Aa bb' },
  { id: 'upper', label: 'UPPERCASE', example: 'AA BB' },
  { id: 'lower', label: 'lowercase', example: 'aa bb' },
]

