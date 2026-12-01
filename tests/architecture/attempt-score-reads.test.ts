import { describe, expect, it } from "vitest"
import { callArguments, readSource, walk } from "./source-files"

// Le score enregistré d'une tentative compte ses réponses en correction
// différée : lu à côté des compteurs qui les excluent, il rend la clé par
// soustraction (`CONTEXT.md`, « Score retenu »). Sa lecture a donc un seul
// module, qui décide de la retenue ; un lecteur qui prendrait la colonne
// compilerait et passerait ses tests.
//
// Angle mort assumé : une lecture en SQL brut par alias (`p.score` après
// `from exam_participations p`) échappe à ces motifs. Les `c.score` du
// classement et du percentile lisent une projection du module, déjà aliasée.
const MODULE = "features/attempts/readable-score.ts"

// Lectures du score BRUT, jamais retenu, comptées par fichier : un fichier
// peut aussi porter des lecteurs étudiant. Chaque entrée dit pourquoi aucun
// étudiant n'y lit un score sous verrou.
const RAW_READS: Record<string, { count: number; why: string }> = {
  "features/analytics/dal.ts": {
    count: 1,
    why: "fil d'activité du tableau de bord admin",
  },
  "features/exams/dal.admin.ts": {
    count: 2,
    why: "chiffres et classement de la fiche admin",
  },
  "features/marketing/dal.ts": {
    count: 1,
    why: "taux de réussite de la vitrine : agrégat de toute la plateforme",
  },
  "features/users/dal.ts": {
    count: 2,
    why: "fiche d'un compte, lue par un admin : participations et moyenne des séries",
  },
}

const sources = ["features", "app", "lib", "email", "components", "scripts"]
  .flatMap((dir) => walk(dir))
  .filter((path) => path !== MODULE)
  .map((path) => ({ path, source: readSource(path) }))

/** Argument de chaque lecture de score du fichier, virgule finale retirée. */
const readers = (source: string) =>
  callArguments(source, "(?:participationScore|trainingSessionScore)").map(
    (argument) => argument.trim().replace(/,$/, "").trim(),
  )

const LITERAL_READER = /^(?:"raw"|"owner"|\{\s*viewer(?:\s*:[\s\S]+)?\s*\})$/

describe("lecture du score d'une tentative", () => {
  it("trouve des lectures à vérifier", () => {
    expect(
      sources.flatMap(({ source }) => readers(source)).length,
    ).toBeGreaterThan(0)
  }, 30_000)

  it("la colonne score ne se lit que dans son module", () => {
    const offenders = sources
      .filter(({ source }) =>
        /\b(?:examParticipations|trainingSessions)\.score\b/.test(source),
      )
      .map(({ path }) => path)
    expect(offenders).toEqual([])
  }, 30_000)

  // Un lecteur passé par une variable ou un ternaire cacherait un `"raw"` au
  // décompte ci-dessous.
  it("le lecteur s'écrit en littéral au point d'appel", () => {
    const offenders = sources.flatMap(({ path, source }) =>
      readers(source)
        .filter((reader) => !LITERAL_READER.test(reader))
        .map((reader) => `${path} : ${reader}`),
    )
    expect(offenders).toEqual([])
  }, 30_000)

  it("le score brut n'est lu que là où il est attendu, autant de fois qu'attendu", () => {
    const rawReads = Object.fromEntries(
      sources
        .map(
          ({ path, source }) =>
            [
              path,
              readers(source).filter((r) => r === '"raw"').length,
            ] as const,
        )
        .filter(([, count]) => count > 0),
    )
    expect(rawReads).toEqual(
      Object.fromEntries(
        Object.entries(RAW_READS).map(([path, { count }]) => [path, count]),
      ),
    )
  }, 30_000)
})
