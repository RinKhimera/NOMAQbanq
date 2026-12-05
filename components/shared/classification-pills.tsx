import { Badge } from "@/components/ui/badge"
import {
  CARE_DIMENSION_INFO,
  type Classification,
  PHYSICIAN_ACTIVITY_INFO,
} from "@/lib/cmc-classification"
import { TONE_SOFT } from "@/lib/tone"

const missingLabel = ({ careDimension, physicianActivity }: Classification) => {
  if (!careDimension && !physicianActivity) return "À classer"
  if (!careDimension) return "Dimension à choisir"
  if (!physicianActivity) return "Activité à choisir"
  return null
}

/**
 * Dimension des soins et activité du médecin d'une question, en pastilles
 * neutres : la couleur reste au domaine et à l'objectif. `showMissing` (admin)
 * signale ce qui reste à classer ; sans lui, un classement absent ne rend rien.
 */
export function ClassificationPills({
  careDimension,
  physicianActivity,
  showMissing = false,
}: Classification & { showMissing?: boolean }) {
  const missing = showMissing
    ? missingLabel({ careDimension, physicianActivity })
    : null
  return (
    <>
      {careDimension && (
        <Badge
          variant="outline"
          title={CARE_DIMENSION_INFO[careDimension].label}
        >
          {CARE_DIMENSION_INFO[careDimension].short}
        </Badge>
      )}
      {physicianActivity && (
        <Badge variant="outline">
          {PHYSICIAN_ACTIVITY_INFO[physicianActivity].short}
        </Badge>
      )}
      {missing && <Badge className={TONE_SOFT.warning}>{missing}</Badge>}
    </>
  )
}
