import type { ReactNode } from "react"
import type { AnswersMap, QuizQuestion } from "@/components/quiz/runner/types"
import { examPerformance } from "@/lib/cmc-classification"
import { PASS_THRESHOLD, classify, formatScore } from "@/lib/score"
import { cn } from "@/lib/utils"
import { PerformanceBars } from "./performance-bars"

type DomainResult = {
  domain: string
  percent: number
  correct: number
  total: number
}

/**
 * Score par domaine, au plancher, sur les questions corrigeables (une clé
 * retenue n'entre pas ; une question sans réponse compte fausse, comme dans le
 * score de clôture). Un domaine sans question corrigeable n'apparaît pas.
 */
export const resultsByDomain = (
  questions: readonly Pick<QuizQuestion, "_id" | "domain" | "keyWithheld">[],
  answers: AnswersMap,
): DomainResult[] => {
  const acc = new Map<string, { correct: number; total: number }>()
  for (const q of questions) {
    const outcome = classify(q, answers[q._id])
    if (outcome === "withheld") continue
    const entry = acc.get(q.domain) ?? { correct: 0, total: 0 }
    entry.total++
    if (outcome === "correct") entry.correct++
    acc.set(q.domain, entry)
  }
  return [...acc]
    .map(([domain, { correct, total }]) => ({
      domain,
      correct,
      total,
      percent: Math.floor((correct / total) * 100),
    }))
    .toSorted(
      (a, b) => b.percent - a.percent || a.domain.localeCompare(b.domain, "fr"),
    )
}

const PerformanceCard = ({
  title,
  className,
  children,
}: {
  title: string
  className?: string
  children: ReactNode
}) => (
  <div
    className={cn(
      "bg-surface border-line shadow-1 flex flex-col gap-4 rounded-lg border p-5 md:p-6",
      className,
    )}
  >
    <h3 className="text-ink text-sm font-medium">{title}</h3>
    {children}
  </div>
)

/**
 * Rendement d'une tentative d'examen : dimensions des soins et activités du
 * médecin quand tout l'examen est classé, domaines médicaux toujours. Rien
 * sans question corrigeable.
 */
export function PerformanceSection({
  questions,
  answers,
}: {
  questions: readonly QuizQuestion[]
  answers: AnswersMap
}) {
  const domains = resultsByDomain(questions, answers)
  if (domains.length === 0) return null
  const performance = examPerformance(questions, answers)
  return (
    <section
      aria-labelledby="results-performance"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <p className="type-label">Rendement</p>
        <h2 id="results-performance" className="type-h4 text-ink">
          Rendement à cet examen
        </h2>
        <p className="text-ink-3 flex items-center gap-2 text-sm">
          <span
            aria-hidden
            className="border-ink-3 h-3.5 border-l border-dashed"
          />
          Seuil de réussite : {formatScore(PASS_THRESHOLD)}. Part de réponses
          justes, puis justes sur questions.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {performance && (
          <>
            <PerformanceCard title="Dimensions des soins">
              <PerformanceBars
                rows={performance.dimensions}
                summary="Rendement par dimension des soins"
                rowTestId="performance-row"
              />
            </PerformanceCard>
            <PerformanceCard title="Activités du médecin">
              <PerformanceBars
                rows={performance.activities}
                summary="Rendement par activité du médecin"
                rowTestId="performance-row"
              />
            </PerformanceCard>
          </>
        )}
        <PerformanceCard title="Domaines médicaux" className="lg:col-span-2">
          <PerformanceBars
            rows={domains.map((d) => ({
              key: d.domain,
              label: d.domain,
              correct: d.correct,
              total: d.total,
              percent: d.percent,
            }))}
            summary="Rendement par domaine médical"
            rowTestId="domain-result"
          />
        </PerformanceCard>
      </div>
    </section>
  )
}
