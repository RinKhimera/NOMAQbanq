import { type SQL, sql } from "drizzle-orm"
import "server-only"
import { examParticipations, trainingSessions } from "@/db/schema"
import {
  type LockUser,
  scoreWithheldFor,
  scoreWithheldForOwner,
  withholdingExamTitle,
} from "../questions/answer-key-lock"

/**
 * Lecture du score d'une tentative (`CONTEXT.md` : score retenu). Le score
 * enregistré compte les réponses en correction différée : toute lecture passe
 * par ici, qui le rend `null` tant qu'il est retenu. La colonne `score` ne se
 * lit nulle part ailleurs (`tests/architecture/attempt-score-reads.test.ts`).
 *
 * Qui lit décide de la retenue :
 *
 * | lecteur      | retenu quand                                | usages                                  |
 * | ------------ | ------------------------------------------- | --------------------------------------- |
 * | `{ viewer }` | ce lecteur est sous verrou                  | mes examens, mes séries, une copie      |
 * | `"owner"`    | le propriétaire de la ligne est sous verrou | classement, percentile, courriel, suivi |
 * | `"raw"`      | jamais                                      | lecture admin, agrégat de plateforme    |
 *
 * `{ viewer }` vaut pour une ligne que ce lecteur a le droit de lire : la
 * sienne, ou celle d'autrui s'il est admin (jamais sous verrou, il lit le
 * score brut). Un étudiant ne s'y passe jamais pour la ligne d'un autre : le
 * verrou serait évalué sur lui, pas sur le propriétaire. Le suivi admin y
 * passe l'étudiant consulté pour rejouer sa lecture, telle qu'il la voit
 * lui-même. `"owner"` retient même pour un lecteur admin : il montre ce que
 * voit le candidat.
 *
 * La retenue se juge à l'horloge de Postgres (`now()`), le masquage de la
 * correction à celle de Node (`lockFor`) : à l'instant où un examen ferme,
 * l'écart entre les deux horloges peut rendre un score retenu à côté d'une
 * correction ouverte, ou l'inverse. Accepté : la fenêtre est cet écart.
 *
 * Un agrégat s'écrit sur la projection, sans filtre à part : `avg` et
 * `count(expr)` ignorent un `null`, et `null >= seuil` n'est pas vrai. Une
 * moyenne sans score lisible reste donc `null`, jamais `0`.
 *
 * Le décompte des réponses données vit ici aussi : c'est la sous-requête que
 * lit la retenue, et « réponse donnée » n'a ainsi qu'une définition par type de
 * tentative.
 *
 * Les fragments se construisent à l'appel : un test unitaire qui remplace
 * `@/db/schema` par une partie de ses tables charge ce module sans casser.
 */
export type ScoreReader = { viewer: LockUser } | "owner" | "raw"

type AttemptColumns = {
  score: SQL
  ownerId: SQL
  /** Questions RÉPONDUES de la ligne lue, corrélées à elle. */
  answered: SQL
  /** Examen propre : retient le score tant qu'il est ouvert, réponses ou non. */
  ownExamId?: SQL
}

// Chaque colonne dans son propre `sql` : placée directement dans le gabarit
// d'un champ, Drizzle la rend sans préfixe dans un select mono-table, et une
// corrélation se lierait alors à la table de la sous-requête.
const participation = (): AttemptColumns & { ownExamId: SQL } => ({
  score: sql`${examParticipations.score}`,
  ownerId: sql`${examParticipations.userId}`,
  answered: sql`
    select a.question_id
      from exam_answers a
     where a.participation_id = ${examParticipations.id}
       and a.selected_answer is not null
       and a.selected_answer <> ''`,
  ownExamId: sql`${examParticipations.examId}`,
})

const trainingSession = (): AttemptColumns => ({
  score: sql`${trainingSessions.score}`,
  ownerId: sql`${trainingSessions.userId}`,
  answered: sql`
    select i.question_id
      from training_session_items i
     where i.session_id = ${trainingSessions.id}
       and i.selected_answer is not null
       and i.selected_answer <> ''`,
})

const read = (attempt: AttemptColumns, reader: ScoreReader) => {
  if (reader === "raw") return attempt.score
  const withheld =
    reader === "owner"
      ? scoreWithheldForOwner(
          attempt.ownerId,
          attempt.answered,
          attempt.ownExamId,
        )
      : scoreWithheldFor(reader.viewer, attempt.answered, attempt.ownExamId)
  return sql`case when ${withheld} then null else ${attempt.score} end`
}

/** Score de la participation lue (`exam_participations`), `null` s'il est retenu. */
export function participationScore(reader: "raw"): SQL<number>
export function participationScore(reader: ScoreReader): SQL<number | null>
export function participationScore(reader: ScoreReader): SQL<number | null> {
  return read(participation(), reader) as SQL<number | null>
}

/**
 * Score de la session d'entraînement lue (`training_sessions`), `null` s'il
 * est retenu — ou si la session n'a pas été close avec un score. Aucune
 * lecture ne montre la série d'un étudiant à un autre : pas de forme `"owner"`.
 */
export const trainingSessionScore = (
  reader: Exclude<ScoreReader, "owner">,
): SQL<number | null> => read(trainingSession(), reader) as SQL<number | null>

/**
 * Titre de l'examen encore ouvert qui retient le score de la participation lue
 * pour son lecteur ; `null` si le score est lisible, ou retenu par son seul
 * examen propre.
 */
export const participationScoreWithheldBy = (
  viewer: LockUser,
): SQL<string | null> => {
  if (viewer.role === "admin") return sql<string | null>`null`
  const { answered, ownExamId } = participation()
  const owner = sql`${viewer.id}`
  return sql<
    string | null
  >`case when ${scoreWithheldFor(viewer, answered, ownExamId)} then ${withholdingExamTitle(owner, answered, ownExamId)} end`
}

const answerCount = (attempt: AttemptColumns): SQL<number> =>
  sql<number>`(select count(*) from (${attempt.answered}) answered)`

/** Nombre de réponses données de la participation lue. */
export const participationAnswerCount = () => answerCount(participation())

/** Nombre de réponses données de la session d'entraînement lue. */
export const trainingSessionAnswerCount = () => answerCount(trainingSession())
