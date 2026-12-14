import { OnboardingGuard } from "@/components/shared/onboarding-guard"
import { TranslationLock } from "@/components/shared/translation-lock"
import { requireSession } from "@/lib/auth-guards"

// Passation plein écran (série d'entraînement, examen blanc) : hors de la
// coquille de l'espace étudiant, la barre de passation est la seule barre.
// Garde SERVEUR : la zone exige une session, comme le tableau de bord.
// `translate="no"` protège le contenu dès le HTML servi, `TranslationLock` les
// portails.
export default async function PassationLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await requireSession()

  return (
    <>
      <OnboardingGuard hasUsername={!!session.user.username} />
      <TranslationLock />
      <div translate="no" className="bg-background text-ink min-h-dvh">
        {children}
      </div>
    </>
  )
}
