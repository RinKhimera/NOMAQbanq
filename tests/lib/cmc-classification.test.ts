import { describe, expect, it } from "vitest"
import {
  CARE_DIMENSIONS,
  CARE_DIMENSION_INFO,
  type CareDimension,
  PHYSICIAN_ACTIVITIES,
  PHYSICIAN_ACTIVITY_INFO,
  type PhysicianActivity,
  examPerformance,
  isClassified,
} from "@/lib/cmc-classification"

const q = (
  id: string,
  careDimension: CareDimension | null,
  physicianActivity: PhysicianActivity | null,
  keyWithheld?: true,
) => ({ _id: id, careDimension, physicianActivity, keyWithheld })

const right = { selected: "A", isCorrect: true }
const wrong = { selected: "B", isCorrect: false }

describe("classements du CMC", () => {
  it("liste les valeurs dans l'ordre du rapport du CMC", () => {
    expect(CARE_DIMENSIONS.map((d) => CARE_DIMENSION_INFO[d].label)).toEqual([
      "Promotion de la santé et prévention de la maladie",
      "Affections aiguës",
      "Affections chroniques",
      "Aspects psychosociaux",
    ])
    expect(
      PHYSICIAN_ACTIVITIES.map((a) => PHYSICIAN_ACTIVITY_INFO[a].label),
    ).toEqual([
      "Évaluation et diagnostic",
      "Prise en charge",
      "Communication",
      "Comportements professionnels",
    ])
  })

  it("tient pour classée une question qui porte dimension et activité", () => {
    expect(isClassified(q("a", "acute", "management"))).toBe(true)
    expect(isClassified(q("a", "acute", null))).toBe(false)
    expect(isClassified(q("a", null, "management"))).toBe(false)
    expect(isClassified({})).toBe(false)
  })
})

describe("examPerformance", () => {
  it("ne rend rien tant qu'une question de l'examen est à classer", () => {
    const questions = [q("a", "acute", "management"), q("b", "chronic", null)]
    expect(examPerformance(questions, { a: right, b: right })).toBeNull()
  })

  it("ne rend rien pour un examen sans question", () => {
    expect(examPerformance([], {})).toBeNull()
  })

  it("compte les réponses justes par dimension et par activité, dans l'ordre du CMC", () => {
    const questions = [
      q("a", "chronic", "communication"),
      q("b", "acute", "assessment"),
      q("c", "acute", "assessment"),
      q("d", "acute", "management"),
    ]
    const result = examPerformance(questions, {
      a: right,
      b: right,
      c: wrong,
      // d sans réponse : comptée fausse, comme dans le score de clôture
    })
    expect(result?.dimensions).toEqual([
      {
        key: "health_promotion",
        label: "Promotion de la santé et prévention de la maladie",
        correct: 0,
        total: 0,
        deferred: 0,
        percent: null,
      },
      {
        key: "acute",
        label: "Affections aiguës",
        correct: 1,
        total: 3,
        deferred: 0,
        percent: 33,
      },
      {
        key: "chronic",
        label: "Affections chroniques",
        correct: 1,
        total: 1,
        deferred: 0,
        percent: 100,
      },
      {
        key: "psychosocial",
        label: "Aspects psychosociaux",
        correct: 0,
        total: 0,
        deferred: 0,
        percent: null,
      },
    ])
    expect(
      result?.activities.map((r) => [r.key, r.correct, r.total, r.percent]),
    ).toEqual([
      ["assessment", 1, 2, 50],
      ["management", 0, 1, 0],
      ["communication", 1, 1, 100],
      ["professional", 0, 0, null],
    ])
  })

  it("sort une réponse à correction différée du numérateur et du dénominateur", () => {
    const questions = [
      q("a", "acute", "assessment"),
      q("b", "acute", "assessment", true),
    ]
    const result = examPerformance(questions, {
      a: right,
      b: { selected: "A" },
    })
    expect(result?.dimensions[1]).toMatchObject({ correct: 1, total: 1 })
    expect(result?.activities[0]).toMatchObject({ correct: 1, total: 1 })
  })

  it("n'affiche pas 0 % pour une valeur dont toutes les réponses sont différées", () => {
    const result = examPerformance([q("a", "acute", "assessment", true)], {
      a: { selected: "A" },
    })
    expect(result?.dimensions[1]).toMatchObject({
      total: 0,
      deferred: 1,
      percent: null,
    })
  })
})
