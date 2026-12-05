import { Skeleton } from "@/components/ui/skeleton"
import { SkeletonText } from "@/components/ui/skeleton-patterns"

/**
 * Forme d'une passation plein écran : barre du haut, colonne du navigateur
 * dès 1024 px, carte de question, barre d'actions au pied de l'écran.
 */
export const PassationSkeleton = ({ label }: { label: string }) => (
  <output
    aria-label={label}
    className="flex h-screen flex-col supports-[height:100dvh]:h-dvh"
  >
    <div className="border-line bg-surface flex h-14 shrink-0 items-center justify-between gap-4 px-5 lg:border-b">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-8 w-28 rounded-md" />
    </div>
    <div className="border-line bg-surface flex shrink-0 items-center justify-between border-b px-3 pb-2 lg:hidden">
      <Skeleton className="h-8 w-28 rounded-md max-md:h-11" />
      <Skeleton className="h-8 w-20 rounded-md max-md:h-11" />
    </div>
    <div className="flex min-h-0 flex-1">
      <div className="bg-surface border-line hidden w-75 shrink-0 flex-col gap-5 border-r p-5 lg:flex">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10 w-20" />
          ))}
        </div>
        <Skeleton className="h-3 w-24" />
        <div className="grid grid-cols-5 gap-1">
          {Array.from({ length: 20 }, (_, i) => (
            <Skeleton key={i} className="h-6.5 rounded-sm" />
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-hidden px-4 pt-6 sm:px-6">
        <div className="bg-surface border-line mx-auto flex w-full max-w-215 flex-col gap-5 rounded-lg border p-5">
          <Skeleton className="h-3 w-32" />
          <SkeletonText lines={4} />
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-sm" />
            ))}
          </div>
        </div>
      </div>
    </div>
    <div className="border-line bg-surface flex h-16 shrink-0 items-center gap-3 border-t px-5">
      <Skeleton className="h-8 w-24 rounded-md" />
      <Skeleton className="h-8 w-28 rounded-md" />
      <Skeleton className="h-8 w-44 rounded-md" />
      <Skeleton className="ml-auto h-8 w-28 rounded-md" />
    </div>
  </output>
)
