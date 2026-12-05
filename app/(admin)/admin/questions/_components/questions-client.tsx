"use client"

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Image as ImageIcon,
  Plus,
  SearchX,
  TriangleAlert,
  X,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  NotUsedSinceField,
  notUsedSinceLabel,
} from "@/components/admin/not-used-since-field"
import {
  answersLabel,
  countLabel,
  isSignificant,
} from "@/components/admin/question-detail/labels"
import { ClassificationPills } from "@/components/shared/classification-pills"
import {
  DataTable,
  type DataTableColumn,
} from "@/components/shared/data-table/data-table"
import { TablePagination } from "@/components/shared/data-table/table-pagination"
import { FilterChip } from "@/components/shared/filter-chip"
import {
  FilterGroup,
  FilterPanelButton,
} from "@/components/shared/filter-panel"
import { LinkPendingIndicator } from "@/components/shared/link-pending-indicator"
import { PageIntro } from "@/components/shared/page-intro"
import { SearchInput } from "@/components/shared/search-input"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { PendingRegion } from "@/components/ui/pending-region"
import { Progress } from "@/components/ui/progress"
import { SegmentedControl } from "@/components/ui/segmented-control"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { MEDICAL_DOMAINS, OBJECTIVES_HREF } from "@/constants"
import type { ExamPickerOption } from "@/features/exams/dal"
import type { ObjectiveOptions } from "@/features/objectives/dal"
import type {
  QuestionListItem,
  QuestionListPage,
  QuestionSortBy,
} from "@/features/questions/dal"
import { QUESTIONS_PAGE_SIZE } from "@/features/questions/page-size"
import { NOT_USED_SINCE_MAX } from "@/features/questions/recent-exams"
import { useUrlListState } from "@/hooks/use-url-list-state"
import {
  CARE_DIMENSIONS,
  CARE_DIMENSION_INFO,
  PHYSICIAN_ACTIVITIES,
  PHYSICIAN_ACTIVITY_INFO,
  isCareDimension,
  isPhysicianActivity,
} from "@/lib/cmc-classification"
import { adminPhaseOf } from "@/lib/exam-phase"
import { EXAM_STATUS_CONFIG } from "@/lib/exam-status"
import { formatMediumDate } from "@/lib/format"
import { scoreTone } from "@/lib/score"
import { TONE_COLOR } from "@/lib/tone"
import { cn } from "@/lib/utils"
import { ExportQuestionsButton } from "./export-questions-button"
import {
  DEFAULT_QUESTION_LIST,
  FIRST_ORDER,
  type ImageFilter,
  type QuestionListState,
  type QuestionTab,
  panelFilterCount,
  questionClassifyHref,
  questionHref,
  questionNewHref,
  serializeQuestionList,
  toQuestionFilters,
  withChange,
} from "./question-params"

const IMAGE_OPTIONS: { value: ImageFilter; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "with", label: "Avec" },
  { value: "without", label: "Sans" },
]

const sameDay = (a: number, b: number) =>
  formatMediumDate(a) === formatMediumDate(b)

const QuestionFlags = ({ q }: { q: QuestionListItem }) => (
  <>
    {q.keyToVerify && (
      <TriangleAlert
        role="img"
        aria-label="Clé à vérifier"
        className="text-warning mr-1.5 inline size-3.5 align-[-2px]"
      />
    )}
    {q.imageCount > 0 && (
      <ImageIcon
        role="img"
        aria-label="Image d'énoncé"
        className="text-ink-3 mr-1.5 inline size-3.5 align-[-2px]"
      />
    )}
  </>
)

const SuccessCell = ({ q }: { q: QuestionListItem }) =>
  q.successRate === null || !isSignificant(q.answerCount) ? (
    <span className="flex flex-col gap-px">
      <span className="text-ink-3 text-xs whitespace-nowrap">
        Non significatif
      </span>
      <span className="text-ink-3 font-mono text-[11px]">
        {answersLabel(q.answerCount)}
      </span>
    </span>
  ) : (
    <span className="flex flex-col gap-px">
      <span className="inline-flex items-center gap-2">
        <Progress
          value={q.successRate}
          indicatorColor={TONE_COLOR[scoreTone(q.successRate)]}
          aria-label={`Taux de réussite ${q.successRate} %`}
          className="h-1 w-11"
        />
        <span className="text-ink font-mono text-xs">{q.successRate} %</span>
      </span>
      <span className="text-ink-3 font-mono text-[11px]">
        {answersLabel(q.answerCount)}
      </span>
    </span>
  )

/** Bouton de tri d'en-tête ; la colonne Réussite en porte deux. */
const SortButton = ({
  label,
  field,
  state,
  onSort,
}: {
  label: string
  field: QuestionSortBy
  state: QuestionListState
  onSort: (field: QuestionSortBy) => void
}) => {
  const on = state.sort === field
  const Icon = !on ? ArrowUpDown : state.order === "asc" ? ArrowUp : ArrowDown
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      aria-label={`Trier par ${label.toLowerCase()}`}
      aria-pressed={on}
      data-testid={`sort-${field}`}
      className={cn(
        "focus-ring inline-flex cursor-pointer items-center gap-1 rounded-xs text-xs font-semibold",
        on ? "text-ink" : "text-ink-3 hover:text-ink",
      )}
    >
      {label}
      <Icon aria-hidden className={cn("size-3", !on && "opacity-50")} />
    </button>
  )
}

/**
 * Liste des questions : onglets à compteur, recherche, domaine et filtres
 * secondaires, 20 lignes par page. Un clic sur une ligne ouvre la page de
 * détail, qui garde la liste d'où l'on vient.
 */
export const QuestionsClient = ({
  state,
  list,
  objectives,
  exams,
  initialNow,
}: {
  state: QuestionListState
  list: QuestionListPage
  objectives: ObjectiveOptions
  exams: ExamPickerOption[]
  initialNow: number
}) => {
  const router = useRouter()
  const { search, setSearch, isPending, startTransition, latest, go } =
    useUrlListState({
      state,
      serialize: serializeQuestionList,
      withSearch: (current, q) => withChange(current, { q }),
    })
  const change = (c: Partial<Omit<QuestionListState, "page">>) =>
    go(withChange(latest(), c))

  const onSort = (field: QuestionSortBy) => {
    const current = latest()
    change({
      sort: field,
      order:
        current.sort === field
          ? current.order === "desc"
            ? "asc"
            : "desc"
          : FIRST_ORDER[field],
    })
  }

  const clearAll = (keepTab: boolean) => {
    setSearch("")
    const current = latest()
    go({
      ...DEFAULT_QUESTION_LIST,
      tab: keepTab ? current.tab : "all",
      sort: current.sort,
      order: current.order,
    })
  }

  const examOptions = exams.map((e) => ({
    value: e.id,
    label: e.title,
    hint: EXAM_STATUS_CONFIG[adminPhaseOf(e, initialNow)].label,
  }))
  const examTitle = exams.find((e) => e.id === state.exam)?.title
  const objectiveLabels = new Map(
    objectives.objectives.map((o) => [o.id, o.label]),
  )
  const objectiveOptions = (
    state.domain ? (objectives.byDomain[state.domain] ?? []) : []
  ).map((id) => ({ value: id, label: objectiveLabels.get(id) ?? id }))

  const chips: {
    label: string
    value: string
    reset: Partial<Omit<QuestionListState, "page">>
  }[] = [
    state.domain && {
      label: "Domaine",
      value: state.domain,
      reset: { domain: "" },
    },
    state.objective && {
      label: "Objectif",
      value: objectiveLabels.get(state.objective) ?? "Objectif introuvable",
      reset: { objective: "" },
    },
    state.images !== "all" && {
      label: "Images",
      value: state.images === "with" ? "avec" : "sans",
      reset: { images: "all" as const },
    },
    state.notUsedSince !== null && {
      label: "Dernière utilisation",
      value: notUsedSinceLabel(state.notUsedSince),
      reset: { notUsedSince: null },
    },
    state.careDimension && {
      label: "Dimension",
      value: CARE_DIMENSION_INFO[state.careDimension].short,
      reset: { careDimension: "" as const },
    },
    state.physicianActivity && {
      label: "Activité",
      value: PHYSICIAN_ACTIVITY_INFO[state.physicianActivity].short,
      reset: { physicianActivity: "" as const },
    },
    state.exam && {
      label: "Examen",
      value: examTitle ?? "Examen supprimé",
      reset: { exam: "" },
    },
  ].filter((c) => !!c)

  const open = (q: QuestionListItem) =>
    startTransition(() => router.push(questionHref(q.id, state)))

  const columns: DataTableColumn<QuestionListItem>[] = [
    {
      id: "question",
      label: "Question",
      required: true,
      className: "min-w-72 max-w-[34rem]",
      cell: (q) => (
        <div className="flex flex-col gap-1.5">
          <Link
            href={questionHref(q.id, state)}
            prefetch={false}
            onClick={(e) => e.stopPropagation()}
            data-testid="question-row-link"
            className="focus-ring text-ink line-clamp-2 rounded-xs text-[0.8125rem] leading-snug whitespace-normal hover:underline hover:underline-offset-3"
          >
            <QuestionFlags q={q} />
            {q.question}
            <LinkPendingIndicator className="ml-1.5 inline-flex align-[-2px]" />
          </Link>
          <div
            className="flex flex-wrap gap-1.5"
            data-testid="question-classification"
          >
            <ClassificationPills
              careDimension={q.careDimension}
              physicianActivity={q.physicianActivity}
              showMissing
            />
          </div>
        </div>
      ),
    },
    {
      id: "domain",
      label: "Domaine",
      cell: (q) => (
        <span className="text-ink-2 whitespace-nowrap">{q.domain}</span>
      ),
    },
    {
      id: "objective",
      label: "Objectif CMC",
      className: "max-w-56",
      cell: (q) => (
        <span className="text-ink-2 line-clamp-2 whitespace-normal">
          {q.objectifCMC}
        </span>
      ),
    },
    {
      id: "success",
      label: "Réussite",
      header: (
        <span
          className="inline-flex items-center gap-3"
          title="Une colonne, deux tris : taux de réussite ou nombre de réponses"
        >
          <SortButton
            label="Réussite"
            field="successRate"
            state={state}
            onSort={onSort}
          />
          <SortButton
            label="Réponses"
            field="answerCount"
            state={state}
            onSort={onSort}
          />
        </span>
      ),
      cell: (q) => <SuccessCell q={q} />,
    },
    {
      id: "createdAt",
      label: "Créée",
      header: (
        <SortButton
          label="Créée"
          field="createdAt"
          state={state}
          onSort={onSort}
        />
      ),
      cell: (q) => (
        <span className="text-ink-2 font-mono text-xs whitespace-nowrap">
          {formatMediumDate(q.createdAt)}
        </span>
      ),
    },
    {
      id: "exams",
      label: "Examens",
      visibleFrom: "never",
      className: "text-right",
      cell: (q) => <span className="font-mono text-xs">{q.usageCount}</span>,
    },
    {
      id: "updatedAt",
      label: "Modifiée",
      visibleFrom: "never",
      header: (
        <SortButton
          label="Modifiée"
          field="updatedAt"
          state={state}
          onSort={onSort}
        />
      ),
      cell: (q) => (
        <span className="text-ink-2 font-mono text-xs whitespace-nowrap">
          {sameDay(q.updatedAt, q.createdAt)
            ? "—"
            : formatMediumDate(q.updatedAt)}
        </span>
      ),
    },
  ]

  const tabs: { value: QuestionTab; label: string; count: number }[] = [
    { value: "all", label: "Toutes", count: list.counts.all },
    { value: "toVerify", label: "Clé à vérifier", count: list.counts.toVerify },
    {
      value: "noReferences",
      label: "Sans références",
      count: list.counts.noReferences,
    },
    {
      value: "unclassified",
      label: "Sans classement",
      count: list.counts.unclassified,
    },
  ]

  return (
    <>
      <PageIntro
        eyebrow="Contenu"
        title="Questions"
        description="Banque de l'entraînement et des examens blancs, classée par domaine et objectif du CMC."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={OBJECTIVES_HREF}>Objectifs du CMC</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={questionClassifyHref(state.domain)}>
                Classer les questions
              </Link>
            </Button>
            <ExportQuestionsButton
              selection={toQuestionFilters(state)}
              questionCount={list.total}
            />
            <Button asChild>
              <Link href={questionNewHref(state)}>
                <Plus aria-hidden />
                Nouvelle question
              </Link>
            </Button>
          </>
        }
      />

      <SegmentedControl
        label="Onglets des questions"
        value={state.tab}
        options={tabs}
        onValueChange={(tab) => change({ tab })}
        testIdPrefix="tab"
        className="max-w-full self-start overflow-x-auto"
      />

      {state.tab === "unclassified" && list.counts.unclassified > 0 && (
        <Alert variant="warning" data-testid="unclassified-banner">
          <AlertTitle>
            {countLabel(list.counts.unclassified, "question")} à classer
          </AlertTitle>
          <AlertDescription className="text-ink-2 flex flex-wrap items-center justify-between gap-3">
            <span>
              Le rendement d&apos;un examen par dimension des soins et par
              activité du médecin s&apos;affiche quand toutes ses questions sont
              classées.
            </span>
            <Button asChild size="sm">
              <Link
                href={questionClassifyHref(state.domain)}
                data-testid="btn-classify-questions"
              >
                Classer les questions
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          isSearching={isPending && search.trim() !== state.q}
          placeholder="Énoncé, choix de réponse, objectif ou identifiant"
          containerClassName="flex-[1_1_280px] md:max-w-[460px]"
          className="text-[0.9375rem]"
        />
        <Select
          value={state.domain || "all"}
          onValueChange={(d) => change({ domain: d === "all" ? "" : d })}
        >
          <SelectTrigger aria-label="Domaine" className="w-56 max-md:flex-1">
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
        <FilterPanelButton
          activeCount={panelFilterCount(state)}
          onReset={() =>
            change({
              images: "all",
              notUsedSince: null,
              exam: "",
              objective: "",
              careDimension: "",
              physicianActivity: "",
            })
          }
          resultLabel={`Afficher ${countLabel(list.total, "question")}`}
        >
          <FilterGroup label="Images">
            <SegmentedControl
              label="Images d'énoncé"
              value={state.images}
              options={IMAGE_OPTIONS}
              onValueChange={(images) => change({ images })}
              testIdPrefix="images"
              className="w-full *:flex-1 *:justify-center"
            />
          </FilterGroup>
          <FilterGroup
            label="Dernière utilisation"
            help="Examen blanc le plus récent, par date d'ouverture, qui contient la question."
          >
            <NotUsedSinceField
              max={NOT_USED_SINCE_MAX}
              value={state.notUsedSince}
              onChange={(notUsedSince) => change({ notUsedSince })}
            />
          </FilterGroup>
          <FilterGroup label="Examen précis" htmlFor="filter-exam">
            <SearchableSelect
              id="filter-exam"
              value={state.exam}
              onChange={(exam) => change({ exam })}
              options={examOptions}
              clearLabel="Tous les examens"
              placeholder="Tous les examens"
              searchPlaceholder="Rechercher un examen"
            />
          </FilterGroup>
          <FilterGroup
            label="Objectif CMC"
            htmlFor="filter-objective"
            help={
              state.domain
                ? undefined
                : "Choisissez d'abord un domaine : la liste montre les objectifs de ses questions."
            }
          >
            <SearchableSelect
              id="filter-objective"
              value={state.objective}
              onChange={(objective) => change({ objective })}
              options={objectiveOptions}
              clearLabel="Tous les objectifs"
              placeholder="Tous les objectifs"
              searchPlaceholder="Rechercher un objectif"
              disabled={!state.domain}
            />
          </FilterGroup>
          <FilterGroup label="Dimension des soins">
            <Select
              value={state.careDimension || "all"}
              onValueChange={(v) =>
                change({ careDimension: isCareDimension(v) ? v : "" })
              }
            >
              <SelectTrigger
                aria-label="Dimension des soins"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes</SelectItem>
                {CARE_DIMENSIONS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {CARE_DIMENSION_INFO[d].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterGroup>
          <FilterGroup label="Activité du médecin">
            <Select
              value={state.physicianActivity || "all"}
              onValueChange={(v) =>
                change({ physicianActivity: isPhysicianActivity(v) ? v : "" })
              }
            >
              <SelectTrigger
                aria-label="Activité du médecin"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes</SelectItem>
                {PHYSICIAN_ACTIVITIES.map((a) => (
                  <SelectItem key={a} value={a}>
                    {PHYSICIAN_ACTIVITY_INFO[a].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterGroup>
        </FilterPanelButton>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <FilterChip
              key={c.label}
              onRemove={() => change(c.reset)}
              removeLabel={`Retirer le filtre ${c.label.toLowerCase()}`}
            >
              <span className="text-ink-3">{c.label} :</span> {c.value}
            </FilterChip>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => clearAll(true)}
          >
            <X aria-hidden />
            Tout effacer
          </Button>
        </div>
      )}

      <div className="bg-surface border-line overflow-hidden rounded-lg border">
        {list.items.length === 0 && list.total > 0 ? (
          <PendingRegion
            isPending={isPending}
            className="flex flex-col items-center gap-2 px-5 py-9 text-center"
          >
            <p className="text-ink text-[0.9375rem] font-medium">
              Cette page n&apos;existe plus.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => go({ ...latest(), page: 1 })}
            >
              Revenir à la première page
            </Button>
          </PendingRegion>
        ) : list.items.length === 0 ? (
          <PendingRegion
            isPending={isPending}
            className="flex flex-col items-center gap-2 px-5 py-9 text-center"
          >
            <SearchX aria-hidden className="text-ink-3 size-5" />
            <p className="text-ink text-[0.9375rem] font-medium">
              Aucune question ne correspond.
            </p>
            <p className="text-ink-3 max-w-md text-[0.8125rem]">
              La recherche porte sur l&apos;énoncé, les choix de réponse,
              l&apos;objectif et l&apos;identifiant.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => clearAll(false)}
            >
              Effacer les filtres
            </Button>
          </PendingRegion>
        ) : (
          <>
            <div className="max-lg:hidden">
              <DataTable
                columns={columns}
                rows={list.items}
                getRowId={(q) => q.id}
                preferencesKey="admin-questions"
                isPending={isPending}
                onRowClick={open}
                className="rounded-none border-0"
              />
            </div>
            <PendingRegion isPending={isPending} className="lg:hidden">
              <ul>
                {list.items.map((q) => (
                  <li
                    key={q.id}
                    className="border-line border-t first:border-t-0"
                  >
                    <Link
                      href={questionHref(q.id, state)}
                      prefetch={false}
                      className="focus-ring hover:bg-surface-2 flex min-h-14 flex-col gap-1.5 px-4 py-3"
                    >
                      <span className="text-ink line-clamp-2 text-sm">
                        <QuestionFlags q={q} />
                        {q.question}
                        <LinkPendingIndicator className="ml-1.5 inline-flex align-[-2px]" />
                      </span>
                      <span className="text-ink-3 flex flex-wrap gap-x-1.5 text-xs">
                        <span>{q.domain}</span>
                        <span aria-hidden>·</span>
                        {q.successRate === null ? (
                          <span>
                            Non significatif · {answersLabel(q.answerCount)}
                          </span>
                        ) : (
                          <span className="font-mono">
                            <span className="text-ink">{q.successRate} %</span>{" "}
                            · {answersLabel(q.answerCount)}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </PendingRegion>
          </>
        )}
        {list.total > 0 && (
          <TablePagination
            page={state.page}
            pageSize={QUESTIONS_PAGE_SIZE}
            total={list.total}
            isLoading={isPending}
            itemNoun={{ one: "question", many: "questions" }}
            onPageChange={(p) => {
              go({ ...latest(), page: p })
              window.scrollTo({ top: 0 })
            }}
          />
        )}
      </div>
    </>
  )
}
