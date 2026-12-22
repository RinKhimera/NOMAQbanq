import {
  EMPHASIS_MARKER,
  type EmphasisKind,
  type EmphasisMatch,
  WORD_CHAR,
  kindsOfRun,
  matchAllEmphasis,
  stripEmphasis,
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

/** Appel de citation : le couper par un marqueur le rendrait inerte. */
const CITATION = /\[\d[\d\s,–-]*\]/g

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

function wholeUnits(text: string, { start, end }: Range): Range {
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start--
  while (end < text.length && WORD_CHAR.test(text[end])) end++
  for (const { 0: citation, index } of text.matchAll(CITATION)) {
    const close = index + citation.length
    if (start < close && end > index) {
      start = Math.min(start, index)
      end = Math.max(end, close)
    }
  }
  return { start, end }
}

/**
 * Passage étendu à ce qui rend l'emphase valide : les mots et appels entiers à
 * ses bords,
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
    const words = wholeUnits(text, { start, end })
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

function toEdit(
  text: string,
  splices: Splice[],
  selection: Range,
): EmphasisEdit {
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

/** L'emphase ne change jamais les mots : une édition qui le ferait est refusée. */
function faithful(text: string, edit: EmphasisEdit): EmphasisEdit | null {
  const next = text.slice(0, edit.from) + edit.insert + text.slice(edit.to)
  return stripEmphasis(next) === stripEmphasis(text) ? edit : null
}

/**
 * Fin de frappe après une espace (`**mot |**`) : l'emphase ne se ferme pas
 * après un blanc, qui passe donc derrière le marqueur.
 */
function exitAfterSpace(
  text: string,
  caret: number,
  kind: EmphasisKind,
): EmphasisEdit | null {
  const blank = /[^\S\n]+$/.exec(text.slice(0, caret))?.[0]
  const closing = /^[*_]+/.exec(text.slice(caret))?.[0]
  if (!blank || !closing) return null
  const from = caret - blank.length
  const insert = closing + blank
  const next = text.slice(0, from) + insert + text.slice(caret + closing.length)
  const closes = matchAllEmphasis(next).some(
    (m) =>
      m.kind === kind &&
      m.close.start >= from &&
      m.close.end <= from + closing.length,
  )
  const out = from + insert.length
  return closes
    ? {
        from,
        to: caret + closing.length,
        insert,
        selectionStart: out,
        selectionEnd: out,
      }
    : null
}

function toggleAtCaret(
  text: string,
  caret: number,
  kind: EmphasisKind,
  matches: EmphasisMatch[],
): EmphasisEdit | null {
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

  const exit = exitAfterSpace(text, caret, kind)
  if (exit) return exit

  // Contre un mot ou une emphase, des marqueurs vides ne vaudraient rien :
  // l'emphase porte alors sur ce mot ou ce passage, sans le sélectionner (la
  // frappe suivante l'effacerait).
  const touched = matches.find(
    (m) => m.open.start === caret || m.close.end === caret,
  )
  const target = touched
    ? { start: touched.open.end, end: touched.close.start }
    : wholeUnits(text, here)
  if (target.start < target.end) {
    const edit = toggleEmphasis(text, target.start, target.end, kind)
    if (!edit) return null
    const inside = Math.min(
      edit.selectionEnd,
      edit.selectionStart + Math.max(0, caret - target.start),
    )
    return { ...edit, selectionStart: inside, selectionEnd: inside }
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
 * `null` si un marqueur isolé voisin fausserait le résultat.
 */
export function toggleEmphasis(
  text: string,
  start: number,
  end: number,
  kind: EmphasisKind,
): EmphasisEdit | null {
  const matches = matchAllEmphasis(text)
  const passages = selectedPassages(text, start, end, matches)
  if (passages.length === 0) return toggleAtCaret(text, end, kind, matches)

  const sameKind = matches.filter((m) => m.kind === kind)
  const carrierOf = (p: Range) => sameKind.find((m) => surrounds(m, p))
  const carriers = passages.map(carrierOf)
  const selection = { start: passages[0].start, end: passages.at(-1)!.end }

  if (carriers.every((m) => m !== undefined)) {
    return faithful(
      text,
      toEdit(text, [...new Set(carriers)].flatMap(unwrap), selection),
    )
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
  return faithful(
    text,
    toEdit(text, splices, {
      start: wrapped[0].start,
      end: wrapped.at(-1)!.end,
    }),
  )
}
