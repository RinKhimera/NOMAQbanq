import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { SessionActionBar } from "@/components/quiz/session/session-action-bar"

type Extra = {
  onValidate?: () => void
  isValidating?: boolean
  isFlagged?: boolean
}

const renderAt = (currentIndex: number, extra: Extra = {}) => {
  const handlers = {
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onFinish: vi.fn(),
    onFlagToggle: vi.fn(),
  }
  const view = render(
    <SessionActionBar
      currentIndex={currentIndex}
      totalQuestions={3}
      finishLabel="Terminer la série"
      {...handlers}
      {...extra}
    />,
  )
  return { ...handlers, ...view }
}

describe("SessionActionBar", () => {
  it("première question : « Précédente » désactivée, « Suivante » avance", () => {
    const { onNext } = renderAt(0)

    expect(screen.getByTestId("btn-previous")).toBeDisabled()
    fireEvent.click(screen.getByTestId("btn-next"))
    expect(onNext).toHaveBeenCalledOnce()
  })

  it("« Précédente » recule", () => {
    const { onPrevious } = renderAt(1)

    fireEvent.click(screen.getByRole("button", { name: /Précédente/ }))
    expect(onPrevious).toHaveBeenCalledOnce()
  })

  it("la fin de la série reste proposée à toute question", () => {
    const { onFinish, onNext } = renderAt(0)

    const finish = screen.getByTestId("btn-finish")
    expect(finish).toHaveTextContent("Terminer la série")
    fireEvent.click(finish)
    expect(onFinish).toHaveBeenCalledOnce()
    expect(onNext).not.toHaveBeenCalled()
  })

  it("dernière question : « Suivante » inerte mais focalisable, la fin reste à sa place", () => {
    const { onFinish, onNext } = renderAt(2)

    const next = screen.getByTestId("btn-next")
    expect(next).toHaveAttribute("aria-disabled", "true")
    expect(next).not.toBeDisabled()
    fireEvent.click(next)
    expect(onNext).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId("btn-finish"))
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it("marque et démarque la question", () => {
    const { onFlagToggle, rerender } = renderAt(0)

    const flag = screen.getByTestId("btn-flag")
    expect(flag).toHaveAccessibleName("Marquer")
    expect(flag).toHaveAttribute("aria-pressed", "false")
    expect(flag).toHaveAttribute("data-flagged", "false")
    fireEvent.click(flag)
    expect(onFlagToggle).toHaveBeenCalledOnce()

    rerender(
      <SessionActionBar
        currentIndex={0}
        totalQuestions={3}
        finishLabel="Terminer la série"
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onFinish={vi.fn()}
        onFlagToggle={onFlagToggle}
        isFlagged
      />,
    )
    expect(flag).toHaveAccessibleName("Marquée")
    expect(flag).toHaveAttribute("aria-pressed", "true")
    expect(flag).toHaveAttribute("data-flagged", "true")
  })

  it("choix en attente (tuteur) : le même bouton valide, puis redevient « Suivante »", () => {
    const onValidate = vi.fn()
    const { onNext, rerender } = renderAt(0, { onValidate })

    const primary = screen.getByTestId("btn-validate-answer")
    expect(primary).toHaveTextContent("Valider ma réponse")
    expect(screen.queryByTestId("btn-next")).not.toBeInTheDocument()
    fireEvent.click(primary)
    expect(onValidate).toHaveBeenCalledOnce()
    expect(onNext).not.toHaveBeenCalled()

    rerender(
      <SessionActionBar
        currentIndex={0}
        totalQuestions={3}
        finishLabel="Terminer la série"
        onPrevious={vi.fn()}
        onNext={onNext}
        onFinish={vi.fn()}
        onFlagToggle={vi.fn()}
      />,
    )
    // Même nœud DOM : le focus clavier le suit.
    expect(screen.getByTestId("btn-next")).toBe(primary)
  })

  it("dernière question (tuteur) : un choix en attente se valide encore", () => {
    const onValidate = vi.fn()
    renderAt(2, { onValidate })

    const primary = screen.getByTestId("btn-validate-answer")
    expect(primary).not.toBeDisabled()
    fireEvent.click(primary)
    expect(onValidate).toHaveBeenCalledOnce()
  })

  it("pendant la validation, l'action primaire est verrouillée", () => {
    renderAt(0, { onValidate: vi.fn(), isValidating: true })

    expect(screen.getByTestId("btn-validate-answer")).toBeDisabled()
  })
})
