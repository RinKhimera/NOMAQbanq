import { and, eq, inArray, sql } from "drizzle-orm"
import { beforeAll, describe, expect, it } from "vitest"
import { db } from "@/db"
import {
  examAnswers,
  examParticipations,
  questions,
  trainingSessionItems,
  trainingSessions,
  user,
} from "@/db/schema"
import {
  type ScoreReader,
  participationAnswerCount,
  participationScore,
  participationScoreWithheldBy,
  trainingSessionAnswerCount,
  trainingSessionScore,
} from "@/features/attempts/readable-score"
import { createId } from "@/lib/ids"
import { PASS_THRESHOLD } from "@/lib/score"
import { TEST_OBJECTIVE_ID } from "../helpers/objective"
import { seedExam } from "../helpers/seed-exam"

// La règle du score retenu, prouvée à l'interface de son module : chaque
// lecteur (`{ viewer }`, "owner", "raw") sur chaque tentative. Les tests des
// DAL qui la consomment ne prouvent que leur câblage.
const DAY = 24 * 60 * 60 * 1000
const OWNER = { id: createId(), role: "user" as const }
const PEER = { id: createId(), role: "user" as const }
const ADMIN = { id: createId(), role: "admin" as const }

// q0 : partagée avec l'examen ouvert ; q1 : examen clos seul ; q2 : témoin.
const [q0, q1, q2] = [createId(), createId(), createId()]
const OPEN_TITLE = "Examen ouvert"

const exam = {
  /** Ouvert, contient q0 : il retient toute réponse à q0 de ses participants. */
  open: "",
  /** Ouvert, contient q1 : PEER y a une participation sans aucune réponse. */
  openEmpty: "",
  /** Clos, contient q0 : retenu par la réponse à q0 de qui passe l'examen ouvert. */
  closedShared: "",
  /** Clos, sans question partagée : lisible. */
  closedAlone: "",
  /** Clos, contient q0, mais q0 n'y a reçu aucune réponse : lisible. */
  closedUnanswered: "",
}
const series = {
  /** q0 répondue : retenue. */
  shared: createId(),
  /** q2 répondue : lisible. */
  alone: createId(),
  /** q0 tirée, sans réponse : lisible. */
  unanswered: createId(),
  /** Close sans score enregistré : `null` pour tout lecteur, jamais `0`. */
  unscored: createId(),
}

const participate = async (
  examId: string,
  userId: string,
  score: number,
  answers: { questionId: string; selectedAnswer: string | null }[],
) => {
  const id = createId()
  await db.insert(examParticipations).values({
    id,
    examId,
    userId,
    status: "completed",
    score,
    startedAt: new Date(Date.now() - 2000),
    completedAt: new Date(Date.now() - 1000),
  })
  if (answers.length > 0) {
    await db.insert(examAnswers).values(
      answers.map((a) => ({
        participationId: id,
        questionId: a.questionId,
        selectedAnswer: a.selectedAnswer,
        isCorrect: a.selectedAnswer === "A",
      })),
    )
  }
}

const train = async (
  id: string,
  score: number | null,
  questionId: string,
  selectedAnswer: string | null,
) => {
  const now = Date.now()
  await db.insert(trainingSessions).values({
    id,
    userId: OWNER.id,
    status: "completed",
    questionCount: 1,
    score,
    startedAt: new Date(now - DAY),
    completedAt: new Date(now - DAY + 1000),
    expiresAt: new Date(now + DAY),
  })
  await db.insert(trainingSessionItems).values({
    sessionId: id,
    questionId,
    position: 0,
    selectedAnswer,
    isCorrect: selectedAnswer === null ? null : selectedAnswer === "A",
  })
}

beforeAll(async () => {
  await db.insert(user).values(
    [OWNER, PEER, ADMIN].map(({ id }) => ({
      id,
      name: "IT score",
      email: `score-${id}@test.invalid`,
    })),
  )
  await db.insert(questions).values(
    [q0, q1, q2].map((id, i) => ({
      id,
      question: `Q ${i} ?`,
      correctAnswer: "A",
      options: ["A", "B", "C", "D"],
      objectiveId: TEST_OBJECTIVE_ID,
      domain: "SCORE",
    })),
  )

  const now = Date.now()
  const seed = (title: string, questionIds: string[], closed: boolean) =>
    seedExam({
      title,
      createdBy: ADMIN.id,
      startDate: now - 3 * DAY,
      endDate: closed ? now - DAY : now + DAY,
      questionIds,
    })
  exam.open = await seed(OPEN_TITLE, [q0], false)
  exam.openEmpty = await seed("Ouvert sans réponse", [q1], false)
  exam.closedShared = await seed("Clos partagé", [q0, q1], true)
  exam.closedAlone = await seed("Clos seul", [q2], true)
  exam.closedUnanswered = await seed("Clos sans réponse", [q0], true)

  const a = (questionId: string, selectedAnswer: string | null = "A") => ({
    questionId,
    selectedAnswer,
  })
  await participate(exam.open, OWNER.id, 100, [a(q0)])
  await participate(exam.open, ADMIN.id, 60, [a(q0)])
  await participate(exam.openEmpty, PEER.id, 0, [])
  await participate(exam.closedShared, OWNER.id, 50, [a(q0), a(q1, "B")])
  // PEER a répondu à q0 lui aussi, mais ne passe pas l'examen ouvert.
  await participate(exam.closedShared, PEER.id, 80, [a(q0)])
  await participate(exam.closedAlone, OWNER.id, 70, [a(q2)])
  // Ni une ligne sans réponse ni une réponse vide ne comptent comme données.
  await participate(exam.closedUnanswered, OWNER.id, 0, [a(q0, "")])
  await participate(exam.closedUnanswered, PEER.id, 0, [a(q0, null)])

  await train(series.shared, 40, q0, "A")
  await train(series.alone, 90, q2, "A")
  await train(series.unanswered, 0, q0, null)
  await train(series.unscored, null, q2, "A")
})

const examNames = () =>
  new Map(Object.entries(exam).map(([name, id]) => [id, name]))

/** `{ nomExamen: score }` des participations de `userId`, lues par `reader`. */
const participationScores = async (reader: ScoreReader, userId: string) => {
  const names = examNames()
  const rows = await db
    .select({
      examId: examParticipations.examId,
      score: participationScore(reader),
    })
    .from(examParticipations)
    .where(eq(examParticipations.userId, userId))
  return Object.fromEntries(rows.map((r) => [names.get(r.examId), r.score]))
}

/** `{ nomSérie: score }` des séries d'OWNER, lues par `reader`. */
const sessionScores = async (reader: Exclude<ScoreReader, "owner">) => {
  const names = new Map(Object.entries(series).map(([name, id]) => [id, name]))
  const rows = await db
    .select({ id: trainingSessions.id, score: trainingSessionScore(reader) })
    .from(trainingSessions)
    .where(eq(trainingSessions.userId, OWNER.id))
  return Object.fromEntries(rows.map((r) => [names.get(r.id), r.score]))
}

const RAW_OWNER = {
  open: 100,
  closedShared: 50,
  closedAlone: 70,
  closedUnanswered: 0,
}
const WITHHELD_OWNER = { ...RAW_OWNER, open: null, closedShared: null }

describe("score d'une participation", () => {
  it("{ viewer } : retenu par l'examen propre ouvert et par une réponse partagée avec un examen ouvert", async () => {
    expect(await participationScores({ viewer: OWNER }, OWNER.id)).toEqual(
      WITHHELD_OWNER,
    )
  })

  it("{ viewer } : retenu par l'examen propre ouvert seul, sans aucune réponse donnée", async () => {
    // Un `0` enregistré, lu pendant la fenêtre, afficherait « 0 % ».
    expect(await participationScores({ viewer: PEER }, PEER.id)).toEqual({
      openEmpty: null,
      closedShared: 80,
      closedUnanswered: 0,
    })
  })

  it("{ viewer } admin : jamais retenu, même sur sa participation à l'examen ouvert", async () => {
    expect(await participationScores({ viewer: ADMIN }, ADMIN.id)).toEqual({
      open: 60,
    })
  })

  it("owner : la retenue suit le propriétaire de chaque ligne, pas le lecteur", async () => {
    expect(await participationScores("owner", OWNER.id)).toEqual(WITHHELD_OWNER)
    // Même examen clos, même question répondue : PEER ne passe pas l'examen
    // ouvert, son score se lit.
    expect(await participationScores("owner", PEER.id)).toEqual({
      openEmpty: null,
      closedShared: 80,
      closedUnanswered: 0,
    })
    // Un admin qui passe l'examen ouvert est retenu comme un candidat.
    expect(await participationScores("owner", ADMIN.id)).toEqual({ open: null })
  })

  it("raw : le score enregistré, jamais retenu", async () => {
    expect(await participationScores("raw", OWNER.id)).toEqual(RAW_OWNER)
    expect(await participationScores("raw", PEER.id)).toEqual({
      openEmpty: 0,
      closedShared: 80,
      closedUnanswered: 0,
    })
  })

  it("agrégats sur la projection : un score retenu sort de la moyenne et des comptes", async () => {
    const score = participationScore({ viewer: OWNER })
    const [agg] = await db
      .select({
        average: sql<string | null>`avg(${score})`,
        graded: sql<number>`count(${score})`.mapWith(Number),
        passed:
          sql<number>`count(*) filter (where ${score} >= ${PASS_THRESHOLD})`.mapWith(
            Number,
          ),
        total: sql<number>`count(*)`.mapWith(Number),
      })
      .from(examParticipations)
      .where(eq(examParticipations.userId, OWNER.id))
    // 70 et 0 lisibles ; 100 et 50 retenus n'entrent nulle part.
    expect(Number(agg.average)).toBe(35)
    expect(agg).toMatchObject({ graded: 2, passed: 1, total: 4 })
  })

  it("agrégat sans score lisible : la moyenne est null, jamais 0", async () => {
    const score = participationScore({ viewer: OWNER })
    const [agg] = await db
      .select({
        average: sql<string | null>`avg(${score})`,
        graded: sql<number>`count(${score})`.mapWith(Number),
      })
      .from(examParticipations)
      .where(
        and(
          eq(examParticipations.userId, OWNER.id),
          inArray(examParticipations.examId, [exam.open, exam.closedShared]),
        ),
      )
    expect(agg).toEqual({ average: null, graded: 0 })
  })

  it("titre de l'examen qui retient : l'autre examen ouvert, jamais l'examen propre", async () => {
    const names = examNames()
    const titles = async (viewer: typeof OWNER | typeof ADMIN) => {
      const rows = await db
        .select({
          examId: examParticipations.examId,
          withheldBy: participationScoreWithheldBy(viewer),
        })
        .from(examParticipations)
        .where(eq(examParticipations.userId, OWNER.id))
      return Object.fromEntries(
        rows.map((r) => [names.get(r.examId), r.withheldBy]),
      )
    }
    expect(await titles(OWNER)).toEqual({
      open: null,
      closedShared: OPEN_TITLE,
      closedAlone: null,
      closedUnanswered: null,
    })
    expect(await titles(ADMIN)).toEqual({
      open: null,
      closedShared: null,
      closedAlone: null,
      closedUnanswered: null,
    })
  })

  it("réponses données : ni une réponse vide ni une ligne sans réponse", async () => {
    const names = examNames()
    const rows = await db
      .select({
        examId: examParticipations.examId,
        userId: examParticipations.userId,
        answered: participationAnswerCount().mapWith(Number),
      })
      .from(examParticipations)
      .where(
        inArray(examParticipations.examId, [
          exam.closedShared,
          exam.closedUnanswered,
        ]),
      )
    const count = (name: keyof typeof exam, userId: string) =>
      rows.find((r) => names.get(r.examId) === name && r.userId === userId)
        ?.answered
    expect(count("closedShared", OWNER.id)).toBe(2)
    expect(count("closedUnanswered", OWNER.id)).toBe(0)
    expect(count("closedUnanswered", PEER.id)).toBe(0)
  })
})

describe("score d'une session d'entraînement", () => {
  const RAW = { shared: 40, alone: 90, unanswered: 0, unscored: null }
  const WITHHELD = { ...RAW, shared: null }

  it("{ viewer } : retenu par une réponse à une question d'un examen ouvert que le lecteur passe", async () => {
    expect(await sessionScores({ viewer: OWNER })).toEqual(WITHHELD)
  })

  it("{ viewer } admin et raw : le score enregistré", async () => {
    expect(await sessionScores({ viewer: ADMIN })).toEqual(RAW)
    expect(await sessionScores("raw")).toEqual(RAW)
  })

  it("réponses données : une question tirée sans réponse n'en est pas une", async () => {
    const rows = await db
      .select({
        id: trainingSessions.id,
        answered: trainingSessionAnswerCount().mapWith(Number),
      })
      .from(trainingSessions)
      .where(eq(trainingSessions.userId, OWNER.id))
    const count = (id: string) => rows.find((r) => r.id === id)?.answered
    expect(count(series.shared)).toBe(1)
    expect(count(series.unanswered)).toBe(0)
  })
})
