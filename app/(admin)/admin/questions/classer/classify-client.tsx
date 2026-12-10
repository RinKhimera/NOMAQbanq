"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useLayoutEffect, useState, useTransition } from "react"
import { toast } from "sonner"
import {
  countLabel,
  formatCount,
} from "@/components/admin/question-detail/labels"
import { QuestionCard } from "@/components/quiz/question-card"
import {
  ClassificationPicker,
  Kbd,
} from "@/components/shared/classification-picker"
import { PageIntro } from "@/components/shared/page-intro"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { PendingRegion } from "@/components/ui/pending-region"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { MEDICAL_DOMAINS } from "@/constants"
import { classifyQuestion } from "@/features/questions/actions"
import type { ClassificationQueue } from "@/features/questions/dal"
import { adminQuestionHref } from "@/lib/admin-links"
import {
  CARE_DIMENSIONS,
  CARE_DIMENSION_INFO,
  type CareDimension,
  PHYSICIAN_ACTIVITIES,
  PHYSICIAN_ACTIVITY_INFO,
  type PhysicianActivity,
} from "@/lib/cmc-classification"
import { NBSP } from "@/lib/format"
import { callAction } from "@/lib/safe-action"
import {
  DEFAULT_QUESTION_LIST,
  questionClassifyHref,
  questionListHref,
} from "../_components/question-params"

type Choice = {
  id: string
  careDimension: CareDimension | ""
  physicianActivity: PhysicianActivity | ""
}

const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest(
    "input, textarea, select, [contenteditable], [role=listbox], [role=combobox]",
  )

const isLink = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest("a")

// Touche physique de la rangée du haut ou du pavé : sur un clavier AZERTY, la
// rangée du haut ne donne un chiffre qu'avec Maj.
const DIGIT_CODE = /^(?:Digit|Numpad)([1-4])$/
const digitOf = (e: KeyboardEvent) =>
  Number(DIGIT_CODE.exec(e.code)?.[1] ?? e.key)

export function ClassifyClient({
  queue,
  domain,
  skipped,
}: {
  queue: ClassificationQueue
  domain: string
  /** Questions passées avant ce lot, que la file a sautées. */
  skipped: number
}) {
  const router = useRouter()
  const [isLoading, startTransition] = useTransition()
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const [passed, setPassed] = useState<ReadonlySet<string>>(new Set())
  const [choice, setChoice] = useState<Choice | null>(null)
  const [saving, setSaving] = useState(false)
  const [definitions, setDefinitions] = useState(true)

  const { items } = queue
  // Un rechargement de la file retire de lui-même les questions classées :
  // ne compter que celles que ce lot montre encore.
  const doneHere = items.filter((q) => done.has(q.id)).length
  const current = items.find((q) => !done.has(q.id) && !passed.has(q.id))
  const hasMore = queue.remaining - skipped - items.length > 0
  const classified = queue.progress.classified + doneHere
  const left = queue.remaining - doneHere

  const selected: Choice | null = current
    ? choice?.id === current.id
      ? choice
      : {
          id: current.id,
          careDimension: current.careDimension ?? "",
          physicianActivity: current.physicianActivity ?? "",
        }
    : null
  const complete = !!selected?.careDimension && !!selected.physicianActivity

  const loadNext = (passedCount: number) =>
    startTransition(() => {
      if (passedCount > 0)
        router.replace(questionClassifyHref(domain, skipped + passedCount), {
          scroll: false,
        })
      else router.refresh()
    })

  const advance = (
    nextDone: ReadonlySet<string>,
    nextPassed: ReadonlySet<string>,
  ) => {
    const exhausted = items.every(
      (q) => nextDone.has(q.id) || nextPassed.has(q.id),
    )
    if (exhausted && hasMore)
      loadNext(items.filter((q) => nextPassed.has(q.id)).length)
  }

  const save = async () => {
    if (!selected || !complete || saving) return
    setSaving(true)
    const res = await callAction(() =>
      classifyQuestion({
        id: selected.id,
        careDimension: selected.careDimension as CareDimension,
        physicianActivity: selected.physicianActivity as PhysicianActivity,
      }),
    )
    setSaving(false)
    if (!res.success) {
      toast.error(res.error)
      return
    }
    const nextDone = new Set(done).add(selected.id)
    setDone(nextDone)
    advance(nextDone, passed)
  }

  const skip = () => {
    if (!current || saving) return
    const nextPassed = new Set(passed).add(current.id)
    setPassed(nextPassed)
    advance(done, nextPassed)
  }

  const resumePassed = () => {
    setPassed(new Set())
    if (skipped > 0)
      startTransition(() =>
        router.replace(questionClassifyHref(domain), { scroll: false }),
      )
  }

  const onKey = (e: KeyboardEvent) => {
    if (!selected || saving) return
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
    const digit = digitOf(e)
    if (digit >= 1 && digit <= 4) {
      setChoice(
        selected.careDimension
          ? { ...selected, physicianActivity: PHYSICIAN_ACTIVITIES[digit - 1] }
          : { ...selected, careDimension: CARE_DIMENSIONS[digit - 1] },
      )
    } else if (e.key === "Backspace") {
      setChoice(
        selected.physicianActivity
          ? { ...selected, physicianActivity: "" }
          : { ...selected, careDimension: "" },
      )
    } else if (e.key === "Enter") {
      // Un classement complet s'enregistre où que soit resté le focus (carte
      // cliquée, « Passer ») ; incomplet, Entrée garde son rôle sur l'élément
      // focalisé, dont cocher une carte atteinte au clavier.
      if (!complete || isLink(e.target)) return
      void save()
    } else if (e.key.toLowerCase() === "s") {
      skip()
    } else return
    e.preventDefault()
  }

  // Avant la peinture : un effet passif laisserait, juste après un changement de
  // question, l'écouteur de la précédente, qui ignore la touche.
  useLayoutEffect(() => {
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  })

  const listHref = (unclassified: boolean) =>
    questionListHref({
      ...DEFAULT_QUESTION_LIST,
      tab: unclassified ? "unclassified" : "all",
      domain,
    })

  return (
    <>
      <PageIntro
        eyebrow="Contenu"
        title="Classer les questions"
        description="Une dimension des soins et une activité du médecin par question, selon le plan directeur du CMC."
        backHref={listHref(left > 0)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select
          value={domain || "all"}
          onValueChange={(d) =>
            startTransition(() =>
              router.replace(questionClassifyHref(d === "all" ? "" : d)),
            )
          }
        >
          <SelectTrigger aria-label="Domaine" className="w-56 max-md:w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les domaines</SelectItem>
            {MEDICAL_DOMAINS.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex max-w-115 min-w-64 flex-[1_1_320px] flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="type-label">
              Avancement · {domain || "toute la banque"}
            </span>
            <span
              data-testid="classify-progress"
              className="text-ink-2 font-mono text-[0.8125rem] tabular-nums"
            >
              {formatCount(classified)}
              {NBSP}/{NBSP}
              {formatCount(queue.progress.total)} classées
            </span>
          </div>
          <Progress
            value={
              queue.progress.total
                ? (classified / queue.progress.total) * 100
                : 0
            }
            className="h-1.5"
            aria-label="Questions classées"
          />
        </div>
      </div>

      {current && selected ? (
        <PendingRegion
          isPending={isLoading}
          className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
        >
          <div className="flex min-w-0 flex-col gap-2">
            <QuestionCard
              variant="exam"
              showCorrectAnswer
              question={{
                _id: current.id,
                question: current.question,
                options: current.options,
                correctAnswer: current.correctAnswer,
                domain: current.domain,
                objectifCMC: current.objectifCMC,
                images: current.images,
              }}
            />
            {current.deleted ? (
              <p
                data-testid="classify-deleted"
                className="text-ink-3 text-[0.8125rem]"
              >
                Supprimée de la banque, encore dans un examen : son classement
                compte pour le rendement de cet examen.
              </p>
            ) : (
              <Link
                href={adminQuestionHref(current.id)}
                prefetch={false}
                className="focus-ring text-accent-ink self-start rounded-xs text-[0.8125rem] hover:underline hover:underline-offset-3"
              >
                Ouvrir la fiche de la question
              </Link>
            )}
          </div>

          <div className="bg-surface border-line shadow-1 flex min-w-0 flex-col gap-5 rounded-lg border p-5 max-md:p-4">
            <ClassificationPicker
              legend="Dimension des soins"
              values={CARE_DIMENSIONS}
              info={CARE_DIMENSION_INFO}
              value={selected.careDimension}
              onChange={(careDimension) =>
                setChoice({ ...selected, careDimension })
              }
              definitions={definitions}
              shortcuts
              active={!selected.careDimension}
              testIdPrefix="care-dimension"
            />
            <ClassificationPicker
              legend="Activité du médecin"
              values={PHYSICIAN_ACTIVITIES}
              info={PHYSICIAN_ACTIVITY_INFO}
              value={selected.physicianActivity}
              onChange={(physicianActivity) =>
                setChoice({ ...selected, physicianActivity })
              }
              definitions={definitions}
              shortcuts
              active={!!selected.careDimension}
              testIdPrefix="physician-activity"
            />
            <div className="border-line flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <label className="text-ink-2 flex items-center gap-2 text-[0.8125rem]">
                <Switch
                  checked={definitions}
                  onCheckedChange={setDefinitions}
                />
                Définitions du CMC
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={skip}
                  disabled={saving}
                  data-testid="btn-classify-skip"
                >
                  Passer <Kbd>S</Kbd>
                </Button>
                <Button
                  type="button"
                  onClick={() => void save()}
                  disabled={!complete || saving}
                  data-testid="btn-classify-save"
                >
                  {saving && <Spinner size="sm" />}
                  Enregistrer et suivante
                </Button>
              </div>
            </div>
            <p
              role="status"
              className="text-ink-3 flex flex-wrap items-center gap-1.5 text-[0.8125rem]"
            >
              {complete ? (
                <>
                  <Kbd>↵</Kbd> enregistre et passe à la suivante.
                </>
              ) : (
                <>
                  Choisissez la dimension (1 à 4), puis l&apos;activité (1 à 4).{" "}
                  <Kbd>⌫</Kbd> efface le dernier choix.
                </>
              )}
            </p>
          </div>
        </PendingRegion>
      ) : hasMore || isLoading ? (
        // Le lot est épuisé : il n'y a plus de contenu à garder grisé le temps
        // de charger le suivant.
        <p
          role="status"
          className="text-ink-3 flex items-center justify-center gap-2 py-16 text-sm"
        >
          <Spinner size="sm" />
          Chargement des questions suivantes…
        </p>
      ) : left > 0 ? (
        <EmptyState
          title="Il ne reste que des questions passées"
          description={`${countLabel(left, "question passée", "questions passées")} à classer${domain ? " dans ce domaine" : ""}.`}
        >
          <Button type="button" onClick={resumePassed}>
            Reprendre les questions passées
          </Button>
        </EmptyState>
      ) : (
        <EmptyState
          title={
            domain
              ? "Toutes les questions de ce domaine sont classées"
              : "Toutes les questions sont classées"
          }
          description="Le rendement par dimension des soins et par activité du médecin s'affiche pour chaque examen dont toutes les questions sont classées."
        >
          <Button asChild variant="outline">
            <Link href={listHref(false)}>Retour aux questions</Link>
          </Button>
        </EmptyState>
      )}
    </>
  )
}
