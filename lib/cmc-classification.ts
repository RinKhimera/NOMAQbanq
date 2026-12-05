import type { AnswerState } from "@/components/quiz/runner/types"
import { classify } from "@/lib/score"

/**
 * Classements du plan directeur du CMC (`CONTEXT.md`) : chaque question porte
 * une dimension des soins et une activité du médecin. Listes fermées, dans
 * l'ordre du rapport d'information supplémentaire de l'EACMC ; les enums
 * Postgres (`db/schema/enums.ts`) reprennent ces valeurs. Module pur, partagé
 * par le schéma, le serveur et les écrans.
 */

export const CARE_DIMENSIONS = [
  "health_promotion",
  "acute",
  "chronic",
  "psychosocial",
] as const
export type CareDimension = (typeof CARE_DIMENSIONS)[number]

export const PHYSICIAN_ACTIVITIES = [
  "assessment",
  "management",
  "communication",
  "professional",
] as const
export type PhysicianActivity = (typeof PHYSICIAN_ACTIVITIES)[number]

type ValueInfo = {
  label: string
  /** Libellé court, pour une pastille ou un bouton. */
  short: string
  /** Définition du CMC, mot pour mot. */
  definition: string
}

export const CARE_DIMENSION_INFO: Record<CareDimension, ValueInfo> = {
  health_promotion: {
    label: "Promotion de la santé et prévention de la maladie",
    short: "Promotion et prévention",
    definition:
      "Processus qui consiste à permettre aux gens d'accroître la maîtrise de leur santé et de ses déterminants, et d'améliorer ainsi leur santé. La prévention de la maladie englobe les mesures visant non seulement à prévenir l'apparition de la maladie, par exemple la diminution des facteurs de risque, mais aussi à enrayer la progression de la maladie et à en diminuer les conséquences une fois qu'elle est établie. Cela comprend entre autres le dépistage, les examens de santé périodiques, le maintien de la santé, l'éducation et la défense des patients, la santé communautaire et la santé des populations.",
  },
  acute: {
    label: "Affections aiguës",
    short: "Affections aiguës",
    definition:
      "Épisodes de maladie de courte durée, dans les limites de temps définies par le tableau clinique initial jusqu'à la transition des soins. Cette dimension comprend entre autres les affections urgentes, émergentes ou mettant la vie en danger, les nouvelles affections et l'exacerbation d'affections sous-jacentes.",
  },
  chronic: {
    label: "Affections chroniques",
    short: "Affections chroniques",
    definition:
      "Maladies de longue durée, comprenant entre autres les maladies à progression lente.",
  },
  psychosocial: {
    label: "Aspects psychosociaux",
    short: "Aspects psychosociaux",
    definition:
      "Tableaux cliniques ayant leur origine dans les déterminants sociaux et psychosociaux de la santé, ainsi que les répercussions de ceux-ci sur le bien-être ou la maladie. Ces déterminants comprennent entre autres les défis de la vie, la situation économique, la culture, de même que les répercussions du milieu social et physique du patient.",
  },
}

export const PHYSICIAN_ACTIVITY_INFO: Record<PhysicianActivity, ValueInfo> = {
  assessment: {
    label: "Évaluation et diagnostic",
    short: "Évaluation et diagnostic",
    definition:
      "Exploration de la maladie ou de l'affection, en utilisant le jugement clinique pour obtenir, interpréter et synthétiser l'information pertinente. Cela comprend entre autres l'anamnèse, l'examen physique et l'investigation.",
  },
  management: {
    label: "Prise en charge",
    short: "Prise en charge",
    definition:
      "Processus comprenant entre autres la production, la planification et l'organisation de soins sûrs et efficaces, en collaboration avec les patients, leur famille, les collectivités, les populations et d'autres professionnels (p. ex., recherche d'une compréhension commune, accord sur les problèmes et les objectifs des soins, gestion du temps et des ressources, répartition des rôles pour parvenir à des décisions communes de traitement, travail en équipe).",
  },
  communication: {
    label: "Communication",
    short: "Communication",
    definition:
      "Interactions avec les patients, leur famille, le personnel soignant, d'autres professionnels, les collectivités et les populations. Les éléments de la communication comprennent entre autres le développement d'une relation, la collaboration intraprofessionnelle et interprofessionnelle en matière de soins, l'éducation, la communication verbale (p. ex., grâce à l'entrevue centrée sur le patient et à l'écoute active), la communication non verbale et écrite, l'obtention d'un consentement éclairé ainsi que la divulgation d'incidents touchant la sécurité du patient.",
  },
  professional: {
    label: "Comportements professionnels",
    short: "Comportements professionnels",
    definition:
      "Attitudes, connaissances et habiletés fondées sur des compétences administratives cliniques ou médicales, la communication, la déontologie, de même que sur des obligations sociales et juridiques. L'application sage de ces comportements témoigne d'un engagement envers l'excellence, le respect, l'intégrité, l'empathie, la responsabilité et l'altruisme dans le contexte du système canadien de soins de santé. De plus, les comportements professionnels du médecin comprennent entre autres la conscience de soi, la réflexion, l'apprentissage permanent, le leadership, les habitudes de recherche et le souci de sa propre santé pour une pratique durable.",
  },
}

export const isCareDimension = (value: unknown): value is CareDimension =>
  CARE_DIMENSIONS.includes(value as CareDimension)

export const isPhysicianActivity = (
  value: unknown,
): value is PhysicianActivity =>
  PHYSICIAN_ACTIVITIES.includes(value as PhysicianActivity)

/** Classement d'une question ; `null` ou absent = à classer sur cet axe. */
export type Classification = {
  careDimension?: CareDimension | null
  physicianActivity?: PhysicianActivity | null
}

type Classified = {
  careDimension: CareDimension
  physicianActivity: PhysicianActivity
}

/** Une question à classer est celle à qui il manque la dimension ou l'activité. */
export const isClassified = <T extends Classification>(
  question: T,
): question is T & Classified =>
  !!question.careDimension && !!question.physicianActivity

export type PerformanceRow<K extends string = string> = {
  key: K
  label: string
  correct: number
  total: number
  /** Réponses à correction différée, hors `total`. */
  deferred: number
  /** Au plancher, comme les résultats par domaine ; `null` sans question corrigeable. */
  percent: number | null
}

export type ExamPerformance = {
  dimensions: PerformanceRow<CareDimension>[]
  activities: PerformanceRow<PhysicianActivity>[]
}

type PerformanceQuestion = Classification & {
  _id: string
  keyWithheld?: true
}

type Tally = { correct: number; total: number; deferred: number }

const rowsOf = <K extends string>(
  keys: readonly K[],
  info: Record<K, ValueInfo>,
  counts: Map<string, Tally>,
): PerformanceRow<K>[] =>
  keys.map((key) => {
    const { correct, total, deferred } = counts.get(key) ?? {
      correct: 0,
      total: 0,
      deferred: 0,
    }
    return {
      key,
      label: info[key].label,
      correct,
      total,
      deferred,
      percent: total > 0 ? Math.floor((correct / total) * 100) : null,
    }
  })

/**
 * Rendement d'une tentative d'examen par dimension des soins et par activité
 * du médecin, dans l'ordre du CMC. `null` tant qu'une question de l'examen est
 * à classer : un rendement partiel ne se compare à rien. Une réponse à
 * correction différée n'entre ni au numérateur ni au dénominateur ; une
 * question sans réponse compte fausse, comme dans le score de clôture.
 */
export const examPerformance = (
  questions: readonly PerformanceQuestion[],
  answers: Record<string, AnswerState>,
): ExamPerformance | null => {
  if (questions.length === 0) return null
  const dimensions = new Map<string, Tally>()
  const activities = new Map<string, Tally>()
  const count = (
    acc: Map<string, Tally>,
    key: string,
    outcome: ReturnType<typeof classify>,
  ) => {
    const entry = acc.get(key) ?? { correct: 0, total: 0, deferred: 0 }
    if (outcome === "withheld") entry.deferred++
    else {
      entry.total++
      if (outcome === "correct") entry.correct++
    }
    acc.set(key, entry)
  }
  for (const question of questions) {
    if (!isClassified(question)) return null
    const outcome = classify(question, answers[question._id])
    count(dimensions, question.careDimension, outcome)
    count(activities, question.physicianActivity, outcome)
  }
  return {
    dimensions: rowsOf(CARE_DIMENSIONS, CARE_DIMENSION_INFO, dimensions),
    activities: rowsOf(
      PHYSICIAN_ACTIVITIES,
      PHYSICIAN_ACTIVITY_INFO,
      activities,
    ),
  }
}
