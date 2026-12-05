import type { Metadata } from "next"
import { isMedicalDomain } from "@/constants"
import { getClassificationQueue } from "@/features/questions/dal"
import { parseSkipped, toSearchParams } from "../_components/question-params"
import { ClassifyClient } from "./classify-client"

export const metadata: Metadata = { title: "Classer les questions" }

export default async function ClassifyQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = toSearchParams(await searchParams)
  const requested = params.get("domaine") ?? ""
  const domain = isMedicalDomain(requested) ? requested : ""
  const skipped = parseSkipped(params)
  const queue = await getClassificationQueue({
    domain: domain || undefined,
    skip: skipped,
  })

  return (
    <div className="flex flex-col gap-5 p-4 lg:p-6">
      <ClassifyClient
        // L'état local (questions classées ou passées dans ce lot) ne vaut
        // que pour une file : il repart de zéro quand elle change.
        key={`${domain}:${skipped}`}
        queue={queue}
        domain={domain}
        skipped={skipped}
      />
    </div>
  )
}
