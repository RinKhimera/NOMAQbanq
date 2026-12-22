import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import {
  type QuestionEditContext,
  QuestionForm,
} from "@/app/(admin)/admin/questions/_components/question-form"
import {
  type QuestionFormValues,
  blankQuestionForm,
} from "@/app/(admin)/admin/questions/_components/question-form-model"
import { DEFAULT_QUESTION_LIST } from "@/app/(admin)/admin/questions/_components/question-params"

const {
  push,
  toastError,
  toastSuccess,
  updateQuestion,
  createQuestion,
  setQuestionImages,
  createObjective,
} = vi.hoisted(() => ({
  push: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  updateQuestion: vi.fn(),
  createQuestion: vi.fn(),
  setQuestionImages: vi.fn(),
  createObjective: vi.fn(),
}))

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push, refresh: vi.fn() }),
}))
vi.mock("sonner", () => ({
  toast: { error: toastError, success: toastSuccess },
}))
vi.mock("@/features/questions/actions", () => ({
  updateQuestion,
  createQuestion,
  setQuestionImages,
}))
vi.mock("@/features/objectives/actions", () => ({ createObjective }))
// Uploader (dnd-kit, react-dropzone) : hors sujet ici, sauf son verrou.
vi.mock("@/components/admin/question-image-uploader", () => ({
  QuestionImageUploader: ({
    kind,
    disabled,
  }: {
    kind: string
    disabled?: boolean
  }) => <div data-testid={`uploader-${kind}`} data-disabled={!!disabled} />,
}))
// Radix Select et le combobox ne se montent pas fidèlement sous happy-dom :
// composants contrôlés qui exposent la valeur reçue.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react")
  const h = React.createElement
  type P = { value?: string; children?: unknown; placeholder?: string }
  return {
    Select: ({ value, children }: P) =>
      h(
        "div",
        { "data-testid": "domain-select", "data-value": value ?? "" },
        children as never,
      ),
    SelectTrigger: ({ children }: P) => h("div", null, children as never),
    SelectValue: ({ placeholder }: P) => h("span", null, placeholder),
    SelectContent: ({ children }: P) => h("div", null, children as never),
    SelectItem: ({ children }: P) => h("div", null, children as never),
  }
})
vi.mock("@/components/shared/searchable-select", () => ({
  SearchableSelect: ({
    value,
    onChange,
    onCreate,
  }: {
    value: string
    onChange: (v: string) => void
    onCreate?: (label: string) => void
  }) => (
    <>
      <input
        aria-label="Objectif du CMC"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" onClick={() => onCreate?.("Toux chronique")}>
        stub-create
      </button>
    </>
  ),
}))

const NO_OBJECTIVES = { objectives: [], byDomain: {} }

const filled = (
  over: Partial<QuestionFormValues> = {},
): QuestionFormValues => ({
  domain: "Cardiologie",
  objective: "Douleur thoracique",
  careDimension: "acute",
  physicianActivity: "management",
  question: "Quelle est la prochaine étape ?",
  options: ["A", "B", "C", "D"],
  sources: [0, 1, 2, 3],
  keyIndex: 0,
  explanation: "Parce que.",
  references: ["Réf 1"],
  statementImages: [],
  explanationImages: [],
  ...over,
})

const editContext = (
  over: Partial<QuestionEditContext> = {},
): QuestionEditContext => ({
  title: "Question du 1 janv. 2026",
  pastCounts: [0, 0, 0, 0],
  originalOptions: ["A", "B", "C", "D"],
  originalKeyIndex: 0,
  confirmation: null,
  frozenBy: null,
  upcomingFreeze: null,
  invalidObjective: null,
  ...over,
})

const openEdit = (
  values: QuestionFormValues = filled(),
  edit: QuestionEditContext = editContext(),
) => {
  updateQuestion.mockResolvedValue({ success: true })
  setQuestionImages.mockResolvedValue({ success: true })
  render(
    <QuestionForm
      mode="edit"
      initialQuestionId="q1"
      initial={values}
      objectives={NO_OBJECTIVES}
      list={DEFAULT_QUESTION_LIST}
      edit={edit}
    />,
  )
}

const saveEdit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByTestId("btn-save-question"))

describe("QuestionForm — édition", () => {
  it("enregistre, réécrit les deux jeux d'images et ouvre le détail", async () => {
    const user = userEvent.setup()
    openEdit()
    await saveEdit(user)

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/questions/q1"),
    )
    expect(updateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "q1",
        domain: "Cardiologie",
        correctAnswer: "A",
        references: ["Réf 1"],
      }),
    )
    expect(setQuestionImages).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: "q1",
        kind: "statement",
        images: [],
      }),
    )
    expect(setQuestionImages).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: "q1",
        kind: "explanation",
        images: [],
      }),
    )
    expect(toastSuccess).toHaveBeenCalledWith("Question mise à jour")
  })

  it("la clé suit le renommage de l'option-clé", async () => {
    const user = userEvent.setup()
    openEdit()
    await user.click(screen.getByTestId("option-input-0"))
    await user.paste(" bis")
    await saveEdit(user)

    await waitFor(() => expect(updateQuestion).toHaveBeenCalledTimes(1))
    expect(updateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ correctAnswer: "A bis" }),
    )
  })

  it("une erreur serveur s'affiche et ne quitte pas la page", async () => {
    const user = userEvent.setup()
    openEdit()
    updateQuestion.mockResolvedValue({
      success: false,
      error: "Question figée : l'examen « EB » est en cours.",
    })
    await saveEdit(user)

    expect(await screen.findByTestId("save-error")).toHaveTextContent(
      "l'examen « EB » est en cours",
    )
    expect(push).not.toHaveBeenCalled()
  })

  it("le refus d'un jeu d'images s'affiche avec son motif", async () => {
    const user = userEvent.setup()
    openEdit()
    setQuestionImages.mockImplementation(async ({ kind }) =>
      kind === "statement"
        ? {
            success: false,
            error: "Question figée : l'examen « EB » est en cours.",
          }
        : { success: true },
    )
    await saveEdit(user)

    const alert = await screen.findByTestId("images-error")
    expect(alert).toHaveTextContent(
      "Question enregistrée, sauf les images d'énoncé.",
    )
    expect(alert).toHaveTextContent("l'examen « EB » est en cours")
    expect(push).not.toHaveBeenCalled()
  })
})

describe("QuestionForm — emphase de l'explication", () => {
  const openExplanation = (explanation: string) => {
    openEdit(filled({ explanation }))
    return screen.getByTestId<HTMLTextAreaElement>("explanation-input")
  }

  it("un bouton marque la sélection, l'aperçu la montre, un second clic la libère", async () => {
    const user = userEvent.setup()
    const field = openExplanation("La clé est B.")
    field.setSelectionRange(3, 6)
    await user.click(screen.getByRole("button", { name: "Gras" }))

    expect(field).toHaveValue("La **clé** est B.")
    expect(field).toHaveFocus()
    expect([field.selectionStart, field.selectionEnd]).toEqual([5, 8])
    expect(screen.getByText("clé").closest("strong")).not.toBeNull()

    await user.click(screen.getByRole("button", { name: "Gras" }))
    expect(field).toHaveValue("La clé est B.")
  })

  it("un marqueur isolé voisin : rien ne change, un message l'explique", async () => {
    const user = userEvent.setup()
    const field = openExplanation("H. pylori* : FAUX")
    field.setSelectionRange(3, 9)
    await user.click(screen.getByRole("button", { name: "Italique" }))
    expect(field).toHaveValue("H. pylori* : FAUX")
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining("Retirez-le d'abord"),
    )
  })

  it.each([
    ["{Control>}b{/Control}", "**La** clé."],
    ["{Meta>}i{/Meta}", "*La* clé."],
    ["{Control>}u{/Control}", "__La__ clé."],
  ])("le raccourci %s pose l'emphase", async (keys, expected) => {
    const user = userEvent.setup()
    const field = openExplanation("La clé.")
    field.focus()
    field.setSelectionRange(0, 2)
    await user.keyboard(keys)
    expect(field).toHaveValue(expected)
  })

  it.each(["{Alt>}b{/Alt}", "{Shift>}b{/Shift}"])(
    "Ctrl avec %s reste au navigateur",
    async (keys) => {
      const user = userEvent.setup()
      const field = openExplanation("La clé.")
      field.focus()
      field.setSelectionRange(0, 2)
      await user.keyboard(`{Control>}${keys}{/Control}`)
      expect(field).toHaveValue("La clé.")
    },
  )
})

describe("QuestionForm — formulaire incomplet", () => {
  it("n'envoie rien et passe les vérifications en échec en erreur", async () => {
    const user = userEvent.setup()
    render(
      <QuestionForm
        mode="create"
        initialQuestionId="reserved-1"
        initial={blankQuestionForm()}
        objectives={NO_OBJECTIVES}
        list={DEFAULT_QUESTION_LIST}
        edit={null}
      />,
    )
    await user.click(screen.getByTestId("btn-save-question"))

    expect(createQuestion).not.toHaveBeenCalled()
    const checks = screen.getByTestId("form-checks")
    expect(
      checks.querySelectorAll('[data-state="error"]').length,
    ).toBeGreaterThan(0)
    expect(screen.getByText("Rédigez l'énoncé.")).toBeInTheDocument()
    expect(
      screen.getByText("Désignez la clé de réponse : cliquez sur une lettre."),
    ).toBeInTheDocument()
  })
})

describe("QuestionForm — création", () => {
  const openCreate = () => {
    createQuestion.mockResolvedValue({ success: true, id: "reserved-1" })
    setQuestionImages.mockResolvedValue({ success: true })
    render(
      <QuestionForm
        mode="create"
        initialQuestionId="reserved-1"
        initial={filled({ sources: [null, null, null, null] })}
        objectives={NO_OBJECTIVES}
        list={DEFAULT_QUESTION_LIST}
        edit={null}
      />,
    )
  }

  it("refuse d'enregistrer sans classement, puis envoie la dimension et l'activité choisies", async () => {
    const user = userEvent.setup()
    createQuestion.mockResolvedValue({ success: true, id: "reserved-1" })
    setQuestionImages.mockResolvedValue({ success: true })
    render(
      <QuestionForm
        mode="create"
        initialQuestionId="reserved-1"
        initial={filled({
          sources: [null, null, null, null],
          careDimension: "",
          physicianActivity: "",
        })}
        objectives={NO_OBJECTIVES}
        list={DEFAULT_QUESTION_LIST}
        edit={null}
      />,
    )
    await user.click(screen.getByTestId("btn-save-question"))
    expect(createQuestion).not.toHaveBeenCalled()
    expect(
      screen.getByText("Choisissez la dimension des soins."),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Choisissez l'activité du médecin."),
    ).toBeInTheDocument()

    await user.click(screen.getByTestId("care-dimension-chronic"))
    await user.click(screen.getByTestId("physician-activity-communication"))
    expect(screen.getByTestId("care-dimension-chronic")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    await user.click(screen.getByTestId("btn-save-question"))
    await waitFor(() =>
      expect(createQuestion).toHaveBeenCalledWith(
        expect.objectContaining({
          careDimension: "chronic",
          physicianActivity: "communication",
        }),
      ),
    )
  })

  it("crée sous l'identifiant réservé, sans réécrire d'images absentes, puis ouvre le détail", async () => {
    const user = userEvent.setup()
    openCreate()
    await user.click(screen.getByTestId("btn-save-question"))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/questions/reserved-1"),
    )
    expect(createQuestion).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "reserved-1",
        question: "Quelle est la prochaine étape ?",
      }),
    )
    expect(setQuestionImages).not.toHaveBeenCalled()
    expect(toastSuccess).toHaveBeenCalledWith("Question enregistrée")
  })

  it("une création déjà aboutie (réponse perdue) reprend en mise à jour", async () => {
    const user = userEvent.setup()
    openCreate()
    createQuestion
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        success: false,
        error: "Cette question est déjà enregistrée.",
        alreadyExists: true,
      })
    updateQuestion.mockResolvedValue({ success: true })
    await user.click(screen.getByTestId("btn-save-question"))
    expect(await screen.findByTestId("save-error")).toBeInTheDocument()
    await user.click(screen.getByTestId("btn-save-question"))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/questions/reserved-1"),
    )
    expect(updateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ id: "reserved-1" }),
    )
  })

  it("jumeau : un identifiant pris dès le premier envoi n'écrase rien", async () => {
    const user = userEvent.setup()
    openCreate()
    createQuestion.mockResolvedValue({
      success: false,
      error: "Cette question est déjà enregistrée.",
      alreadyExists: true,
    })
    await user.click(screen.getByTestId("btn-save-question"))

    expect(await screen.findByTestId("save-error")).toHaveTextContent(
      "déjà enregistrée",
    )
    expect(updateQuestion).not.toHaveBeenCalled()
  })

  it("« Enregistrer et en créer une autre » garde le domaine et l'objectif", async () => {
    const user = userEvent.setup()
    openCreate()
    await user.click(screen.getByTestId("btn-save-and-new"))

    await waitFor(() => expect(createQuestion).toHaveBeenCalledTimes(1))
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByTestId("question-input")).toHaveValue("")
    expect(screen.getByTestId("domain-select")).toHaveAttribute(
      "data-value",
      "Cardiologie",
    )
    expect(screen.getByLabelText("Objectif du CMC")).toHaveValue(
      "Douleur thoracique",
    )
  })
})

describe("QuestionForm — choix de réponse", () => {
  it("deux choix identiques : messages en direct, rien n'est envoyé", async () => {
    const user = userEvent.setup()
    openEdit(filled({ options: ["A", "a", "C", "D"] }))

    expect(
      screen.getByText(
        "Le choix B est identique au choix A (casse et espaces ignorés).",
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId("option-input-1")).toHaveAttribute(
      "aria-invalid",
      "true",
    )
    expect(screen.getByTestId("option-input-2")).not.toHaveAttribute(
      "aria-invalid",
    )
    await saveEdit(user)
    expect(updateQuestion).not.toHaveBeenCalled()

    await user.click(screen.getByTestId("option-input-1"))

    await user.paste("2")
    expect(
      screen.queryByText(/Le choix B est identique/),
    ).not.toBeInTheDocument()
  })

  it("désigner une autre lettre d'une question répondue annonce la clé corrigée", async () => {
    const user = userEvent.setup()
    openEdit(filled(), editContext({ pastCounts: [5, 7, 1, 0] }))

    expect(screen.queryByTestId("key-corrected")).not.toBeInTheDocument()
    await user.click(screen.getByTestId("btn-key-1"))
    expect(screen.getByTestId("key-corrected")).toHaveTextContent(
      "Clé corrigée : A → B",
    )
  })

  it("reformuler un choix répondu annonce la formulation antérieure", async () => {
    const user = userEvent.setup()
    openEdit(filled(), editContext({ pastCounts: [5, 7, 1, 0] }))

    await user.click(screen.getByTestId("option-input-1"))

    await user.paste(" seulement")
    expect(
      screen.getByText(
        "Ses 7 réponses passées deviendront « formulation antérieure ».",
      ),
    ).toBeInTheDocument()
  })

  it("« Rétablir » remet un choix retiré à sa place d'origine", async () => {
    const user = userEvent.setup()
    openEdit(
      filled({ options: ["A", "B", "C", "D", "E"], sources: [0, 1, 2, 3, 4] }),
      editContext({
        pastCounts: [5, 7, 1, 0, 0],
        originalOptions: ["A", "B", "C", "D", "E"],
      }),
    )
    await user.click(screen.getByRole("button", { name: "Retirer le choix B" }))
    expect(screen.getByText(/Choix retiré/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Rétablir" }))
    expect(screen.getByTestId("option-input-1")).toHaveValue("B")
    expect(screen.getByTestId("btn-key-0")).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  it("question figée : énoncé, images d'énoncé, choix et clé désactivés, le reste modifiable", () => {
    openEdit(
      filled(),
      editContext({
        frozenBy: {
          title: "Examen blanc 26",
          endDate: Date.UTC(2026, 9, 3, 16),
        },
      }),
    )
    const alert = screen.getByTestId("frozen-question")
    expect(alert).toHaveTextContent(
      "Question figée jusqu'au 3 octobre 2026 à 12:00 (heure de l'Est)",
    )
    expect(alert).toHaveTextContent("« Examen blanc 26 »")
    expect(screen.getByTestId("question-input")).toBeDisabled()
    expect(screen.getByTestId("uploader-statement")).toHaveAttribute(
      "data-disabled",
      "true",
    )
    expect(screen.getByTestId("uploader-explanation")).toHaveAttribute(
      "data-disabled",
      "false",
    )
    expect(screen.getByTestId("option-input-0")).toBeDisabled()
    expect(screen.getByTestId("btn-key-1")).toBeDisabled()
    expect(screen.getByTestId("frozen-choices-note")).toBeInTheDocument()
    expect(screen.getByTestId("explanation-input")).toBeEnabled()
    expect(
      screen.getByText("Énoncé, choix et clé figés (examen en cours)"),
    ).toBeInTheDocument()
    expect(screen.queryByTestId("upcoming-freeze")).not.toBeInTheDocument()
  })

  it("jumeau : examen à venir, tout reste modifiable avec un avertissement", () => {
    openEdit(
      filled(),
      editContext({
        upcomingFreeze: {
          title: "Examen blanc 27",
          startDate: Date.UTC(2026, 9, 20, 12),
        },
      }),
    )
    expect(screen.getByTestId("upcoming-freeze")).toHaveTextContent(
      "Cette question est dans « Examen blanc 27 », qui ouvre le 20 octobre 2026 à 08:00 (heure de l'Est) : elle sera figée à partir de cette date.",
    )
    expect(screen.queryByTestId("frozen-question")).not.toBeInTheDocument()
    expect(screen.queryByTestId("frozen-choices-note")).not.toBeInTheDocument()
    expect(screen.getByTestId("question-input")).toBeEnabled()
    expect(screen.getByTestId("option-input-0")).toBeEnabled()
    expect(screen.getByTestId("btn-key-1")).toBeEnabled()
  })
})

describe("QuestionForm — quitter sans enregistrer", () => {
  it("un lien de la page retient la sortie, puis la poursuit sur confirmation", async () => {
    const user = userEvent.setup()
    render(
      <>
        <a href="/page-hors-formulaire">Utilisateurs</a>
        <QuestionForm
          mode="edit"
          initialQuestionId="q1"
          initial={filled()}
          objectives={NO_OBJECTIVES}
          list={DEFAULT_QUESTION_LIST}
          edit={editContext()}
        />
      </>,
    )
    await user.click(screen.getByTestId("question-input"))
    await user.paste(" modifié")
    await user.click(screen.getByRole("link", { name: "Utilisateurs" }))
    expect(
      screen.getByRole("button", { name: "Continuer la saisie" }),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("button", { name: "Quitter sans enregistrer" }),
    )
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/page-hors-formulaire"),
    )
  })

  it("le retour arrière est retenu tant que la saisie n'est pas enregistrée", async () => {
    const user = userEvent.setup()
    openEdit()
    await user.click(screen.getByTestId("question-input"))
    await user.paste(" modifié")
    window.dispatchEvent(new PopStateEvent("popstate"))
    expect(
      await screen.findByRole("button", { name: "Continuer la saisie" }),
    ).toBeInTheDocument()
  })
})

describe("QuestionForm — correction collée", () => {
  const BLOCK =
    "1.\nSource A.\nLancet. 2020.\n\n2.\nSource B.\nBMJ. 2021.\n\n3.\nSource C.\nJAMA. 2022."

  const referenceValues = () =>
    screen
      .getAllByLabelText(/^Référence \d+$/)
      .map((el) => (el as HTMLTextAreaElement).value)

  it("un bloc collé produit un champ par source, et « Annuler » rétablit le brut", async () => {
    const user = userEvent.setup()
    openEdit(filled({ references: ["Réf A", "", "Réf C"] }))

    await user.click(screen.getByTestId("reference-input-1"))
    await user.paste(BLOCK)
    expect(referenceValues()).toEqual([
      "Réf A",
      "Source A. Lancet. 2020.",
      "Source B. BMJ. 2021.",
      "Source C. JAMA. 2022.",
      "Réf C",
    ])

    await user.click(screen.getByTestId("btn-format-undo"))
    expect(referenceValues()).toEqual(["Réf A", BLOCK, "Réf C"])
  })

  it("« Découper » sépare un bloc sans numéro selon les lignes vides", async () => {
    const user = userEvent.setup()
    openEdit(
      filled({
        references: ["Source A. Lancet. 2020.\n\nSource B. BMJ. 2021."],
      }),
    )
    await user.click(screen.getByTestId("btn-split-reference-0"))
    expect(referenceValues()).toEqual([
      "Source A. Lancet. 2020.",
      "Source B. BMJ. 2021.",
    ])
  })

  it("avertit sans empêcher l'enregistrement", async () => {
    const user = userEvent.setup()
    openEdit(filled({ explanation: "Voir [1] et [3].", references: [BLOCK] }))

    expect(screen.getByTestId("explanation-format-warnings")).toHaveTextContent(
      "au-delà de la liste",
    )
    await saveEdit(user)
    await waitFor(() => expect(updateQuestion).toHaveBeenCalledTimes(1))
    expect(updateQuestion).toHaveBeenCalledWith(
      expect.objectContaining({ references: [BLOCK] }),
    )
  })

  it("une explication collée est remise en forme sur place", async () => {
    const user = userEvent.setup()
    openEdit(filled({ explanation: "" }))

    await user.click(screen.getByTestId("explanation-input"))
    await user.paste("Premier point.\n[1]\n\n\n\nSecond   point.")
    expect(screen.getByTestId("explanation-input")).toHaveValue(
      "Premier point. [1]\n\nSecond point.",
    )
  })
})

describe("QuestionForm — objectif du référentiel", () => {
  it("un objectif créé est choisi d'emblée", async () => {
    const user = userEvent.setup()
    createObjective.mockResolvedValue({
      success: true,
      objective: { id: "obj-new", label: "Toux chronique" },
    })
    openEdit()
    await user.click(screen.getByText("stub-create"))

    expect(createObjective).toHaveBeenCalledWith({ label: "Toux chronique" })
    await waitFor(() =>
      expect(screen.getByLabelText("Objectif du CMC")).toHaveValue("obj-new"),
    )
  })

  it("une création qui double un objectif propose de le choisir", async () => {
    const user = userEvent.setup()
    createObjective.mockResolvedValue({
      success: false,
      error: "L'objectif « Toux » existe déjà : choisissez-le plutôt.",
      existing: { id: "obj-toux", label: "Toux" },
    })
    openEdit()
    await user.click(screen.getByText("stub-create"))

    expect(
      await screen.findByText(/L'objectif « Toux » existe déjà/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Choisir « Toux »" }))
    expect(screen.getByLabelText("Objectif du CMC")).toHaveValue("obj-toux")
  })

  it("une valeur invalide enregistrée est signalée et laisse le choix vide", () => {
    openEdit(filled({ objective: "" }), editContext({ invalidObjective: "-" }))
    expect(
      screen.getByText(/La valeur enregistrée « - » n'est pas un objectif/),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Objectif du CMC")).toHaveValue("")
  })
})
