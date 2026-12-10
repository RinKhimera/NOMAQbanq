import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const Panel = ({
  className,
  short = false,
}: {
  className?: string
  short?: boolean
}) => (
  <div
    className={cn(
      "bg-surface border-line shadow-1 flex flex-col gap-4 rounded-lg border p-5 max-md:p-4",
      className,
    )}
  >
    <Skeleton className="h-3 w-1/4" />
    <Skeleton className="h-5 w-1/2" />
    <Skeleton className={short ? "h-24" : "h-40"} />
  </div>
)

/** En-tête, bande de chiffres, deux panneaux face au fil d'activité, puis une rangée de deux. */
export default function Loading() {
  return (
    <output
      aria-label="Chargement du tableau de bord"
      className="flex w-full flex-col gap-5 p-4 lg:p-6"
    >
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-3 w-44" />
        <Skeleton className="h-8 w-60" />
      </div>
      <div className="bg-line border-line grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-surface flex flex-col gap-2 px-5 py-4">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <Panel />
        <Panel className="lg:row-span-2" />
        <Panel />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel short />
        <Panel short />
      </div>
    </output>
  )
}
