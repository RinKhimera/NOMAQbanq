import { NBSP } from "@/lib/format"
import { PASS_THRESHOLD, formatScore, scoreTone } from "@/lib/score"
import { TONE_COLOR } from "@/lib/tone"
import { cn } from "@/lib/utils"

export type PerformanceBarRow = {
  key: string
  label: string
  correct: number
  total: number
  /** `null` : aucune question corrigeable, la ligne n'a pas de barre. */
  percent: number | null
  /** Réponses à correction différée de la ligne, hors `total`. */
  deferred?: number
}

const emptyLabel = (row: PerformanceBarRow) =>
  row.deferred ? "Correction différée" : "Aucune question"

const ROW_GRID =
  "grid grid-cols-[minmax(0,200px)_minmax(0,1fr)_7.5rem] items-center gap-4 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-2.5 max-md:gap-y-1.5"

const spoken = (row: PerformanceBarRow) =>
  row.percent === null
    ? `${row.label}, ${emptyLabel(row).toLowerCase()}`
    : `${row.label}, ${formatScore(row.percent)}, ${row.correct} sur ${row.total}`

/**
 * Barres horizontales d'un rendement : part de réponses justes par ligne, trait
 * au seuil de réussite. L'ordre des lignes est celui de l'appelant. `summary`
 * ouvre le résumé lu par un lecteur d'écran (« Rendement par … »).
 */
export function PerformanceBars({
  rows,
  summary,
  rowTestId,
}: {
  rows: readonly PerformanceBarRow[]
  summary: string
  rowTestId: string
}) {
  return (
    <figure
      className="m-0 flex flex-col gap-2.5"
      aria-label={`${summary} : ${rows.map(spoken).join(" ; ")}. Seuil de réussite : ${formatScore(PASS_THRESHOLD)}.`}
    >
      <ul className="flex flex-col gap-3.5">
        {rows.map((row) => (
          <li key={row.key} data-testid={rowTestId} className={ROW_GRID}>
            <span className="text-ink text-sm">{row.label}</span>
            <span
              aria-hidden
              className="bg-surface-2 relative h-2.5 rounded-xs max-md:col-span-full max-md:row-start-2"
            >
              {row.percent !== null && (
                <span
                  className="block h-full rounded-xs"
                  style={{
                    width: `${row.percent}%`,
                    background: TONE_COLOR[scoreTone(row.percent)],
                  }}
                />
              )}
              <span
                className="border-ink-3 absolute -inset-y-1 border-l border-dashed"
                style={{ left: `${PASS_THRESHOLD}%` }}
              />
            </span>
            <span
              className={cn(
                "text-right font-mono text-[0.8125rem] whitespace-nowrap tabular-nums",
                row.percent === null ? "text-ink-3" : "text-ink-2",
              )}
            >
              {row.percent === null ? (
                emptyLabel(row)
              ) : (
                <>
                  <span className="text-ink font-medium">
                    {formatScore(row.percent)}
                  </span>
                  {` · ${row.correct}${NBSP}/${NBSP}${row.total}`}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
