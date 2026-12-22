---
paths:
  - "e2e/**"
  - "playwright.config.ts"
  - "components/quiz/**"
  - "app/api/e2e/**"
---

# E2E Testing Rules (Playwright)

Stack actuelle : **Playwright + Bun + Better Auth + Drizzle/Neon**. Config :
`playwright.config.ts`. Tests : `e2e/tests/`. POMs : `e2e/pages/`. Fixtures :
`e2e/fixtures/base.ts`. Setup/teardown : `e2e/global.setup.ts` / `global.teardown.ts`.
Reset/seed : route Next.js `app/api/e2e/route.ts`.

> ⚠️ La suite **mute la base Neon de DEV** (reset participations/sessions + crée des
> transactions `[E2E]` d'octroi d'accès). Ne jamais la lancer contre la prod. La
> route `/api/e2e` répond 404 si `E2E_RESET_SECRET` absent OU `VERCEL_ENV==='production'`.

## Lancer la suite — `bun run test:e2e`, JAMAIS `bunx playwright test`

```bash
bun run test:e2e --reporter=list        # toute la suite
bun run test:e2e e2e/tests/<f>.spec.ts  # un fichier
bun run e2e:ui                          # mode UI
node node_modules/@playwright/test/cli.js test --list   # collecte déterministe (hors Bun)
bunx playwright install chromium        # si « Executable doesn't exist »
```

- **`bunx playwright test` est flaky** : Bun duplique le module `@playwright/test` au
  runtime → ~1 run sur 2 échoue à la **collecte** avec `test.describe() not expected
here` + `No tests found` (faux « tout est cassé »). Passer par le **script**
  (`bun run test:e2e`) ou `node node_modules/@playwright/test/cli.js test`.
- Playwright démarre le serveur lui-même (`webServer` : `bun dev --turbopack` en
  local, `bun run build && bun run start` en CI). Pas besoin de lancer `bun dev`.

## Comptes de test & accès — IMPORTANT

- Comptes (`.env.local`) : `E2E_USER_EMAIL` (= `e2e.student@…`, role `user`),
  `E2E_ADMIN_EMAIL` (= `e2e.examen@…`, role `admin`), mots de passe + `E2E_RESET_SECRET`.
- **Les comptes n'ont AUCUN `user_access` par défaut** (l'étudiant est paywallé).
  `global.setup.ts` octroie exam+training au student via `POST /api/e2e
{ action:"set-access", accessType, grant:true }` avant les tests. L'admin bypasse
  `hasAccess` (pas d'octroi nécessaire).
- Auth = **Better Auth via le formulaire réel** (`global.setup.ts` :
  `getByTestId("auth-email"|"auth-password"|"auth-submit")` sur `/connexion`),
  storageState sauvegardé dans `e2e/.auth/{user,admin}.json`. Il expire au bout
  de quelques semaines (spec renvoyée sur `/connexion`) : régénérer la seule
  connexion par `bun run test:e2e --project=global-setup -g "authenticate as admin" --no-deps`
  (ou `as user`), sans le reste du setup ni le teardown, qui écrivent sur develop.
- **Page étudiant sans données** (état vide de Progression…) : jouer avec
  l'admin, qui n'a ni série ni participation sur develop (le vérifier par
  `SELECT`). Pas d'inscription pour obtenir un compte vierge : les courriels
  partent par SES réel, même en dev.

## Route support `/api/e2e` (Drizzle) — actions

- `reset-exam` (`userEmail`) : garantit UN examen actif en fenêtre — à défaut
  en crée un, `[E2E] Examen en cours`, ramassé par `cleanup` ; jamais en
  repoussant les dates d'un examen clos (`docs/adr/0002`) —, supprime la
  participation du user dessus (+ cascade réponses) + **TOUTES** ses sessions
  d'entraînement (pas seulement `in_progress`) → remet aussi à zéro la fenêtre du
  rate-limit `MAX_SESSIONS_PER_HOUR` (sinon les sessions accumulées au fil des runs
  saturent la limite) + purge `quiz_rate_limits` (rate-limit IP du quiz public
  #91 : bucket local partagé, sinon la suite `evaluation-quiz` flake au fil des
  runs). Appelée en setup ET teardown.
- `cleanup` (`prefix`, défaut `"[E2E]"`) : supprime examens préfixés (cascade) +
  questions orphelines préfixées. ⚠️ Supprime aussi TOUTES les images
  `kind='explanation'` des questions de banque de ces examens. Pour retirer un
  seul examen semé à la main : `DELETE FROM exams WHERE id = …` (cascade
  questions, copies, réponses).
- `set-access` (`userEmail`, `accessType:"exam"|"training"`, `grant?:boolean`) :
  octroie/révoque un accès. Idempotent ; l'octroi crée une transaction manuelle
  `[E2E]` si besoin (`user_access.last_transaction_id` est `NOT NULL` FK).
- `seed-restricted-exam` (`title`, `audienceUserEmails[]`, `questionCount?`) : crée
  un examen `restricted` actif (en fenêtre) + son `exam_audience` (réutilise des
  questions de la banque dev). Titre préfixé `[E2E]` → nettoyé par `cleanup`.
- `seed-explanation-image` (`examId`, `remove?`) : attache (ou retire si `remove`)
  une image `kind='explanation'` sur la **1re question** d'un examen. La question
  est PARTAGÉE (banque) → toujours `remove` en teardown (hors cascade examen).
- `seed-exam` (`title`, `questionCount?`=5 plafonné à 250, `enablePause?`, `closed?`,
  `completedFor?`) : crée un examen `subscribers` **dédié** (titre préfixé `[E2E]`)
  → isole chaque fichier `examen-blanc*` des collisions d'état partagé. Le student
  a déjà l'accès `exam` (global.setup) → éligible. `closed:true` = fenêtre passée
  (endDate révolu) — **requis** pour la page résultats (un non-admin ne voit ses
  résultats qu'APRÈS `endDate`). `completedFor:<email>` = seede en plus une
  participation **complétée** (mix correct/incorrect déterministe : index pair =
  bonne réponse) → la page résultats a des données sans rejouer la passation.
  Renvoie `{ examId, questionCount, participationId, score }`. Nettoyé par
  `cleanup` (préfixe). Budget = `questionCount` × 83 s : `questionCount: 1` puis
  attendre la fin du chrono dans le navigateur donne une vraie copie
  `auto_submitted` (~1 min 25).

## Sélecteurs — `data-testid` obligatoires sur l'interactif

Ne JAMAIS utiliser de sélecteurs CSS génériques (ils matchent la sidebar/header).
Convention quiz : `answer-option-{i}`, `btn-next/previous/finish/flag`
(barre d'actions de la passation ; `btn-finish` y est présent à toute
question, `btn-validate-answer` remplace `btn-next` en tuteur),
`btn-header-finish` (évaluation gratuite seulement), `counter-{total|answered|unanswered|flagged}`,
`pause-overlay`, `pause-timer`, `btn-resume-exam`,
`explanation-content`, `explanation-images`, `citation` (appel de citation
cliquable, rendu partagé `components/shared/correction.tsx`), `citation-popover`
(sa bulle), `score-percentage`, `score-badge`, `score-progress`,
`score-withheld` (score retenu : les trois absents, le message présent),
`score-status` (`data-status="passing|failing|withheld"` sur l'en-tête),
`btn-filter-errors`, `btn-expand-all`, `btn-collapse-all`, `results-nav-item-{i}`.
Autres testids stables : `exam-card-{id}` (carte examen étudiant), `quick-access-{titre}`
(grille dashboard), `client-{userId}`,
`client-filter-{all|failed|dispute|manual}`, `client-verdict`,
`timeline-{transactionId}` (dossier client des transactions),
`transactions-summary`, `segment-{all|active|expiring|expired|never}`,
`filter-suspended`, `access-{exam|training}`, `grant-access`,
`progression-table`, `filter-active-only`, `student-position` (suivi admin
de la progression),
`participation-{id}` (liste et fiche utilisateurs),
`exams-section-{live|prepare|finished}`, `btn-create-exam`,
`prep-exam-card-{id}`, `live-exam-card-{id}` (vue de pilotage des examens),
`exam-title-input`, `exam-target-input`, `btn-save-exam`, `btn-finalize-exam`,
`btn-compose-questions` (formulaire et fiche d'examen), `exam-badges`,
`btn-delete-exam`/`-confirm` (fiche), `composer-count`,
`btn-composer-complete`, `composer-completion-dialog`,
`btn-composer-apply-completion`, `btn-composer-done` (compositeur),
`btn-view-copy-{participationId}`, `leaderboard-empty`, `copy-rank`,
`copy-filter-{all|wrong|flagged}`, `copy-row-{n}`,
`btn-delete-participation`/`-confirm` (copie), `btn-suspend-exam`/`-confirm`,
`btn-lift-suspension`, `btn-hide-exam`, `btn-show-exam`, `btn-suspend-instead`
(fiche), `exam-hidden-switch` (formulaire), `tab-{all|toVerify|noReferences|unclassified}`, `question-row-link`,
`question-classification`, `unclassified-banner`, `btn-classify-questions`,
`sort-{createdAt|updatedAt|successRate|answerCount}`, `btn-filter-panel`
(liste des questions), `question-position`, `btn-edit-question`,
`btn-delete-question`/`-confirm`, `btn-confirm-key`/`-submit`, `key-to-verify-alert`
(détail), `question-input`, `option-input-{i}`, `btn-key-{i}`,
`btn-save-question`, `btn-save-and-new`, `form-checks`, `frozen-question`, `upcoming-freeze`, `frozen-choices-note`,
`images-error`,
`key-corrected`, `explanation-input`, `btn-emphasis-{bold,italic,underline}`, `reference-input-{i}`,
`btn-split-reference-{i}`, `format-undo-banner`/`btn-format-undo`,
`explanation-format-warnings`, `reference-format-warnings-{i}`,
`care-dimension-{health_promotion|acute|chronic|psychosocial}`,
`physician-activity-{assessment|management|communication|professional}`
(`aria-pressed` ; formulaire de question admin et écran de classement),
`classify-progress`, `btn-classify-save`, `btn-classify-skip` (écran de
classement), `performance-row`, `domain-result` (rendement d'un examen),
`{testId}-edit`/`-input`/`-save` (InlineEditField profil), `btn-pause` (bouton
pause repos du header d'examen), `pause-overlay`/`pause-timer`/`btn-resume-exam`.
États : `data-selected="true"`, `data-flagged="true"`, et `data-state` sur
chaque choix (`default|selected|correct|incorrect|muted`) et chaque case du
navigateur (`answered|unanswered|correct|incorrect|withheld`) : un état se lit
par attribut, jamais par une classe de couleur. Tout nouveau composant
interactif (quiz, **F2 audience**, etc.) doit recevoir un `data-testid` stable.

- **Passation** : à la dernière question, `btn-next` est `aria-disabled`,
  jamais remplacé par la fin ; `btn-previous` l'est à la première. Les compteurs existent en double (colonne et
  Sheet) quand le Sheet est ouvert. « Question 3 / 10 » figure dans la barre ET dans la carte →
  `getByRole("heading", { name: "Question 3 / 10" })` (la carte). Le titre de la
  série ou de l'examen est le `h1` de la page. Sous 1024 px, le navigateur de
  questions vit dans le Sheet ouvert par `btn-questions` ; la colonne masquée
  reste dans le DOM, d'où des cases en double quand le Sheet est ouvert → viser
  `[data-testid="results-nav-item-{i}"]:visible` (passation : `nav-item-{i}`).
  Panneaux de correction : `panel-explanation`, `panel-references`
  (`aria-expanded`).

- **Navigation des coquilles par rôle et nom** :
  `getByRole("navigation", { name: "Navigation de l'espace étudiant" })` (ou
  `"Navigation de l'administration"`), puis `getByRole("link", { name })`. Sous
  1024 px la SideNav est masquée et vit dans le Sheet ouvert par « Ouvrir le
  menu » ; `page.locator("nav")` seul matche aussi les `<nav>` de la page.

## Gotchas Playwright (à jour)

- **Clic avant l'hydratation (dev à froid)** : un lien de liste cliqué dès
  que le titre est visible peut ne rien faire, sans aucune requête. Rejouer
  clic et attente d'URL dans `expect(async () => …).toPass()` (POM
  `openFirstClient`, `openFirstStudent`), plutôt qu'allonger les timeouts.
- **Pas de `waitForLoadState("networkidle")`** : en dev Next.js (HMR websocket +
  tunnel Sentry + fetch charts) le réseau n'est jamais idle → `goto` pend jusqu'au
  **timeout 30 s** sur toute page authentifiée. `page.goto` attend déjà `load` ;
  s'appuyer sur des attentes d'élément explicites (`waitForReady`) ou
  `domcontentloaded` pour les nav SPA. (Retiré de tous les POMs.)
- **Strict mode / texte dupliqué** : après la refonte F1, beaucoup de libellés
  apparaissent 2-3× (sidebar **et** contenu, carte **et** graphe, heading **et**
  description). Préférer `getByRole("heading", { name })`, `{ exact: true }`, ou
  scoper (`page.locator("main")` = le contenu de la page, sans la barre du haut ni la SideNav). `.first()` en
  dernier recours.
- **Texte responsive** (`hidden sm:inline`) : le texte des boutons nav n'existe pas
  sous 640px → utiliser `getByTestId`.
- **Évaluation gratuite** : `/evaluation/quiz` vit dans le groupe `(evaluation)`,
  plein écran, sans en-tête vitrine ; sa barre de session est collante en haut →
  `.scrollIntoViewIfNeeded()` avant de cliquer un choix. Les résultats reviennent
  dans l'en-tête et le pied de la vitrine : score dans `score-percentage`
  (« 72 % », espace insécable → `/^\d+\s%$/`), `h1` « Vous avez obtenu n / N. »,
  correction de `SessionResults` sans son résumé (pas de `score-badge` ni de
  `stat-*`).
- **Pages légales** (`/confidentialite`, `/conditions`, `/cookies`) : titre en h1
  ET pastille de navigation → `getByRole("heading", { level: 1, name })`.
- **Stats marketing dynamiques** : matcher le suffixe par regex, ne pas hardcoder
  les nombres.
- **Simuler l'offline** : `context.setOffline(true)` PEND indéfiniment en dev
  Turbopack — utiliser `page.route(..., route => route.abort())` sur les POST
  ciblés à la place.
- **Formulaire question admin** (`/admin/questions/nouvelle`) : le Select de domaine
  (shadcn/Radix) garde un `<select>` natif caché → `getByText(domaine)` matche 2×
  (l'`<option>` native + l'item Radix) → ouvrir `#qf-domain` puis scoper
  `getByRole("listbox").getByText(...)`. L'objectif CMC est un `SearchableSelect`
  (`#qf-objective`, recherche « Rechercher un objectif », items `role="option"`,
  « Créer « … » » si absent). Voir POM `fillQuestionForm`.
- **Question à image d'énoncé** : aucune action `/api/e2e` ne la cible
  (`seed-exam` prend les N premières questions, une série tire au hasard).
  Semer sur develop une série `completed` dont les `training_session_items`
  pointent des questions à `question_images.kind='statement'`, et/ou une
  participation `completed` (`results_notified_at` posé, sinon le cron envoie
  le courriel de résultats) sur un examen clos qui en contient. Ids préfixés
  `e2e_<n>_`, supprimés en fin de run.
- **Images (`next/image`, chargement différé) et visionneuse** : avant une
  capture, attendre `img.complete && img.naturalWidth > 0` (`waitForFunction`) ;
  la visionneuse (`.yarl__root`) s'ouvre en fondu, attendre ~1 s avant de la
  capturer. Sinon vignette grise et visionneuse transparente : de faux bugs.
- **Remettre un texte modifié par un scénario** : en SQL, à l'octet près
  (vérifier par `md5`), pas par l'interface. Tout enregistrement par le
  formulaire rogne les espaces de bord : un énoncé hérité en est réécrit, même
  si le scénario ne touche que l'explication.

## Concurrence & état partagé

- **`workers: 1`** (config, toujours) : `chromium-auth`/`chromium-admin` partagent
  l'état d'un même compte. `describe.configure({ mode: "serial" })` ne protège qu'À
  L'INTÉRIEUR d'un fichier ; `workers:1` protège ENTRE fichiers. Ne jamais repasser
  à >1 worker pour ces projets.
- **Collision examen** (RÉSOLU 3.B) : il n'y a qu'UN examen in-window (le reset).
  Les specs qui **consomment/complètent** l'examen (`examen-blanc-auto-submit`
  s'exécute avant `examen-blanc` — tri ASCII `-`<`.`) cassaient les suivantes
  (« Déjà passé »). Désormais chaque fichier `examen-blanc*` **seede son propre
  examen** via `seed-exam` en `beforeAll`, le **cible par `exam-card-{id}`** (POM
  `clickStartExamById`), et nettoie en `afterAll`. Ne plus dépendre de l'unique
  examen partagé.
- **Examen passable une fois** : `startExam` idempotent pour `in_progress` → POM
  `acceptWarningOrResume()`.
- **Pause = déclenchée par l'utilisateur**, PAS automatique à mi-parcours (l'ancien
  modèle pré-refonte). Le bouton `btn-pause` du header n'apparaît que si l'examen
  a `enablePause:true` (→ `mode.pause="rest"`). Le clic affiche un overlay OPAQUE
  qui occulte tout le contenu de questions (anti-triche D3) ; l'overlay décompte le
  temps RESTANT (vers le bas, plafonné à `pauseDurationMinutes`), il ne compte pas
  vers le haut. **Une seule pause** autorisée (`totalPauseDurationMs>0` la bloque)
  → après reprise, `btn-pause` disparaît. Tout tester dans UN parcours.
- **Timers/auto-submit** : `page.clock.install()` APRÈS que le timer soit visible
  (sinon race sur `serverStartTime`), puis `fastForward("3:00:00")`. Cf.
  `examen-blanc-auto-submit.spec.ts`.

## Audience des examens (sémantique pour les specs)

`audienceType ∈ {subscribers, restricted}`. L'appartenance à `exam_audience`
**octroie l'accès même sans abonnement**. Les examens `restricted` sont **masqués
aux non-membres** (liste, dashboard, leaderboard) ; admin voit tout ; `startExam`
refuse un non-membre (`NOT_IN_AUDIENCE`) ; `getExamWithQuestions` → `null`/`notFound`
pour un outsider. **Éligibilité par-examen** (corrigé) : `ExamListItem` expose
`audienceType` et le client calcule `isEligible = hasExamAccess || audienceType==='restricted'`
(un examen `restricted` présent dans la liste implique l'appartenance via le filtre
d'audience) → un membre sans abonnement peut le démarrer. Couvert par `examen-audience.spec.ts`.

## Images d'explication (anti-triche)

`explanation-images` n'est rendu qu'en `QuestionCard variant="review"` (correction).
Garanti **absent** en passation : examen (`variant="exam"`, DAL sans niveau de
révélation) et entraînement test `in_progress`. Correction entraînement : eager
(`getTrainingSessionResults`) ; correction examen : lazy + **après `endDate`**
seulement (`getExamQuestionExplanations`). Vitrine `/evaluation/quiz` = questions
**aléatoires** → n'y tester que l'anti-triche en passation. Seed via
`seed-explanation-image`. **Couverture** : la VRAIE garde anti-fuite est
l'intégration `tests/integration/passation-anti-cheat.test.ts` (seed image
`explanation` + assert `getExamWithQuestions` ne la laisse pas transiter — le
canal DAL) ; l'e2e `examen-explication.spec.ts` n'est qu'un **smoke UI**
(`variant="exam"` ne rend jamais `explanation-*`, donc ne capterait pas une fuite
DAL). L'affichage **à la correction** est couvert HORS e2e, à toutes les couches :
DAL `tests/integration/explanation-images.test.ts` (`getExamQuestionExplanations`
sur examen **clos** + participation complétée ; `getTrainingSessionResults` eager ;
`getQuizAnswerKey` vitrine ; + anti-fuite côté énoncé) et rendu
`tests/components/QuestionCard.test.tsx` (variant `review` + images → `explanation-images`
rendu ; variant `exam` → jamais). Un e2e dédié serait redondant (et exigerait de
muter le texte `questionExplanations` d'une question partagée + une URL d'image bidon).

## Segmentation projets (`testMatch`)

Chaque fichier de test est listé dans EXACTEMENT UN projet de `playwright.config.ts` :
`chromium` (public, pas d'auth), `chromium-auth` (storageState user),
`chromium-admin` (storageState admin). Tout nouveau spec doit être ajouté au bon
`testMatch`. Un spec à 2 rôles → le splitter (`-student`/`-admin`).

## ESLint + fixtures Playwright

Le callback `use` des fixtures (`e2e/fixtures/base.ts`) déclenche un faux positif
`react-hooks/rules-of-hooks` → garder l'`/* eslint-disable react-hooks/rules-of-hooks */`
en tête de fichier.

## ESM — pas de `__dirname`

`"type": "module"` → `const __dirname = path.dirname(fileURLToPath(import.meta.url))`.

## Gate

`bun run type-check` + `bun run lint` (PAS `bun run check` ni `prettier --check .` —
CRLF working-tree pré-existant = faux signal). `bunx prettier --write` uniquement sur
les fichiers touchés. Warnings SonarLint (`typescript:Sxxxx`) = IDE-only, n'échouent
pas le gate.
