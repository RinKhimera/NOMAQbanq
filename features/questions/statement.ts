/**
 * Coupure au milieu d'une phrase, laissée par un collage depuis un PDF. Source
 * seule : chaque usage pose ses drapeaux.
 */
export const MID_SENTENCE_BREAK = String.raw`[\p{Ll},]\n[\p{Ll}(]`

const HAS_MID_SENTENCE_BREAK = new RegExp(MID_SENTENCE_BREAK, "u")

/**
 * Paragraphes d'un énoncé, séparés par ses lignes vides. Les retours simples
 * sont gardés, sauf quand l'un d'eux coupe une phrase : ils viennent alors tous
 * d'un PDF et valent des espaces.
 */
export function statementParagraphs(statement: string): string[] {
  const text = statement.replace(/\r\n?/g, "\n").trim()
  const paragraphs = text.split(/\n\s*\n/)
  return HAS_MID_SENTENCE_BREAK.test(text)
    ? paragraphs.map((p) => p.replace(/\s*\n\s*/g, " "))
    : paragraphs
}
