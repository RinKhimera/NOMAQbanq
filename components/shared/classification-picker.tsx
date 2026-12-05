import { cn } from "@/lib/utils"

/** Touche de clavier, à côté de l'action qu'elle déclenche. */
export const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="border-line-strong bg-surface text-ink-2 inline-grid h-5 min-w-5 place-items-center rounded-sm border px-1 font-mono text-[0.6875rem] font-medium">
    {children}
  </kbd>
)

/**
 * Choix d'une valeur d'un classement du CMC : quatre cartes à cocher, la
 * définition du CMC sous chaque libellé. `shortcuts` affiche le chiffre de
 * chaque carte (le raccourci lui-même appartient à l'écran) ; `active` marque
 * le groupe que le prochain chiffre visera.
 */
export function ClassificationPicker<K extends string>({
  legend,
  values,
  info,
  value,
  onChange,
  definitions = true,
  shortcuts = false,
  active = false,
  invalid = false,
  testIdPrefix,
}: {
  legend: string
  values: readonly K[]
  info: Record<K, { label: string; definition: string }>
  value: K | ""
  onChange: (value: K) => void
  definitions?: boolean
  shortcuts?: boolean
  active?: boolean
  invalid?: boolean
  testIdPrefix: string
}) {
  return (
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0"
      aria-invalid={invalid || undefined}
      data-active={active || undefined}
    >
      <legend className="mb-2.5 flex w-full items-center gap-2.5 p-0">
        <span
          className={cn(
            "text-sm font-medium",
            active ? "text-accent-ink" : "text-ink",
          )}
        >
          {legend}
        </span>
        {shortcuts && (
          <span
            aria-hidden
            className="text-ink-3 ml-auto flex items-center gap-1 text-xs"
          >
            <Kbd>1</Kbd>–<Kbd>4</Kbd>
          </span>
        )}
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {values.map((key, i) => {
          const pressed = value === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={pressed}
              data-testid={`${testIdPrefix}-${key}`}
              onClick={() => onChange(key)}
              className={cn(
                "focus-ring flex min-h-12 flex-col gap-1.5 rounded-md border p-3 text-left transition-colors duration-(--duration-fast)",
                pressed
                  ? "border-accent bg-accent-soft"
                  : "border-line-strong bg-surface hover:bg-surface-2",
                invalid && !pressed && "border-danger-line",
              )}
            >
              <span className="text-ink flex items-center gap-2.5 text-sm font-medium">
                {shortcuts && <Kbd>{i + 1}</Kbd>}
                {info[key].label}
              </span>
              {definitions && (
                <span className="text-ink-3 text-[0.8125rem] leading-normal">
                  {info[key].definition}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
