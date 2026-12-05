"use client"

import { ArrowLeft, ArrowRight, Flag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type SessionActionBarProps = {
  currentIndex: number
  totalQuestions: number
  onPrevious: () => void
  onNext: () => void
  onFinish: () => void
  /** « Terminer la série », « Soumettre ». */
  finishLabel: string
  /** Libellé de la fin sous 768 px, quand le long ne tient pas (« Terminer »). */
  finishShortLabel?: string
  isFlagged?: boolean
  onFlagToggle: () => void
  /** Mode tuteur : un choix attend sa validation. */
  onValidate?: () => void
  isValidating?: boolean
}

/**
 * Barre d'actions de la passation, au pied de l'écran : « Marquer »,
 * « Précédente » et l'action primaire à gauche, la fin de la série à droite,
 * aux emplacements de l'examen réel. L'action primaire est UN bouton de
 * largeur minimale fixe dont le rôle change (valider le choix en tuteur,
 * question suivante) : il ne bouge pas, et le focus clavier le suit d'une
 * étape à l'autre. La fin n'est jamais l'action primaire : elle reste en
 * contour, loin de « Suivante ».
 */
export const SessionActionBar = ({
  currentIndex,
  totalQuestions,
  onPrevious,
  onNext,
  onFinish,
  finishLabel,
  finishShortLabel,
  isFlagged = false,
  onFlagToggle,
  onValidate,
  isValidating = false,
}: SessionActionBarProps) => {
  // Inertes mais focalisables (`aria-disabled`), aux deux bouts de la série
  // comme pendant l'envoi d'une validation : un bouton `disabled` perdrait le
  // focus clavier qui vient de l'activer.
  const atStart = currentIndex === 0
  const inert = onValidate ? isValidating : currentIndex === totalQuestions - 1

  return (
    <footer
      data-testid="session-action-bar"
      className="bg-surface border-line flex h-16 shrink-0 items-center gap-2 border-t px-3 sm:px-5 lg:gap-3"
    >
      <Button
        variant="outline"
        size="sm"
        type="button"
        data-testid="btn-flag"
        data-flagged={isFlagged}
        aria-pressed={isFlagged}
        onClick={onFlagToggle}
        className={cn(
          "max-md:size-11 max-md:shrink-0 max-md:px-0",
          isFlagged &&
            "border-warning-line bg-warning-soft text-warning-ink hover:bg-warning-soft hover:text-warning-ink",
        )}
      >
        <Flag aria-hidden className={cn(isFlagged && "fill-current")} />
        <span className="max-md:sr-only">
          {isFlagged ? "Marquée" : "Marquer"}
        </span>
      </Button>
      <span aria-hidden className="bg-line hidden h-6 w-px md:block" />
      <Button
        variant="outline"
        size="sm"
        type="button"
        onClick={atStart ? undefined : onPrevious}
        aria-disabled={atStart || undefined}
        data-testid="btn-previous"
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:size-11 max-md:shrink-0 max-md:px-0"
      >
        <ArrowLeft aria-hidden />
        <span className="max-md:sr-only">Précédente</span>
      </Button>
      <Button
        size="sm"
        type="button"
        onClick={inert ? undefined : (onValidate ?? onNext)}
        aria-disabled={inert || undefined}
        data-testid={onValidate ? "btn-validate-answer" : "btn-next"}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-md:h-11 max-md:min-w-0 max-md:flex-1 md:min-w-44"
      >
        {onValidate ? (
          <>
            Valider<span className="max-md:sr-only"> ma réponse</span>
          </>
        ) : (
          <>
            Suivante
            <ArrowRight aria-hidden />
          </>
        )}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onFinish}
        type="button"
        data-testid="btn-finish"
        className="max-md:h-11 md:ml-auto"
      >
        {finishShortLabel ? (
          <>
            <span className="max-md:hidden">{finishLabel}</span>
            <span className="md:hidden">{finishShortLabel}</span>
          </>
        ) : (
          finishLabel
        )}
      </Button>
    </footer>
  )
}
