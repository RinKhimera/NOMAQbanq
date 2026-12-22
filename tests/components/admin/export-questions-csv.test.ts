import { describe, expect, it } from "vitest"
import { read, utils } from "xlsx"
import { questionsCsvLines } from "@/app/(admin)/admin/questions/_components/questions-csv"
import type { QuestionExportRow } from "@/features/questions/dal"

const row: QuestionExportRow = {
  id: "q1",
  question: "Une question, avec virgule ?",
  options: ["A", "B"],
  correctAnswer: "A",
  explanation: "Explication",
  references: ["Réf 1"],
  objectifCMC: "Sang dans les urines, hématurie",
  domain: "Urologie, néphrologie",
  careDimension: null,
  physicianActivity: null,
  hasImages: false,
  imagesCount: 0,
  createdAt: 0,
  answerCount: 9,
  successRate: null,
}

const parse = (lines: string[]) =>
  utils.sheet_to_json<Record<string, unknown>>(
    read(lines.join("\n"), { type: "string" }).Sheets.Sheet1,
    { defval: "" },
  )

describe("questionsCsvLines", () => {
  it("une virgule dans le domaine ou l'objectif ne décale pas les colonnes", () => {
    const [parsed] = parse(questionsCsvLines([row]))
    expect(parsed).toMatchObject({
      Domaine: "Urologie, néphrologie",
      "Objectif CMC": "Sang dans les urines, hématurie",
      "Réussite (%)": "",
      Réponses: 9,
    })
  })
})

describe("questionsCsvLines : emphase", () => {
  it("retire les marqueurs d'emphase, garde un astérisque isolé", () => {
    const [parsed] = parse(
      questionsCsvLines([
        { ...row, explanation: "**La** *clé* est __B__, essai STAR*D" },
      ]),
    )
    expect(parsed.Explication).toBe("La clé est B, essai STAR*D")
  })
})

describe("questionsCsvLines : classement du CMC", () => {
  it("deux colonnes en clair, vides pour une question à classer", () => {
    const [classified, bare] = parse(
      questionsCsvLines([
        { ...row, careDimension: "acute", physicianActivity: "assessment" },
        row,
      ]),
    )
    expect(classified).toMatchObject({
      "Dimension des soins": "Affections aiguës",
      "Activité du médecin": "Évaluation et diagnostic",
      "Réussite (%)": "",
      Réponses: 9,
    })
    expect(bare).toMatchObject({
      "Dimension des soins": "",
      "Activité du médecin": "",
    })
  })
})
