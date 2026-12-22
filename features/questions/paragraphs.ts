/** Une ligne vide, même faite de blancs, sépare deux paragraphes. */
const PARAGRAPH_BREAK = /\n\s*\n/
const PARAGRAPH_BREAK_KEPT = new RegExp(`(${PARAGRAPH_BREAK.source})`)

/**
 * Coupure au milieu d'une phrase, laissée par un collage depuis un PDF. Source
 * seule : chaque usage pose ses drapeaux.
 */
export const MID_SENTENCE_BREAK = String.raw`[\p{Ll},]\n[\p{Ll}(]`

const HAS_MID_SENTENCE_BREAK = new RegExp(MID_SENTENCE_BREAK, "u")

export const paragraphsOf = (text: string) => text.split(PARAGRAPH_BREAK)

/** Paragraphes (rangs pairs) et séparateurs alternés : les joindre redonne le texte. */
export const splitParagraphs = (text: string) =>
  text.split(PARAGRAPH_BREAK_KEPT)

/**
 * Paragraphes d'un énoncé. Les retours simples sont gardés, sauf quand l'un
 * d'eux coupe une phrase : ils viennent alors tous d'un PDF et valent des
 * espaces.
 */
export function statementParagraphs(statement: string): string[] {
  const text = statement
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]*\n[^\S\n]*/g, "\n")
    .trim()
  const paragraphs = paragraphsOf(text)
  return HAS_MID_SENTENCE_BREAK.test(text)
    ? paragraphs.map((p) => p.replaceAll("\n", " "))
    : paragraphs
}
