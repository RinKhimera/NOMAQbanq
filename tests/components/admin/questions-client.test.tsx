import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { DEFAULT_QUESTION_LIST } from "@/app/(admin)/admin/questions/_components/question-params"
import { QuestionsClient } from "@/app/(admin)/admin/questions/_components/questions-client"
import type { QuestionListPage } from "@/features/questions/dal"

const { replace, push } = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
}))
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ replace, push, refresh: vi.fn() }),
  usePathname: () => "/admin/questions",
}))
vi.mock("@/features/questions/actions", () => ({
  loadQuestionsForExport: vi.fn(),
}))

const NOW = Date.UTC(2026, 8, 30)

const list = (over: Partial<QuestionListPage> = {}): QuestionListPage => ({
  items: [
    {
      id: "q1",
      question: "Une femme de 42 ans consulte pour une fatigue.",
      domain: "Hémato-oncologie",
      objectifCMC: "Anémie",
      careDimension: null,
      physicianActivity: null,
      options: ["A", "B", "C", "D"],
      createdAt: NOW - 86_400_000,
      updatedAt: NOW - 86_400_000,
      imageCount: 1,
      usageCount: 3,
      answerCount: 28,
      successRate: 32,
      keyToVerify: true,
    },
    {
      id: "q2",
      question: "Un homme de 58 ans s'effondre.",
      domain: "Anesthésie-Réanimation",
      objectifCMC: "Arrêt cardiorespiratoire",
      careDimension: null,
      physicianActivity: null,
      options: ["A", "B", "C", "D"],
      createdAt: NOW - 2 * 86_400_000,
      updatedAt: NOW - 86_400_000,
      imageCount: 0,
      usageCount: 1,
      answerCount: 6,
      successRate: null,
      keyToVerify: false,
    },
  ],
  total: 2,
  counts: { all: 2880, toVerify: 271, noReferences: 39, unclassified: 1204 },
  ...over,
})

const renderList = (
  state = DEFAULT_QUESTION_LIST,
  page: QuestionListPage = list(),
) =>
  render(
    <QuestionsClient
      state={state}
      list={page}
      objectives={{
        objectives: [{ id: "obj-dt", label: "Douleur thoracique" }],
        byDomain: { Cardiologie: ["obj-dt"] },
      }}
      exams={[
        {
          id: "e1",
          title: "Examen blanc 26",
          startDate: NOW - 86_400_000,
          endDate: NOW + 3 * 86_400_000,
          finalizedAt: NOW - 3 * 86_400_000,
          isActive: true,
        },
      ]}
      initialNow={NOW}
    />,
  )

/** Élément à passer à `render` ou `rerender` : les props d'un retour serveur. */
const clientAtQ = (q: string, page: QuestionListPage = list()) => (
  <QuestionsClient
    state={{ ...DEFAULT_QUESTION_LIST, q }}
    list={page}
    objectives={{ objectives: [], byDomain: {} }}
    exams={[]}
    initialNow={NOW}
  />
)

const searchField = () =>
  screen.getByPlaceholderText(
    "Énoncé, choix de réponse, objectif ou identifiant",
  )

describe("QuestionsClient", () => {
  it("onglets à compteur ; changer d'onglet écrit l'URL et revient en page 1", () => {
    renderList({ ...DEFAULT_QUESTION_LIST, page: 3 })
    expect(screen.getByTestId("tab-toVerify")).toHaveTextContent("271")
    fireEvent.click(screen.getByTestId("tab-toVerify"))
    expect(replace).toHaveBeenCalledWith(
      "/admin/questions?onglet=cle-a-verifier",
      { scroll: false },
    )
  })

  it("lignes : drapeaux, réussite ou « non significatif », lien de détail avec la liste", () => {
    renderList({ ...DEFAULT_QUESTION_LIST, q: "fatigue" })
    expect(screen.getAllByLabelText("Clé à vérifier").length).toBeGreaterThan(0)
    expect(screen.getAllByLabelText("Image d'énoncé").length).toBeGreaterThan(0)
    expect(screen.getAllByText("Non significatif").length).toBeGreaterThan(0)
    expect(screen.getAllByTestId("question-row-link")[0]).toHaveAttribute(
      "href",
      "/admin/questions/q1?q=fatigue",
    )
  })

  it("onglet « Sans classement » : compteur, bandeau et entrée vers l'écran de classement sur le domaine filtré", () => {
    renderList({
      ...DEFAULT_QUESTION_LIST,
      tab: "unclassified",
      domain: "Cardiologie",
    })
    expect(screen.getByTestId("tab-unclassified")).toHaveTextContent("1204")
    expect(screen.getByTestId("unclassified-banner")).toHaveTextContent(
      /1\s204 questions à classer/,
    )
    expect(screen.getByTestId("btn-classify-questions")).toHaveAttribute(
      "href",
      "/admin/questions/classer?domaine=Cardiologie",
    )
  })

  it("le bandeau de classement ne paraît pas sur les autres onglets, l'entrée vers l'écran de classement reste", () => {
    renderList()
    expect(screen.queryByTestId("unclassified-banner")).not.toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Classer les questions" }),
    ).toHaveAttribute("href", "/admin/questions/classer")
  })

  it("chaque ligne dit son classement, ou ce qui reste à classer", () => {
    const base = list().items[0]
    renderList(
      DEFAULT_QUESTION_LIST,
      list({
        items: [
          { ...base, id: "a" },
          { ...base, id: "b", careDimension: "chronic" },
          {
            ...base,
            id: "c",
            careDimension: "health_promotion",
            physicianActivity: "communication",
          },
        ],
      }),
    )
    expect(
      screen
        .getAllByTestId("question-classification")
        .map((n) => n.textContent),
    ).toEqual([
      "À classer",
      "Affections chroniquesActivité à choisir",
      "Promotion et préventionCommunication",
    ])
  })

  it("tri : le premier clic sur Réussite trie les moins réussies d'abord", () => {
    renderList()
    fireEvent.click(screen.getByTestId("sort-successRate"))
    expect(replace).toHaveBeenCalledWith(
      "/admin/questions?tri=reussite&ordre=asc",
      { scroll: false },
    )
  })

  it("pastilles des filtres actifs ; « Tout effacer » garde l'onglet", () => {
    renderList({
      ...DEFAULT_QUESTION_LIST,
      tab: "noReferences",
      domain: "Cardiologie",
      notUsedSince: 3,
      exam: "e1",
    })
    expect(
      screen.getByText("Pas utilisée depuis 3 examens"),
    ).toBeInTheDocument()
    expect(screen.getByText("Examen blanc 26")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Tout effacer" }))
    expect(replace).toHaveBeenCalledWith(
      "/admin/questions?onglet=sans-references",
      { scroll: false },
    )
  })

  it("« Nouvelle question » emporte la liste d'où l'on vient", () => {
    renderList({ ...DEFAULT_QUESTION_LIST, domain: "Cardiologie" })
    expect(
      screen.getByRole("link", { name: "Nouvelle question" }),
    ).toHaveAttribute("href", "/admin/questions/nouvelle?domaine=Cardiologie")
  })

  it("page hors borne : recours vers la première page", () => {
    renderList(
      { ...DEFAULT_QUESTION_LIST, page: 9 },
      list({ items: [], total: 2 }),
    )
    fireEvent.click(
      screen.getByRole("button", { name: "Revenir à la première page" }),
    )
    expect(replace).toHaveBeenCalledWith("/admin/questions", { scroll: false })
  })

  it("un q d'URL venu d'ailleurs (retour arrière) réaligne le champ de recherche", () => {
    const { rerender } = renderList({ ...DEFAULT_QUESTION_LIST, q: "toux" })
    const field = searchField()
    expect(field).toHaveValue("toux")
    rerender(clientAtQ(""))
    expect(field).toHaveValue("")
  })

  it("serveur lent : le terme tapé reste dans le champ et part une seule fois", () => {
    vi.useFakeTimers()
    renderList()
    const field = searchField()
    fireEvent.change(field, { target: { value: "toux" } })
    act(() => vi.advanceTimersByTime(300))
    act(() => vi.advanceTimersByTime(2000))
    expect(field).toHaveValue("toux")
    expect(replace).toHaveBeenCalledExactlyOnceWith("/admin/questions?q=toux", {
      scroll: false,
    })
  })

  it("frappe rapide : une seule navigation, avec le dernier terme", () => {
    vi.useFakeTimers()
    renderList()
    const field = searchField()
    fireEvent.change(field, { target: { value: "t" } })
    act(() => vi.advanceTimersByTime(100))
    fireEvent.change(field, { target: { value: "to" } })
    act(() => vi.advanceTimersByTime(100))
    fireEvent.change(field, { target: { value: "toux" } })
    act(() => vi.advanceTimersByTime(300))
    expect(field).toHaveValue("toux")
    expect(replace).toHaveBeenCalledExactlyOnceWith("/admin/questions?q=toux", {
      scroll: false,
    })
  })

  it("retour arrière vers sa propre recherche après un effacement : le champ suit", () => {
    vi.useFakeTimers()
    const { rerender } = render(clientAtQ(""))
    const field = searchField()
    fireEvent.change(field, { target: { value: "toux" } })
    act(() => vi.advanceTimersByTime(300))
    rerender(clientAtQ("toux"))
    rerender(clientAtQ(""))
    expect(field).toHaveValue("")
    rerender(clientAtQ("toux"))
    expect(field).toHaveValue("toux")
  })

  it("la réponse au terme envoyé n'écrase pas la frappe qui a suivi", () => {
    vi.useFakeTimers()
    const { rerender } = render(clientAtQ(""))
    const field = searchField()
    fireEvent.change(field, { target: { value: "toux" } })
    act(() => vi.advanceTimersByTime(300))
    fireEvent.change(field, { target: { value: "toux fébrile" } })
    rerender(clientAtQ("toux"))
    expect(field).toHaveValue("toux fébrile")
  })

  it("effacer pendant l'envoi : un q venu d'ailleurs égal au terme abandonné réaligne, sans navigation parasite", () => {
    vi.useFakeTimers()
    const empty = list({ items: [], total: 0 })
    const { rerender } = render(clientAtQ("", empty))
    const field = searchField()
    fireEvent.change(field, { target: { value: "toux" } })
    act(() => vi.advanceTimersByTime(300))
    fireEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }))
    rerender(clientAtQ("toux", empty))
    act(() => vi.advanceTimersByTime(300))
    expect(field).toHaveValue("toux")
    expect(replace.mock.calls.map(([url]) => url)).toEqual([
      "/admin/questions?q=toux",
      "/admin/questions",
    ])
  })

  it("aucun résultat : message et recours", () => {
    renderList(
      { ...DEFAULT_QUESTION_LIST, q: "brucellose" },
      list({ items: [], total: 0 }),
    )
    expect(
      screen.getByText("Aucune question ne correspond."),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Effacer les filtres" }))
    expect(replace).toHaveBeenCalledWith("/admin/questions", { scroll: false })
  })
})
