import { cn } from "@/lib/utils"

type SessionCountersProps = {
  total: number
  answered: number
  flagged: number
  className?: string
}

/**
 * Les quatre compteurs de la passation, en tête du navigateur comme à
 * l'examen réel : questions, répondues, non répondues, marquées.
 */
export const SessionCounters = ({
  total,
  answered,
  flagged,
  className,
}: SessionCountersProps) => {
  const counters = [
    { key: "total", label: "Questions", value: total },
    { key: "answered", label: "Répondues", value: answered },
    { key: "unanswered", label: "Non répondues", value: total - answered },
    { key: "flagged", label: "Marquées", value: flagged },
  ]

  return (
    <dl
      data-testid="session-counters"
      className={cn("grid grid-cols-2 gap-x-4 gap-y-3", className)}
    >
      {counters.map(({ key, label, value }) => (
        <div key={key} className="flex flex-col-reverse gap-0.5">
          <dt className="text-ink-3 font-mono text-[11px] font-medium tracking-[0.06em] uppercase">
            {label}
          </dt>
          <dd
            data-testid={`counter-${key}`}
            className={cn(
              "font-serif text-2xl leading-none font-semibold tabular-nums",
              key === "flagged" && value > 0 ? "text-warning-ink" : "text-ink",
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
