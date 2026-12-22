import {
  EMPHASIS_MARKER,
  type EmphasisKind,
  type EmphasisMatch,
  WORD_CHAR,
  kindsOfRun,
  matchEmphasis,
} from "./emphasis"
import { splitParagraphs } from "./paragraphs"

/** Remplacement unique à appliquer au texte, et sélection à poser ensuite. */
export type EmphasisEdit = {
  from: number
  to: number
  insert: string
  selectionStart: number
  selectionEnd: number
}

type Range = { start: number; end: number }
type Splice = { at: number; remove: number; insert: string }

/** Emphases du texte entier, en positions absolues. */
function matchesOf(text: string): EmphasisMatch[] {
  let offset = 0
  return splitParagraphs(text).flatMap((part) => {
    const base = offset
    offset += part.length
    const shift = (run: EmphasisMatch["open"]) => ({
      ...run,
      start: run.start + base,
      end: run.end + base,
    })
    return matchEmphasis(part).map((m) => ({
      ...m,
      open: shift(m.open),
      close: shift(m.close),
    }))
  })
}

/** Sélection découpée par paragraphe, sans blancs ni marqueurs à ses bords. */
function selectedPassages(
  text: string,
  start: number,
  end: number,
  matches: EmphasisMatch[],
): Range[] {
  const markers = new Set<number>()
  for (const run of matches.flatMap((m) => [m.open, m.close])) {
    for (let i = run.start; i < run.end; i++) markers.add(i)
  }
  const isEdge = (i: number) => /\s/.test(text[i]) || markers.has(i)

  const passages: Range[] = []
  let offset = 0
  splitParagraphs(text).forEach((part, index) => {
    const passage = {
      start: Math.max(start, offset),
      end: Math.min(end, offset + part.length),
    }
    offset += part.length
    const isSeparator = index % 2 === 1
    if (isSeparator) return
    while (passage.start < passage.end && isEdge(passage.start)) passage.start++
    while (passage.start < passage.end && isEdge(passage.end - 1)) passage.end--
    if (passage.start < passage.end) passages.push(passage)
  })
  return passages
}

const surrounds = (m: EmphasisMatch, { start, end }: Range) =>
  m.open.end <= start && end <= m.close.start

const unwrap = ({ kind, open, close }: EmphasisMatch): Splice[] =>
  [open, close].map((run) => ({
    at: run.start,
    remove: EMPHASIS_MARKER[kind].length,
    insert: "",
  }))

function wholeWords(text: string, { start, end }: Range): Range {
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start--
  while (end < text.length && WORD_CHAR.test(text[end])) end++
  return { start, end }
}

/**
 * Passage étendu à ce qui rend l'emphase valide : les mots entiers à ses bords,
 * et toute emphase qu'il chevauche ou touche (les marqueurs se croiseraient ou
 * se colleraient).
 */
function wrappable(
  text: string,
  passage: Range,
  matches: EmphasisMatch[],
): Range {
  let { start, end } = passage
  for (let settled = false; !settled;) {
    settled = true
    const words = wholeWords(text, { start, end })
    start = words.start
    end = words.end
    for (const m of matches) {
      const from = m.open.start
      const to = m.close.end
      const apart = to < start || end < from
      const inside = start <= from && to <= end
      if (apart || inside || surrounds(m, { start, end })) continue
      start = Math.min(start, from)
      end = Math.max(end, to)
      settled = false
    }
  }
  return { start, end }
}

function toEdit(text: string, splices: Splice[], selection: Range) {
  const ordered = [...splices].sort((a, b) => a.at - b.at)
  const from = ordered[0].at
  const to = Math.max(...ordered.map((s) => s.at + s.remove))
  let insert = ""
  let cursor = from
  for (const splice of ordered) {
    insert += text.slice(cursor, splice.at) + splice.insert
    cursor = splice.at + splice.remove
  }
  // Un marqueur inséré au bord de la sélection reste hors d'elle.
  const moved = (position: number, edge: "start" | "end") =>
    ordered.reduce((p, { at, remove, insert: added }) => {
      const before = at < position || (at === position && edge === "start")
      const removed = Math.min(remove, Math.max(0, position - at))
      return p + (before ? added.length : 0) - removed
    }, position)
  return {
    from,
    to,
    insert,
    selectionStart: moved(selection.start, "start"),
    selectionEnd: moved(selection.end, "end"),
  }
}

function toggleAtCaret(
  text: string,
  caret: number,
  kind: EmphasisKind,
  matches: EmphasisMatch[],
): EmphasisEdit {
  const marker = EMPHASIS_MARKER[kind]
  const here = { start: caret, end: caret }
  const match = matches.find((m) => m.kind === kind && surrounds(m, here))
  if (match) {
    // En fin de passage, la frappe est terminée : sortir sans rien retirer.
    if (/^[*_]*$/.test(text.slice(caret, match.close.start))) {
      const out = match.close.end
      return {
        from: out,
        to: out,
        insert: "",
        selectionStart: out,
        selectionEnd: out,
      }
    }
    return toEdit(text, unwrap(match), here)
  }

  // Contre un mot ou une emphase, des marqueurs vides ne vaudraient rien :
  // l'emphase porte alors sur ce mot ou ce passage.
  const touched = matches.find(
    (m) => m.open.start === caret || m.close.end === caret,
  )
  const target = touched
    ? { start: touched.open.end, end: touched.close.start }
    : wholeWords(text, here)
  if (target.start < target.end) {
    return toggleEmphasis(text, target.start, target.end, kind)
  }

  const left = /(\*+|_+)?$/.exec(text.slice(0, caret))![0]
  const right = /^(\*+|_+)?/.exec(text.slice(caret))![0]
  if (left === right && kindsOfRun(left).includes(kind)) {
    const at = caret - marker.length
    return {
      from: at,
      to: caret + marker.length,
      insert: "",
      selectionStart: at,
      selectionEnd: at,
    }
  }
  return {
    from: caret,
    to: caret,
    insert: marker + marker,
    selectionStart: caret + marker.length,
    selectionEnd: caret + marker.length,
  }
}

/**
 * Pose l'emphase sur la sélection, ou la retire si toute la sélection la porte
 * déjà. Le retrait vaut pour l'emphase entière, même sélectionnée en partie.
 */
export function toggleEmphasis(
  text: string,
  start: number,
  end: number,
  kind: EmphasisKind,
): EmphasisEdit {
  const matches = matchesOf(text)
  const passages = selectedPassages(text, start, end, matches)
  if (passages.length === 0) return toggleAtCaret(text, end, kind, matches)

  const sameKind = matches.filter((m) => m.kind === kind)
  const carrierOf = (p: Range) => sameKind.find((m) => surrounds(m, p))
  const carriers = passages.map(carrierOf)
  const selection = { start: passages[0].start, end: passages.at(-1)!.end }

  if (carriers.every((m) => m !== undefined)) {
    return toEdit(text, [...new Set(carriers)].flatMap(unwrap), selection)
  }

  const marker = EMPHASIS_MARKER[kind]
  const wrapped = passages.map((p, i) =>
    carriers[i] ? p : wrappable(text, p, matches),
  )
  const splices = wrapped.flatMap((range, i) =>
    carriers[i]
      ? []
      : [
          { at: range.start, remove: 0, insert: marker },
          ...sameKind
            .filter(
              (m) => range.start <= m.open.start && m.close.end <= range.end,
            )
            .flatMap(unwrap),
          { at: range.end, remove: 0, insert: marker },
        ],
  )
  return toEdit(text, splices, {
    start: wrapped[0].start,
    end: wrapped.at(-1)!.end,
  })
}
