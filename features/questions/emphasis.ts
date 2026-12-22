/**
 * Emphase d'une explication (`CONTEXT.md`) : `**gras**`, `*italique*`,
 * `__souligné__`, combinables. Un marqueur ne vaut que s'il est ouvert et fermé
 * dans le même paragraphe et collé au texte qu'il entoure ; il ne s'ouvre pas
 * au milieu d'un mot (« STAR*D »). Tout autre `*` ou `_` est du texte.
 *
 * Module pur, chargé côté étudiant : l'édition vit dans `emphasis-edit.ts`.
 */

export type EmphasisKind = "bold" | "italic" | "underline"

export const EMPHASIS_MARKER: Record<EmphasisKind, string> = {
  bold: "**",
  italic: "*",
  underline: "__",
}

export type EmphasisSegment = { text: string } & Record<EmphasisKind, boolean>

/** Suite de caractères de marqueur qui ouvre ou ferme au moins une emphase. */
type Run = {
  start: number
  end: number
  opens: EmphasisKind[]
  closes: EmphasisKind[]
}

/** Emphase appariée, bornée par les suites entières qui la délimitent. */
export type EmphasisMatch = { kind: EmphasisKind; open: Run; close: Run }

const RUN = /\*+|_+/g
const WORD = /[\p{L}\p{N}]/u
const PARAGRAPH_BREAK = /(\n\s*\n)/

/** Emphases que peut porter une suite de marqueurs, la plus courte d'abord. */
export function kindsOfRun(run: string): EmphasisKind[] {
  if (run === "__") return ["underline"]
  if (run === "*") return ["italic"]
  if (run === "**") return ["bold"]
  if (run === "***") return ["italic", "bold"]
  return []
}

export function matchEmphasis(paragraph: string): EmphasisMatch[] {
  const matches: EmphasisMatch[] = []
  const pending: { kind: EmphasisKind; run: Run }[] = []

  for (const found of paragraph.matchAll(RUN)) {
    const start = found.index
    const end = start + found[0].length
    const run: Run = { start, end, opens: [], closes: [] }
    const before = paragraph[start - 1] ?? " "
    const after = paragraph[end] ?? " "
    let kinds = kindsOfRun(found[0])

    if (/\S/.test(before)) {
      while (kinds.length > 0) {
        const at = pending.findLastIndex((p) => kinds.includes(p.kind))
        if (at === -1) break
        const { kind, run: open } = pending[at]
        // Ce qui s'est ouvert depuis chevaucherait cette emphase : c'est du
        // texte, sauf dans la même suite (`***`), dont l'ordre est libre.
        const siblings = pending.slice(at + 1).filter((p) => p.run === open)
        pending.splice(at, Infinity, ...siblings)
        open.opens.push(kind)
        run.closes.push(kind)
        matches.push({ kind, open, close: run })
        kinds = kinds.filter((k) => k !== kind)
      }
    }
    if (/\S/.test(after) && !WORD.test(before)) {
      pending.push(...kinds.map((kind) => ({ kind, run })))
    }
  }
  return matches
}

const markerLength = (kinds: EmphasisKind[]) =>
  kinds.reduce((sum, kind) => sum + EMPHASIS_MARKER[kind].length, 0)

export function parseEmphasis(paragraph: string): EmphasisSegment[] {
  const runs = [
    ...new Set(matchEmphasis(paragraph).flatMap((m) => [m.open, m.close])),
  ].sort((a, b) => a.start - b.start)
  const depth: Record<EmphasisKind, number> = {
    bold: 0,
    italic: 0,
    underline: 0,
  }
  const segments: EmphasisSegment[] = []
  const push = (text: string) => {
    if (text === "") return
    const style = {
      bold: depth.bold > 0,
      italic: depth.italic > 0,
      underline: depth.underline > 0,
    }
    const last = segments.at(-1)
    if (
      last &&
      last.bold === style.bold &&
      last.italic === style.italic &&
      last.underline === style.underline
    ) {
      last.text += text
    } else {
      segments.push({ text, ...style })
    }
  }

  let from = 0
  for (const run of runs) {
    push(paragraph.slice(from, run.start))
    for (const kind of run.closes) depth[kind]--
    push(
      paragraph.slice(
        run.start + markerLength(run.closes) + markerLength(run.opens),
        run.end,
      ),
    )
    for (const kind of run.opens) depth[kind]++
    from = run.end
  }
  push(paragraph.slice(from))
  return segments
}

/** Paragraphes et séparateurs alternés : les rejoindre redonne le texte. */
export const splitParagraphs = (text: string) => text.split(PARAGRAPH_BREAK)

/** Texte sans ses marqueurs interprétés, pour un support sans emphase. */
export const stripEmphasis = (text: string) =>
  splitParagraphs(text)
    .map((part) =>
      parseEmphasis(part)
        .map((s) => s.text)
        .join(""),
    )
    .join("")
