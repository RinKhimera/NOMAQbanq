import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ClassifyClient } from "@/app/(admin)/admin/questions/classer/classify-client"
import type {
  ClassificationQueue,
  ClassificationQueueItem,
} from "@/features/questions/dal"

const { classifyQuestion, replace, refresh, toastError } = vi.hoisted(() => ({
  classifyQuestion: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock("@/features/questions/actions", () => ({ classifyQuestion }))
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ replace, refresh, push: vi.fn() }),
}))
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }))
vi.mock("@/components/quiz/question-card", () => ({
  QuestionCard: ({ question }: { question: { question: string } }) => (
    <div data-testid="question-card">{question.question}</div>
  ),
}))

const item = (
  id: string,
  over: Partial<ClassificationQueueItem> = {},
): ClassificationQueueItem => ({
  id,
  question: `Énoncé ${id}`,
  options: ["A", "B", "C", "D"],
  correctAnswer: "A",
  domain: "Cardiologie",
  objectifCMC: "Toux",
  images: [],
  careDimension: null,
  physicianActivity: null,
  ...over,
})

const queue = (
  items: ClassificationQueueItem[],
  over: Partial<ClassificationQueue> = {},
): ClassificationQueue => ({
  items,
  remaining: items.length,
  progress: { classified: 86, total: 86 + items.length },
  ...over,
})

const open = (q: ClassificationQueue, skipped = 0, domain = "Cardiologie") =>
  render(<ClassifyClient queue={q} domain={domain} skipped={skipped} />)

const press = (key: string) => fireEvent.keyDown(document.body, { key })
const shown = () => screen.getByTestId("question-card").textContent
const pressed = (testId: string) =>
  screen.getByTestId(testId).getAttribute("aria-pressed")

describe("ClassifyClient", () => {
  it("au clavier : un chiffre pour la dimension, un pour l'activité, Entrée enregistre et passe à la suivante", async () => {
    classifyQuestion.mockResolvedValue({ success: true })
    open(queue([item("q1"), item("q2")]))
    expect(shown()).toBe("Énoncé q1")
    expect(screen.getByTestId("classify-progress")).toHaveTextContent(
      /86\s\/\s88 classées/,
    )

    press("2")
    expect(pressed("care-dimension-acute")).toBe("true")
    press("3")
    expect(pressed("physician-activity-communication")).toBe("true")
    press("Enter")

    await waitFor(() => expect(shown()).toBe("Énoncé q2"))
    expect(classifyQuestion).toHaveBeenCalledWith({
      id: "q1",
      careDimension: "acute",
      physicianActivity: "communication",
    })
    expect(screen.getByTestId("classify-progress")).toHaveTextContent(
      /87\s\/\s88 classées/,
    )
    expect(pressed("care-dimension-acute")).toBe("false")
  })

  it("Entrée n'enregistre rien tant qu'un des deux choix manque ; Retour arrière efface le dernier", () => {
    open(queue([item("q1")]))
    press("1")
    press("Enter")
    expect(classifyQuestion).not.toHaveBeenCalled()
    expect(screen.getByTestId("btn-classify-save")).toBeDisabled()

    press("4")
    expect(pressed("physician-activity-professional")).toBe("true")
    press("Backspace")
    expect(pressed("physician-activity-professional")).toBe("false")
    expect(pressed("care-dimension-health_promotion")).toBe("true")
    press("Backspace")
    expect(pressed("care-dimension-health_promotion")).toBe("false")
  })

  it("reprend le classement déjà posé à moitié", () => {
    open(queue([item("q1", { careDimension: "chronic" })]))
    expect(pressed("care-dimension-chronic")).toBe("true")
    press("2")
    expect(pressed("physician-activity-management")).toBe("true")
  })

  it("« Passer » laisse la question dans la file et montre la suivante, sans rien écrire", () => {
    open(queue([item("q1"), item("q2")]))
    press("s")
    expect(shown()).toBe("Énoncé q2")
    expect(classifyQuestion).not.toHaveBeenCalled()
    expect(screen.getByTestId("classify-progress")).toHaveTextContent(
      /86\s\/\s88 classées/,
    )
  })

  it("un refus garde la question et son choix, et le dit", async () => {
    classifyQuestion.mockResolvedValue({
      success: false,
      error: "Question introuvable",
    })
    open(queue([item("q1"), item("q2")]))
    press("1")
    press("1")
    press("Enter")
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Question introuvable"),
    )
    expect(shown()).toBe("Énoncé q1")
    expect(pressed("care-dimension-health_promotion")).toBe("true")
  })

  it("lot épuisé alors que la file continue : charge la suite en sautant les questions passées", async () => {
    classifyQuestion.mockResolvedValue({ success: true })
    open(queue([item("q1"), item("q2")], { remaining: 40 }), 3)
    press("s")
    press("1")
    press("1")
    press("Enter")
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/admin/questions/classer?domaine=Cardiologie&passees=4",
        { scroll: false },
      ),
    )
  })

  it("lot épuisé sans question passée : recharge la file", async () => {
    classifyQuestion.mockResolvedValue({ success: true })
    open(queue([item("q1")], { remaining: 40 }))
    press("1")
    press("1")
    press("Enter")
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(replace).not.toHaveBeenCalled()
  })

  it("file vide : tout le domaine est classé", () => {
    open(queue([], { remaining: 0, progress: { classified: 214, total: 214 } }))
    expect(
      screen.getByText("Toutes les questions de ce domaine sont classées"),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Retour aux questions" }),
    ).toHaveAttribute("href", "/admin/questions?domaine=Cardiologie")
  })

  it("il ne reste que des questions passées : propose de les reprendre", () => {
    open(queue([item("q1")]))
    press("s")
    expect(screen.getByText(/1 question passée à classer/)).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole("button", { name: "Reprendre les questions passées" }),
    )
    expect(shown()).toBe("Énoncé q1")
    expect(replace).not.toHaveBeenCalled()
  })

  it("après un clic sur une carte, Entrée et S restent des raccourcis", async () => {
    classifyQuestion.mockResolvedValue({ success: true })
    open(queue([item("q1"), item("q2"), item("q3")]))
    fireEvent.click(screen.getByTestId("care-dimension-acute"))
    const card = screen.getByTestId("physician-activity-management")
    fireEvent.click(card)
    fireEvent.keyDown(card, { key: "Enter" })
    await waitFor(() => expect(shown()).toBe("Énoncé q2"))
    fireEvent.keyDown(screen.getByTestId("care-dimension-acute"), { key: "s" })
    expect(shown()).toBe("Énoncé q3")
  })

  it("Entrée sur un autre bouton l'active, sans enregistrer", () => {
    open(queue([item("q1")]))
    press("1")
    press("1")
    fireEvent.keyDown(screen.getByTestId("btn-classify-skip"), { key: "Enter" })
    expect(classifyQuestion).not.toHaveBeenCalled()
  })

  it("une touche tapée dans un champ ne classe rien", () => {
    open(queue([item("q1")]))
    const input = document.createElement("input")
    document.body.append(input)
    fireEvent.keyDown(input, { key: "2" })
    expect(pressed("care-dimension-acute")).toBe("false")
    input.remove()
  })

  it("masque les définitions du CMC sur demande", () => {
    open(queue([item("q1")]))
    expect(screen.getByText(/Maladies de longue durée/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("switch", { name: "Définitions du CMC" }))
    expect(
      screen.queryByText(/Maladies de longue durée/),
    ).not.toBeInTheDocument()
  })
})
