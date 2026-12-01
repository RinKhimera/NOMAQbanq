import { describe, expect, it } from "vitest"
import { readSource, walk } from "./source-files"

// Le score enregistré d'une tentative compte ses réponses en correction
// différée : lu à côté des compteurs qui les excluent, il rend la clé par
// soustraction (`CONTEXT.md`, « Score retenu »). Sa lecture a donc un seul
// module, qui décide de la retenue ; un lecteur qui prendrait la colonne
// compilerait et passerait ses tests.
const MODULE = "features/attempts/readable-score.ts"

// Lecteurs du score BRUT, jamais retenu. Chaque entrée dit pourquoi aucun
// étudiant n'y lit un score sous verrou.
const RAW_READERS: Record<string, string> = {
  "features/analytics/dal.ts": "fil d'activité du tableau de bord admin",
  "features/exams/dal.admin.ts": "chiffres et classement de la fiche admin",
  "features/marketing/dal.ts":
    "taux de réussite de la vitrine : agrégat de toute la plateforme",
  "features/users/dal.ts": "fiche d'un compte, lue par un admin",
}

const sources = ["features", "app", "lib", "email", "components"]
  .flatMap((dir) => walk(dir))
  .filter((path) => path !== MODULE)
  .map((path) => ({ path, source: readSource(path) }))

describe("lecture du score d'une tentative", () => {
  it("la colonne score ne se lit que dans son module", () => {
    const offenders = sources
      .filter(({ source }) =>
        /\b(?:examParticipations|trainingSessions)\.score\b/.test(source),
      )
      .map(({ path }) => path)
    expect(offenders).toEqual([])
  }, 30_000)

  it("le score brut n'est lu que par les lecteurs listés", () => {
    const rawReaders = sources
      .filter(({ source }) =>
        /\b(?:participationScore|trainingSessionScore)\(\s*"raw"\s*\)/.test(
          source,
        ),
      )
      .map(({ path }) => path)
    expect(rawReaders.sort()).toEqual(Object.keys(RAW_READERS).sort())
  }, 30_000)

  // Le test précédent ne reconnaît que le littéral `"raw"` : un lecteur passé
  // par une variable typée lui échapperait.
  it("le lecteur s'écrit au point d'appel, jamais dans une variable typée", () => {
    const offenders = sources
      .filter(({ source }) => /\bScoreReader\b/.test(source))
      .map(({ path }) => path)
    expect(offenders).toEqual([])
  }, 30_000)
})
