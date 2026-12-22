import { describe, expect, it } from "vitest"
import { parseEmphasis, stripEmphasis } from "@/features/questions/emphasis"

/** Rendu lisible : `B`, `I`, `U` devant chaque passage en emphase. */
const read = (paragraph: string) =>
  parseEmphasis(paragraph).map(
    ({ text, bold, italic, underline }) =>
      `${bold ? "B" : ""}${italic ? "I" : ""}${underline ? "U" : ""}:${text}`,
  )

describe("parseEmphasis", () => {
  it("lit le gras, l'italique et le souligné", () => {
    expect(read("La **clé** est *B*, __jamais__ C.")).toEqual([
      ":La ",
      "B:clé",
      ": est ",
      "I:B",
      ":, ",
      "U:jamais",
      ": C.",
    ])
  })

  it("combine les emphases, imbriquées ou superposées", () => {
    expect(read("***a***")).toEqual(["BI:a"])
    expect(read("**__a__**")).toEqual(["BU:a"])
    expect(read("**a *b* c**")).toEqual(["B:a ", "BI:b", "B: c"])
    expect(read("***a** b*")).toEqual(["BI:a", "I: b"])
    expect(read("***a* b**")).toEqual(["BI:a", "B: b"])
    expect(read("**a *b***")).toEqual(["B:a ", "BI:b"])
  })

  it.each([
    "issues du STAR*D et d'autres essais",
    "est *plus sensible au chlore",
    "une **résistance croissante",
    "contre H. pylori* : FAUX. L'éradication de H. pylori* n'entraîne pas",
    "infection à ****Haemophilus influenzae",
    "Neisseria gonorrhoeae***",
    "2 * 3 * 4",
    "** a **",
    "2*3*4",
    "snake__case__nom",
    "a _b_ c",
    "**mot*",
    "****",
    "Glu <b>x</b> <script>",
  ])("laisse tel quel « %s »", (text) => {
    expect(read(text)).toEqual([`:${text}`])
  })

  it("s'ouvre après une apostrophe", () => {
    expect(read("l'*accord*")).toEqual([":l'", "I:accord"])
  })

  it("un marqueur au milieu d'un mot ne ferme rien", () => {
    expect(read("*L'essai STAR*D est positif*")).toEqual([
      "I:L'essai STAR*D est positif",
    ])
    expect(read("**hyper**kaliémie")).toEqual([":**hyper**kaliémie"])
  })

  it("traverse un retour simple", () => {
    expect(read("**a\nb**")).toEqual(["B:a\nb"])
  })
})

describe("stripEmphasis", () => {
  it("retire les marqueurs interprétés, garde les autres et les paragraphes", () => {
    expect(stripEmphasis("**La** *clé* du STAR*D\n\n\n__B__ [1].")).toBe(
      "La clé du STAR*D\n\n\nB [1].",
    )
  })

  it("n'apparie pas deux marqueurs de paragraphes différents", () => {
    expect(stripEmphasis("**a\n\nb**")).toBe("**a\n\nb**")
  })
})
