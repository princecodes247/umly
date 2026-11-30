import type {
  ClassAttribute,
  ClassMethod,
  ClassVisibility,
} from '../types/game'

const VISIBILITY_SET = new Set<string>(['+', '-', '#', '~'])

function extractVisibility(raw: string): {
  visibility: ClassVisibility
  hasExplicitVis: boolean
  rest: string
} {
  const trimmed = raw.trim()
  if (trimmed.length > 0 && VISIBILITY_SET.has(trimmed[0])) {
    return {
      visibility: trimmed[0] as ClassVisibility,
      hasExplicitVis: true,
      rest: trimmed.slice(1).trim(),
    }
  }
  return {
    visibility: '-',
    hasExplicitVis: false,
    rest: trimmed,
  }
}

function makeId(prefix: 'attr' | 'meth'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Parses a single line of UML/code attribute text into a `ClassAttribute`.
 * Supports:
 * - `+String salesPointId` / `- int count` / `#List<Order> items`
 * - `+ salesPointId: String` / `salesPointId: String`
 * - `String salesPointId`
 * - `salesPointId`
 */
export function parseClassAttributeLine(line: string): ClassAttribute | null {
  const cleaned = line.trim().replace(/[;,]+$/, '').trim()
  if (!cleaned) return null

  const { visibility, rest } = extractVisibility(cleaned)
  if (!rest) return null

  // Colon syntax: `name: Type`
  const colonIdx = rest.indexOf(':')
  if (colonIdx !== -1) {
    const name = rest.slice(0, colonIdx).trim()
    const type = rest.slice(colonIdx + 1).trim() || 'String'
    if (!name) return null
    return {
      id: makeId('attr'),
      visibility,
      name,
      type,
    }
  }

  // Space-separated syntax: `Type name` (e.g. `String salesPointId`, `List<User> users`)
  const lastSpaceIdx = rest.lastIndexOf(' ')
  if (lastSpaceIdx !== -1) {
    const type = rest.slice(0, lastSpaceIdx).trim()
    const name = rest.slice(lastSpaceIdx + 1).trim()
    if (name && type) {
      return {
        id: makeId('attr'),
        visibility,
        name,
        type,
      }
    }
  }

  return {
    id: makeId('attr'),
    visibility,
    name: rest,
    type: 'String',
  }
}

/**
 * Parses multi-line attribute text into an array of `ClassAttribute` items.
 */
export function parseClassAttributesText(text: string): ClassAttribute[] {
  return text
    .split(/\r?\n/)
    .map(parseClassAttributeLine)
    .filter((item): item is ClassAttribute => item !== null)
}

/**
 * Parses a single line of UML/code method text into a `ClassMethod`.
 * Supports:
 * - `+void save()` / `+String getName(id: string)`
 * - `+ save(): void` / `getName(id): String`
 * - `+save`
 */
export function parseClassMethodLine(line: string): ClassMethod | null {
  const cleaned = line.trim().replace(/[;]+$/, '').trim()
  if (!cleaned) return null

  const { visibility, hasExplicitVis, rest } = extractVisibility(cleaned)
  const vis: ClassVisibility = hasExplicitVis ? visibility : '+'
  if (!rest) return null

  const openParen = rest.indexOf('(')
  const closeParen = rest.lastIndexOf(')')

  if (openParen !== -1 && closeParen > openParen) {
    const beforeParen = rest.slice(0, openParen).trim()
    const params = rest.slice(openParen + 1, closeParen).trim()
    const afterParen = rest.slice(closeParen + 1).trim()

    let name = beforeParen
    let returnType = 'Void'

    // Return type after `: Type`
    if (afterParen.startsWith(':')) {
      returnType = afterParen.slice(1).trim() || 'Void'
    } else {
      // Prefix return type: `Type methodName`
      const lastSpace = beforeParen.lastIndexOf(' ')
      if (lastSpace !== -1) {
        returnType = beforeParen.slice(0, lastSpace).trim() || 'Void'
        name = beforeParen.slice(lastSpace + 1).trim()
      }
    }

    if (!name) return null
    return {
      id: makeId('meth'),
      visibility: vis,
      name,
      params,
      returnType,
    }
  }

  // No parentheses: `name: ReturnType` or `ReturnType name` or `name`
  const colonIdx = rest.indexOf(':')
  if (colonIdx !== -1) {
    const name = rest.slice(0, colonIdx).trim()
    const returnType = rest.slice(colonIdx + 1).trim() || 'Void'
    if (!name) return null
    return { id: makeId('meth'), visibility: vis, name, params: '', returnType }
  }

  const lastSpace = rest.lastIndexOf(' ')
  if (lastSpace !== -1) {
    const returnType = rest.slice(0, lastSpace).trim() || 'Void'
    const name = rest.slice(lastSpace + 1).trim()
    if (name) {
      return { id: makeId('meth'), visibility: vis, name, params: '', returnType }
    }
  }

  return {
    id: makeId('meth'),
    visibility: vis,
    name: rest,
    params: '',
    returnType: 'Void',
  }
}

/**
 * Parses multi-line method text into an array of `ClassMethod` items.
 */
export function parseClassMethodsText(text: string): ClassMethod[] {
  return text
    .split(/\r?\n/)
    .map(parseClassMethodLine)
    .filter((item): item is ClassMethod => item !== null)
}

/**
 * Returns true if pasted text looks like formatted UML member(s) rather than a plain identifier.
 */
export function shouldInterceptClassMemberPaste(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  if (/\r?\n/.test(trimmed)) return true
  if (VISIBILITY_SET.has(trimmed[0])) return true
  if (trimmed.includes(':') || trimmed.includes('(') || /\s/.test(trimmed)) {
    return true
  }
  return false
}

/**
 * Inserts parsed members at `targetIndex`, replacing the target row if it is still a placeholder.
 */
export function mergePastedClassMembers<T>(
  list: T[],
  targetIndex: number,
  parsed: T[],
  shouldReplace: (item: T) => boolean
): T[] {
  if (parsed.length === 0) return list
  const next = [...list]
  if (targetIndex >= 0 && targetIndex < next.length) {
    if (shouldReplace(next[targetIndex])) {
      next.splice(targetIndex, 1, ...parsed)
    } else {
      next.splice(targetIndex + 1, 0, ...parsed)
    }
    return next
  }
  return [...next, ...parsed]
}

export function isFullInputSelection(input: HTMLInputElement): boolean {
  return (
    input.selectionStart === 0 &&
    input.selectionEnd === input.value.length &&
    input.value.length > 0
  )
}

export function isDefaultAttrPlaceholder(
  name: string,
  totalCount: number
): boolean {
  const trimmed = name.trim()
  if (!trimmed) return true
  if (/^(field|attribute|attr)\d*$/i.test(trimmed)) return true
  return totalCount === 1 && trimmed === 'id'
}

export function isDefaultMethodPlaceholder(
  name: string,
  totalCount: number
): boolean {
  const trimmed = name.trim()
  if (!trimmed) return true
  if (/^(method|fn|func)\d*$/i.test(trimmed)) return true
  return totalCount === 1 && trimmed === 'execute'
}

