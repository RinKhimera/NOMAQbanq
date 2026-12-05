import { eq, inArray } from "drizzle-orm"
import { beforeAll, describe, expect, it, vi } from "vitest"
import { db } from "@/db"
import { questionExplanations, questions, user } from "@/db/schema"
import {
  classifyQuestion,
  createQuestion,
  updateQuestion,
} from "@/features/questions/actions"
import {
  getClassificationQueue,
  getQuestionById,
  getQuestionList,
  getQuestionTabCounts,
  getQuestionsForExport,
} from "@/features/questions/dal"
import { requireRole } from "@/lib/auth-guards"
import type { CareDimension, PhysicianActivity } from "@/lib/cmc-classification"
import { createId } from "@/lib/ids"
import { TEST_OBJECTIVE_ID, objectiveIdFor } from "../helpers/objective"
import { seedExam } from "../helpers/seed-exam"

vi.mock("@/lib/auth-guards", () => ({
  requireRole: vi.fn(),
  requireSession: vi.fn(),
}))
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

const DOMAIN = "Domaine classement"
const OTHER_DOMAIN = "Autre domaine classement"
const ADMIN_ID = createId()

const payload = {
  question: "Q classement",
  options: ["A", "B", "C", "D"],
  correctAnswer: "A",
  explanation: "Exp",
  objectiveId: TEST_OBJECTIVE_ID,
  domain: "Autres",
  careDimension: "acute" as const,
  physicianActivity: "management" as const,
}

const seed = async (opts: {
  label: string
  domain?: string
  objective?: string
  careDimension?: CareDimension | null
  physicianActivity?: PhysicianActivity | null
}) => {
  const id = createId()
  await db.insert(questions).values({
    id,
    question: `Énoncé ${opts.label}`,
    correctAnswer: "A",
    options: ["A", "B", "C", "D"],
    objectiveId: await objectiveIdFor(opts.objective ?? "Toux"),
    domain: opts.domain ?? DOMAIN,
    careDimension: opts.careDimension ?? null,
    physicianActivity: opts.physicianActivity ?? null,
  })
  await db
    .insert(questionExplanations)
    .values({ questionId: id, explanation: "E", references: ["R"] })
  return id
}

const classificationOf = async (id: string) => {
  const [row] = await db
    .select({
      careDimension: questions.careDimension,
      physicianActivity: questions.physicianActivity,
    })
    .from(questions)
    .where(eq(questions.id, id))
  return row
}

const ids = {} as Record<
  "classified" | "half" | "bare" | "bareOther" | "elsewhere",
  string
>

beforeAll(async () => {
  vi.mocked(requireRole).mockResolvedValue({
    user: { id: ADMIN_ID, role: "admin" },
  } as never)
  await db.insert(user).values({
    id: ADMIN_ID,
    name: "Admin classement",
    email: "classement@test.invalid",
    role: "admin",
  })
  ids.classified = await seed({
    label: "classée",
    careDimension: "chronic",
    physicianActivity: "communication",
  })
  ids.half = await seed({
    label: "à moitié",
    objective: "Dyspnée",
    careDimension: "acute",
  })
  ids.bare = await seed({ label: "nue", objective: "Toux" })
  ids.bareOther = await seed({ label: "nue bis", objective: "Dyspnée" })
  ids.elsewhere = await seed({ label: "ailleurs", domain: OTHER_DOMAIN })
})

describe("créer et modifier une question exige son classement", () => {
  it("refuse une création sans dimension ou sans activité", async () => {
    const noDimension = { ...payload, careDimension: undefined }
    const noActivity = { ...payload, physicianActivity: undefined }
    expect(await createQuestion(noDimension as never)).toEqual({
      success: false,
      error: "La dimension des soins est requise",
    })
    expect(await createQuestion(noActivity as never)).toEqual({
      success: false,
      error: "L'activité du médecin est requise",
    })
  })

  it("refuse une valeur hors des listes du CMC", async () => {
    const res = await createQuestion({
      ...payload,
      careDimension: "inconnue",
    } as never)
    expect(res.success).toBe(false)
  })

  it("enregistre le classement à la création", async () => {
    const res = await createQuestion({ ...payload })
    if (!res.success) throw new Error(res.error)
    expect(await getQuestionById(res.id)).toMatchObject({
      careDimension: "acute",
      physicianActivity: "management",
    })
  })

  it("modifier une question à classer oblige à la classer", async () => {
    const id = await seed({ label: "ancienne", domain: "Autres" })
    const noDimension = { ...payload, careDimension: undefined }
    expect(await updateQuestion({ ...noDimension, id } as never)).toEqual({
      success: false,
      error: "La dimension des soins est requise",
    })
    expect(
      await updateQuestion({
        ...payload,
        id,
        careDimension: "psychosocial",
        physicianActivity: "professional",
      }),
    ).toEqual({ success: true })
    expect(await classificationOf(id)).toEqual({
      careDimension: "psychosocial",
      physicianActivity: "professional",
    })
  })
})

describe("classifyQuestion", () => {
  it("classe la question sans toucher à son contenu", async () => {
    const id = await seed({ label: "à classer vite", domain: "Autres" })
    expect(
      await classifyQuestion({
        id,
        careDimension: "health_promotion",
        physicianActivity: "assessment",
      }),
    ).toEqual({ success: true })
    expect(await getQuestionById(id)).toMatchObject({
      question: "Énoncé à classer vite",
      correctAnswer: "A",
      careDimension: "health_promotion",
      physicianActivity: "assessment",
    })
  })

  it("refuse un classement incomplet ou une question introuvable", async () => {
    const id = await seed({ label: "incomplète", domain: "Autres" })
    const incomplete = await classifyQuestion({
      id,
      careDimension: "acute",
    } as never)
    expect(incomplete.success).toBe(false)
    expect(await classificationOf(id)).toEqual({
      careDimension: null,
      physicianActivity: null,
    })
    expect(
      await classifyQuestion({
        id: "inconnue",
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual({ success: false, error: "Question introuvable" })
  })

  it("classe une question figée par un examen en cours", async () => {
    const id = await seed({ label: "figée", domain: "Autres" })
    const now = Date.now()
    await seedExam({
      title: "Examen en cours (classement)",
      createdBy: ADMIN_ID,
      startDate: now - 3600_000,
      endDate: now + 3600_000,
      questionIds: [id],
    })
    expect(
      await classifyQuestion({
        id,
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual({ success: true })
  })

  it("garde la clé confirmée : le classement n'est ni l'énoncé, ni les choix, ni la clé", async () => {
    const id = await seed({ label: "confirmée", domain: "Autres" })
    const confirmedAt = new Date("2026-01-01T00:00:00Z")
    await db
      .update(questions)
      .set({ keyConfirmedAt: confirmedAt, keyConfirmedAnswerCount: 12 })
      .where(eq(questions.id, id))
    await classifyQuestion({
      id,
      careDimension: "acute",
      physicianActivity: "management",
    })
    const [row] = await db
      .select({ at: questions.keyConfirmedAt })
      .from(questions)
      .where(eq(questions.id, id))
    expect(row.at).toEqual(confirmedAt)
  })

  it("garde la date de modification : la question n'a pas changé", async () => {
    const id = await seed({ label: "datée", domain: "Autres" })
    const updatedAt = new Date("2026-02-03T04:05:06Z")
    await db.update(questions).set({ updatedAt }).where(eq(questions.id, id))
    expect(
      await classifyQuestion({
        id,
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual({ success: true })
    const [row] = await db
      .select({ updatedAt: questions.updatedAt })
      .from(questions)
      .where(eq(questions.id, id))
    expect(row.updatedAt).toEqual(updatedAt)
  })
})

describe("liste des questions : classement", () => {
  const listIds = async (filters: Parameters<typeof getQuestionList>[0]) =>
    (
      await getQuestionList({ domain: DOMAIN, limit: 20, ...filters })
    ).items.map((q) => q.id)

  it("compte les questions à classer : dimension ou activité manquante", async () => {
    const counts = await getQuestionTabCounts({ domain: DOMAIN })
    expect(counts).toMatchObject({ all: 4, unclassified: 3 })
  })

  it("l'onglet « Sans classement » ne garde que les questions à classer, et son total", async () => {
    const page = await getQuestionList({
      domain: DOMAIN,
      limit: 20,
      unclassified: true,
    })
    expect(page.items.map((q) => q.id).toSorted()).toEqual(
      [ids.half, ids.bare, ids.bareOther].toSorted(),
    )
    expect(page.total).toBe(3)
  })

  it("filtre par dimension des soins et par activité du médecin", async () => {
    expect(await listIds({ careDimension: "acute" })).toEqual([ids.half])
    expect(await listIds({ physicianActivity: "communication" })).toEqual([
      ids.classified,
    ])
    expect(
      await listIds({
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual([])
  })

  it("chaque ligne porte son classement", async () => {
    const page = await getQuestionList({
      domain: DOMAIN,
      limit: 20,
      careDimension: "chronic",
    })
    expect(page.items[0]).toMatchObject({
      id: ids.classified,
      careDimension: "chronic",
      physicianActivity: "communication",
    })
  })

  it("l'export porte les deux classements et suit leurs filtres", async () => {
    const rows = await getQuestionsForExport({
      domain: DOMAIN,
      careDimension: "chronic",
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      id: ids.classified,
      careDimension: "chronic",
      physicianActivity: "communication",
    })
    const unclassified = await getQuestionsForExport({
      domain: DOMAIN,
      unclassified: true,
    })
    expect(unclassified).toHaveLength(3)
    expect(unclassified.every((r) => r.physicianActivity === null)).toBe(true)
  })
})

describe("file des questions à classer", () => {
  it("livre les questions à classer d'un domaine, regroupées par objectif, avec l'avancement", async () => {
    const queue = await getClassificationQueue({ domain: DOMAIN })
    expect(queue.items.map((q) => [q.id, q.objectifCMC])).toEqual(
      [
        [ids.half, "Dyspnée"],
        [ids.bareOther, "Dyspnée"],
        [ids.bare, "Toux"],
      ].toSorted(
        (a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]),
      ),
    )
    expect(queue.progress).toEqual({ classified: 1, total: 4 })
    expect(queue.remaining).toBe(3)
    const half = queue.items.find((q) => q.id === ids.half)
    expect(half).toMatchObject({
      question: "Énoncé à moitié",
      options: ["A", "B", "C", "D"],
      correctAnswer: "A",
      domain: DOMAIN,
      careDimension: "acute",
      physicianActivity: null,
    })
  })

  it("saute les questions passées", async () => {
    const all = await getClassificationQueue({ domain: DOMAIN })
    const skipped = await getClassificationQueue({ domain: DOMAIN, skip: 2 })
    expect(skipped.items.map((q) => q.id)).toEqual([all.items[2].id])
    expect(skipped.remaining).toBe(3)
  })

  it("livre 25 questions par lot, et la suite au-delà des questions passées", async () => {
    const domain = "Domaine à lots"
    for (let i = 0; i < 27; i++) await seed({ label: `lot ${i}`, domain })
    const first = await getClassificationQueue({ domain })
    expect(first.items).toHaveLength(25)
    expect(first.remaining).toBe(27)
    const rest = await getClassificationQueue({ domain, skip: 25 })
    expect(rest.items).toHaveLength(2)
    expect(first.items.map((q) => q.id)).not.toContain(rest.items[0].id)
  })

  it("garde une question supprimée qu'un examen contient encore, et permet de la classer", async () => {
    const domain = "Domaine des supprimées"
    const kept = await seed({ label: "supprimée en examen", domain })
    const gone = await seed({ label: "supprimée hors examen", domain })
    await seedExam({
      title: "Examen clos (classement)",
      createdBy: ADMIN_ID,
      startDate: Date.now() - 7200_000,
      endDate: Date.now() - 3600_000,
      questionIds: [kept],
    })
    await db
      .update(questions)
      .set({ deletedAt: new Date() })
      .where(inArray(questions.id, [kept, gone]))

    const queue = await getClassificationQueue({ domain })
    expect(queue.items.map((q) => [q.id, q.deleted])).toEqual([[kept, true]])
    expect(queue.remaining).toBe(1)
    expect(queue.progress).toEqual({ classified: 0, total: 1 })

    expect(
      await classifyQuestion({
        id: gone,
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual({ success: false, error: "Question introuvable" })
    expect(
      await classifyQuestion({
        id: kept,
        careDimension: "acute",
        physicianActivity: "management",
      }),
    ).toEqual({ success: true })
    expect((await getClassificationQueue({ domain })).progress).toEqual({
      classified: 1,
      total: 1,
    })
  })

  it("sans domaine, couvre toute la banque", async () => {
    const [all, here, elsewhere] = await Promise.all([
      getClassificationQueue({}),
      getClassificationQueue({ domain: DOMAIN }),
      getClassificationQueue({ domain: OTHER_DOMAIN }),
    ])
    expect(elsewhere.items.map((q) => q.id)).toEqual([ids.elsewhere])
    expect(all.remaining).toBeGreaterThanOrEqual(
      here.remaining + elsewhere.remaining,
    )
  })
})
