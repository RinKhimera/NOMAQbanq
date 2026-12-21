---
paths:
  - "features/**"
  - "app/**"
  - "components/**"
  - "tests/integration/**"
  - "drizzle/**"
---

# Data Layer (Drizzle) + Server Actions / Components

Patterns du data layer Drizzle (code `features/**` + les écrans qui le câblent).
Les règles métier des examens et de la banque de questions vivent dans
`exams.md`, les courriels dans `email.md`, les tests d'intégration dans
`testing.md`.

## DAL (`features/<domaine>/dal.ts`)

- `import "server-only"` + self-guard (`requireSession`/`requireRole` de
  `@/lib/auth-guards`, ou `getCurrentSession` de `@/lib/dal`) + React `cache()` +
  colonnes ciblées. Comptes via SQL live (`count(*) filter (where …)`), pas de
  tables d'agrégat.
- **Forme-pont quiz = un seul type, un seul mappeur.** `QuizQuestion`
  (`components/quiz/runner/types.ts`) est possédé par le moteur de quiz et
  importé en `import type` par les DAL, jamais redéclaré : sa partie révélée
  est `Revealed`, le type de retour du verrou de clé de réponse. Toute DAL qui
  livre des questions aux composants passe par le mappeur `toQuizQuestion` de
  `features/questions/quiz-bridge.ts` (qui possède aussi `fetchImages`,
  `groupImages` et la dérivation CDN) : `level: null` = énoncé
  seul (passation, quiz public), sinon le verrou décide ce qu'il blanchit. Ni
  spread de champs de correction à la main, ni mapping dans les pages, ni cast
  au point de montage — `tsc` est la garde, `tests/integration/passation-anti-cheat.test.ts`
  le filet.
- Partage de types vers les clients : `import type { X } from "@/features/.../dal"`
  (le module `server-only` est effacé à la compilation — pas de fuite dans le
  bundle client).

## Server Actions (`features/<domaine>/actions.ts`)

- `"use server"` → guard → `zod.safeParse` (early `fail(message)`) → écriture →
  `revalidatePath`.
- **Catch fallback = `captureServerError`** (`lib/observability.ts`) : tag
  statique + `{ userId }` si en scope — JAMAIS de payload (PII). Réservé aux
  exceptions inattendues : les erreurs métier mappées (zod, TIME_UP,
  ACCESS_EXPIRED, 23505 username, `resource_missing` Stripe, `APIError` Better
  Auth…) `return fail(...)` SANS capture (sinon on recrée le bruit filtré en
  #105). Codes pg : `getPgErrorCode`/`isPgUniqueViolation` (`lib/db-errors.ts`)
  — ne JAMAIS tester `error.code` en surface (Drizzle enveloppe dans `cause` ;
  branche morte, bug updateProfile). Les route handlers qui catchent puis
  répondent 500 (webhook Stripe) DOIVENT capturer eux-mêmes : `onRequestError`
  ne voit jamais une erreur catchée.
- **Concurrence par utilisateur** : `db.transaction` + `SELECT … .for("update")`
  (verrou de ligne) englobant check + insert. Postgres (READ COMMITTED) ne
  sérialise pas les checks applicatifs — sans le verrou, deux requêtes
  concurrentes passent toutes deux le check. Un `EXISTS (…)` dans le `WHERE`
  d'un UPDATE NE suffit PAS contre une transaction concurrente en vol : il lit
  la dernière version committée et ne se met pas en file derrière un `FOR UPDATE`
  détenu (ex. `saveExamAnswer` vs `finalizeExam` sur la même participation →
  verrou de ligne, pas EXISTS).
- **Lectures d'une transaction en séquence, jamais `Promise.all` sur `tx`** :
  une transaction tient une seule connexion, qui n'exécute qu'une requête à
  la fois (pg met les suivantes en file, pg@9 les refusera). Verrou :
  `tests/architecture/transaction-queries.test.ts`.
- **Le cron est une liste** : `SCHEDULE` (`features/cron/schedule.ts`), exécutée
  par `runSchedule` (`features/cron/run.ts`). Ajouter une tâche = ajouter une
  entrée `{ key, label, tag, run }` à la bonne place, avec sa contrainte
  d'ordre en commentaire à côté ; ni la route ni son test ne changent.
  Chaque tâche de clôture ou d'envoi borne son lot par passage (`limit`) ;
  les purges par date n'en ont pas. Débit quotidien =
  borne × nombre de passages de `vercel.json`. Changer l'horaire impose de
  recalculer chaque borne et les débits cités en commentaire.
- **`sql` brut dans un select Drizzle mono-table** : `${exams.id}` y est rendu
  sans préfixe (`"id"`), donc une sous-requête corrélée vise sa propre table et
  renvoie 0 en silence. Écrire la corrélation qualifiée (`"exams"."id"`) ou
  passer par une jointure.
- **Pagination keyset sur un timestamp** : la colonne doit être en
  `precision: 3` (ou la clé passée par `date_trunc('milliseconds', …)`),
  sinon un curseur en ISO ms décale `firstIndex` et peut masquer la page
  suivante. Un curseur qui ne mène plus à rien (ligne supprimée) ramène en
  tête de liste.
- **Helper pur dans un module `"use client"`** : appelé depuis un Server
  Component, il devient une référence client et casse au rendu
  (`getAccessStatus`). Un module de helpers purs ne porte pas `"use client"`.
- **Constante partagée client/serveur** (taille de page, nom de paramètre
  d'URL) : dans un module pur de `lib/`, jamais exportée par une DAL
  `server-only` (inimportable côté client) ni par un module `"use client"`
  (référence client côté page).
- **Jamais d'appel au `db` global depuis une fonction exécutée dans une
  transaction** : le pool est à `max: 5` avec `connectionTimeoutMillis: 10_000`
  (`db/index.ts`), donc réclamer une 2ᵉ connexion pendant qu'on en détient une
  bloque 10 s puis échoue — mieux qu'avant (blocage indéfini), mais toujours un
  bug à corriger à la source. Ce qu'une transaction doit lire ailleurs se résout
  avant de l'ouvrir et se passe en paramètre (`hasAccess` dans
  `createTrainingSession`), se lit par l'exécuteur de la transaction
  (`hasActiveAccess(tx, …)`, `requireAttempt(tx, …)`), ou s'exprime en
  sous-requête corrélée dans la requête elle-même (`excludeLocked`). Le pool retente par
  ailleurs l'**acquisition** sur les erreurs de réveil Neon 53300/57P03
  (`db/retry-pool.ts`, post-mortem NOMAQBANQ-1F) — sûr car aucune requête n'est
  encore partie ; ne JAMAIS étendre ce retry aux requêtes elles-mêmes ni au
  timeout de file local (sans code pg), que retenter aggraverait.
- **Narrowing TS** : renvoyer la valeur DEPUIS le callback de transaction
  (`const r = await db.transaction(async tx => { … return v })`), PAS via un
  `let` capturé dans la closure — TS ne le narrow pas après un garde `if (!r)`
  (erreur `TS2698 Spread types may only be created from object types`).
- **`onConflictDoUpdate`** : dédupliquer le tableau de `values` par la clé de
  conflit AVANT l'insert. Un doublon dans un seul INSERT → **Postgres 21000**
  (« ON CONFLICT … affecte 2× la même ligne ») = toute la soumission échoue.
- **Upload médias (presigned POST)** : l'upload passe par S3 en direct, pas par
  le serveur. Pattern : Server Action gardé → validation type + rate-limit
  consommé À L'ÉTAPE PRESIGN → `createPresignedUpload(storagePath, contentType)`
  (clé dérivée serveur, non falsifiable). Le client POST le fichier à S3, puis un
  Server Action persiste le `storagePath` (avatars : `confirmAvatarUpload`, qui
  re-vérifie le préfixe `avatars/{ownId}/` anti-IDOR — y compris pour la
  suppression de l'ANCIEN avatar au remplacement ; images question :
  `setQuestionImages` au save). Suppression CDN via `tryDeleteFromStorage`
  (best-effort, après commit DB). Voir `lib/aws.ts` / `lib/storage.ts`.
- **Avatars** : toujours `<UserAvatar name image className fallbackClassName>`
  (`components/shared/user-avatar.tsx`) — JAMAIS `AvatarImage src={user.image}`
  brut ni `next/image` sur `user.image` (valeur polymorphe : clé S3 brute
  legacy, URL Google/CDN morte, `data:`). Le primitif `ui/avatar.tsx` est
  du shadcn stock, sans logique CDN. Initiales : `getInitials` (`lib/utils.ts`),
  ne pas dupliquer.

## Écrans (Server Component + wrapper client)

- Page = Server Component qui fetch la DAL et passe en props à un `*-client.tsx` ;
  mutations via Server Actions + `router.refresh()` (pas de réactivité temps réel).
- **Jamais de `location.reload()` après une Server Action qui fait `revalidatePath`** :
  la réponse porte déjà la page à jour en flux, et l'action se résout avant la fin
  de ce flux. Recharger le coupe (Safari : `TypeError: Load failed`, capté par
  `error.tsx`) et efface le toast. Appel client hors Server Action (`authClient`) :
  `startTransition(() => router.refresh())`.
- **Appels client de Server Actions — jamais d'`await` nu** : un rejet réseau
  (« Failed to fetch ») contourne le garde `if (!res.success)` → unhandled
  rejection, spinner figé, optimiste non rollback (post-mortem Sentry
  NOMAQBANQ-1A, 2026-07-12). Mutations : `callAction(() => action(x))`
  (`lib/safe-action.ts`) — ne throw jamais, convertit le rejet en
  `{ success: false, error }` discriminable par les gardes existants ;
  `{ retries: n }` RÉSERVÉ aux actions idempotentes (upserts quiz).
  **Deploy skew** : `callAction` détecte `UnrecognizedActionError` (bundle
  périmé après déploiement) via `unstable_isUnrecognizedActionError`
  (`next/navigation`), ne retente JAMAIS ce cas, renvoie `DEPLOY_SKEW_MESSAGE`
  et affiche LUI-MÊME un toast central « Recharger » (id `deploy-skew`,
  dédupliqué) — exception assumée à « les toasts vivent dans les pages » :
  événement d'infrastructure, plusieurs pages toastent un message métier
  hardcodé qui masquerait le remède. Piège tests : un
  `vi.mock("next/navigation", …)` PARTIEL dans un test qui fait rejeter une
  action via `callAction` doit fournir `unstable_isUnrecognizedActionError`
  (ou utiliser `importOriginal`), sinon le rejet frappe le proxy Vitest avec
  une erreur cryptique. Lectures :
  try/catch dans la transition, ou `.catch` sur toute chaîne `.then` d'effet
  (toujours sortir du skeleton). Le moteur quiz traite tout throw de callback
  comme `{ ok: false }` (rollback) et sérialise les envois de réponses par
  question ; les toasts vivent dans les callbacks des pages. `authClient.*`
  résout `{ error }` sur une réponse en erreur mais REJETTE quand la requête
  n'aboutit pas (NOMAQBANQ-3G) : tout appel attendu dans un
  gestionnaire passe par `callAuth(() => authClient.x(…))`
  (`lib/auth-errors.ts`), qui rend le rejet en `{ error }` lisible par
  `mapAuthError` ; pas de `callAction`.
- **ESLint `react-hooks/purity`** (échoue `bun run check`) : pas de `Date.now()`
  ni `new Date()` argless dans le corps de rendu d'un composant (même un Server
  Component async) → extraire l'horloge dans un helper au scope module.
- **Hydration — formatage locale-dépendant** : `(n).toLocaleString()` / `Intl.*`
  SANS locale explicite produit un séparateur de milliers différent côté serveur
  (Node) vs client → _hydration mismatch_ (« 2 880 » ≠ « 2 880 » à l'œil ; l'arbre
  est régénéré côté client et l'état local peut sauter). Toujours passer une locale
  fixe : `n.toLocaleString("fr-CA")`.
- **Hydration — fuseau des dates** : `format()` de date-fns rend dans le fuseau
  du RUNTIME → serveur en UTC (TZ=UTC en prod/CI) vs navigateur en heure locale
  = mismatch systématique de 4-5 h, et de jour entier près de minuit (post-mortem
  Sentry NOMAQBANQ-5, 29 users). TOUT formatage de date passe par `lib/format.ts`,
  qui ancre l'instant sur `America/Toronto` via `TZDate` (`@date-fns/tz`) — ne
  JAMAIS appeler `format()` de date-fns directement dans un composant rendu côté
  serveur ; ajouter un helper au module plutôt qu'un `format()` inline. Une échéance
  que le lecteur pourrait prendre pour son heure locale (ouverture/fermeture d'examen)
  s'affiche via `formatDeadline`, qui suffixe « (heure de l'Est) » — sans ça un
  étudiant hors Québec se trompe de plusieurs heures sur la fermeture.
  Exceptions assumées, à ne pas « corriger » sans réfléchir :
  - date pickers admin : `toLocalDay` / `fromLocalDay`
    (`exam-form-model.ts`) lisent la valeur dans le fuseau du navigateur,
    cohérente avec ce que l'admin vient de cliquer ;
  - `formatFileTimestamp` (nom de fichier d'export) : lu dans le fuseau du
    navigateur, l'horloge de celui qui enregistre le fichier ;
  - `SESSION_DATE_FMT` (`features/users/dal.ts`) : formatage côté DAL, antérieur
    au module et volontairement autonome ;
  - `formatIsoDay` (jour ISO : séries de `getRevenueByDay`, fenêtre d'un
    examen, date de révision du guide) : `parseISO` sur du date-only
    (`YYYY-MM-DD`) rend bien le même jour partout — le bucket SQL est lui aussi
    un jour de l'Est depuis la correction de #132.
- **Filtres et agrégats « par jour » : transporter une journée civile, pas un
  instant.** Un instant ne désigne pas un jour (minuit local à Paris tombe la
  veille à Toronto), et une borne de fin posée sur le minuit du dernier jour
  exclut la journée entière. Convention : `YYYY-MM-DD` sur le fil, résolu côté
  DAL par `startOfAppZoneDay` / `startOfNextAppZoneDay` (borne haute
  **exclusive** — le `timestamptz` de Postgres est plus fin que le ms JS), et
  bucket SQL via `at time zone ${APP_TIME_ZONE}`. Une suite de jours se
  construit avec `shiftCalendarDay`, jamais en soustrayant 24 h : aux
  changements d'heure une journée civile fait 23 ou 25 h.
- **Ces helpers vivent dans `lib/app-zone.ts`, pas dans `lib/format.ts`.** La
  séparation est une contrainte de charge, pas un rangement : `lib/format.ts`
  tire `date-fns` et sa locale française, et l'importer depuis `features/**`
  faisait entrer ce graphe dans presque tous les tests d'intégration — mesuré à
  +60 s d'import sur la suite. `lib/app-zone.ts` ne dépend que de `@date-fns/tz`
  (zéro dépendance). Ne pas ré-exporter l'un depuis l'autre : la frontière ne
  tient que si le code serveur importe `lib/app-zone` directement. Une date
  dans un message de refus d'une Server Action : `await import("@/lib/format")`
  dans la branche d'erreur seulement (`frozenMessage`,
  `features/questions/actions.ts`), jamais en import statique.
- **Hydration — bruit tiers filtré** : les crashs `$RS` (`Cannot read properties
of null (reading 'parentNode')`, script inline du streaming React) causés par
  un tiers qui mute le DOM (traduction, extension, proxy) sont DROPPÉS par le
  `beforeSend` d'`instrumentation-client.ts` (double condition message + frame
  `$RS`, volontairement étroite). Ne JAMAIS élargir ce filtre à d'autres erreurs
  d'hydratation sans audit préalable de l'arbre rendu (grep `toLocaleString()`/
  `new Date()`/`Date.now()`/`useId`/`typeof window` sur les composants rendus
  côté serveur) — un vrai mismatch applicatif doit rester visible dans Sentry.
- **Rejet réseau passé par un `fetch` tiers, filtré** : une extension qui
  enveloppe `window.fetch` laisse sa propre promesse sans `catch`, et l'échec
  réseau d'une Server Action déjà absorbé par `callAction` ressort en
  « unhandled rejection » (NOMAQBANQ-1Q). `isThirdPartyFetchRejection`
  (`lib/sentry-filters.ts`) le droppe sur triple condition : rejet non géré,
  message d'échec réseau (pas une annulation), frame d'un script étranger
  (`.js` hors de `app:///_next/`, ou schéma d'extension). Même consigne : ne
  pas l'élargir sans preuve dans l'événement brut — un rejet dont toute la pile
  est notre bundle reste visible.
- **Rejet d'un script injecté, filtré** : un script collé dans la console ou
  injecté par un outil d'automatisation (agent de navigation pilotant l'admin)
  rejette avec une pile sans aucun fichier (NOMAQBANQ-39, NOMAQBANQ-3B).
  `isInjectedScriptRejection` le droppe sur triple condition : rejet non géré,
  aucune frame avec fichier, au moins une frame avec numéro de ligne (une
  fonction native est aussi `<anonymous>`, mais sans ligne : une pile de
  natives seules reste visible). Le `removeChild` de React qui suit un
  `<body>` réécrit par un tel script n'est PAS filtré (signature commune aux
  vrais bogues) : lire le premier instantané DOM du replay, puis archiver.
- **Navigateur sans interface, filtré** : `isHeadlessRuntimeError` droppe
  toute erreur dont la pile porte une frame interne d'Obscura ou de Deno
  (`<obscura:…`, `ext:…`), absente de tout navigateur d'utilisateur
  (NOMAQBANQ-3C).
- **Erreur d'hydratation par nœud injecté** : React 19 ne saute un nœud
  étranger du `<body>` que si sa balise diffère de celle attendue ; un `<div>`
  injecté par une extension avant l'hydratation est pris pour le nôtre →
  mismatch. Signature dans le replay : texte servi et texte régénéré
  identiques, `<div>` vide en tête de `<body>` absent du HTML de prod, souvent
  sur un chargement `back_forward` lent (NOMAQBANQ-1E, 2026-11-03). Ce n'est pas
  un bug applicatif : archiver, ne pas filtrer.
- **Hydration — coordonnée en texte sur iOS** : iOS enveloppe un numéro de
  téléphone écrit en texte dans un lien `tel:` avant l'hydratation → mismatch
  (NOMAQBANQ-3E, FAQ) ; courriels, dates et adresses subissent le même sort
  selon le navigateur. Les quatre détections sont coupées pour tout le site
  (`formatDetection` de `app/layout.tsx`) : une coordonnée qui doit être
  cliquable se rend en lien `tel:` / `mailto:` explicite.
- **Traduction automatique de la page, interdite** : Google Traduction
  remplace les nœuds de texte par des `<font>` ; au rendu suivant React lève
  `insertBefore` ou `removeChild` (NOMAQBANQ-3D, écran d'erreur à la reprise
  d'une pause d'examen ; signature dans le replay :
  `<html class="translated-ltr">`). Toute page interactive y est exposée :
  la traduction est interdite pour tout le site (`translate="no"` sur
  `<html>` et balise `google: notranslate`, `app/layout.tsx`). Une autre
  langue se livre par l'application, pas par le navigateur ; ne pas lever le
  verrou zone par zone.
- **Méthode JavaScript récente côté client** : `tsconfig` (`lib: esnext`) laisse
  passer une méthode que les vieux navigateurs n'ont pas, et rien ne la comble
  au build. `toSorted` est polyfillé par `lib/polyfills.ts`, appliqué dans
  `instrumentation-client.ts` avant l'hydratation (NOMAQBANQ-37, Samsung
  Internet 19). Une autre méthode ES2023+ (`toReversed`, `findLast`, `with`…)
  utilisée dans un composant client s'y ajoute avec son test.
- **ESLint `react-hooks/set-state-in-effect`** : pas de `setState` synchrone dans
  un `useEffect`. Fetch-par-id → tracker l'id chargé (`useState<{id,q}>` +
  comparer `state?.id === currentId`) au lieu d'un reset synchrone.

## Migrations (`drizzle/`)

- Les migrations s'appliquent au build Vercel de prod, AVANT la bascule : la
  version précédente sert le trafic pendant tout le build, et après un échec.
- **Retirer une colonne = deux déploiements.** Drizzle nomme TOUTES les
  colonnes de son schéma dans chaque INSERT (`default` pour celles qu'on
  omet) : un `DROP COLUMN` dans le déploiement qui la retire du schéma casse
  les insertions de la version en service pendant le build. Déploiement N :
  retirer la colonne du schéma (elle reste en base) ; N+1 : migration manuelle
  `bunx drizzle-kit generate --custom --name …` en `DROP COLUMN IF EXISTS`.
- **Develop se migre à la main** : le build ne migre que la prod. Après
  `db:generate`, lancer `bun run db:migrate` (develop) avant tout test au
  navigateur, sinon tout code qui lit la nouvelle colonne échoue.
- **Le migrateur ne compare que les dates** (`when` du journal), jamais le
  contenu : il applique ce qui est plus récent que la dernière migration
  enregistrée. Modifier un `.sql` déjà appliqué ne rejoue rien, et une
  migration plus ancienne que la dernière appliquée (deux branches qui en
  génèrent chacune une) est sautée en silence : la régénérer plutôt que la
  réordonner.

## Gates

- `bun run check` = `prettier --check . && tsc --noEmit && eslint --max-warnings 0`. **SonarLint**
  (codes `typescript:Sxxxx` : S3776 complexité cognitive, S6759 readonly-props,
  S7749 littéraux numériques…) est **IDE-only** et ne casse PAS `check` — ne pas
  refactorer pour les satisfaire.

## PII / frontière serveur-client

Pas de `experimental_taint*` (React) : activer `experimental.taint` dans
`next.config` bascule TOUT le répertoire `app` sur le canal React **experimental**
— tradeoff disproportionné en prod pour une app React stable. La protection PII
repose sur la **modélisation** (recommandation officielle Next), à maintenir :

- **DAL `server-only` + colonnes ciblées** : ne JAMAIS `select()` une colonne
  secrète (`password`, `account.{accessToken,refreshToken,idToken}`,
  `session.token`) pour de la donnée destinée au client.
- **Exception self-scoped (gestion de compte)** : `getLoginMethods` /
  `getUserSessions` (`features/users/dal.ts`) lisent `account` (`id`, `providerId`,
  `createdAt` — l'`id` est la poignée que `unlinkAccount` exige depuis
  better-auth 1.7) et `session` (`ipAddress`, `userAgent`, `updatedAt`, `id`)
  UNIQUEMENT pour l'utilisateur de la session courante, et NE sélectionnent
  JAMAIS `token`, `password`, ni les tokens OAuth. Afficher à l'utilisateur ses
  propres appareils/méthodes de connexion est un affichage volontaire (comme
  l'activity feed). Hors ce cas, les tables `account`/`session` ne sont lues par
  aucun DAL métier, avec UNE exception admin : la fiche d'un compte
  (`getUserFile`) lit les `account.provider_id` distincts d'un autre
  utilisateur (« Mot de passe », « Google ») et l'absence de ligne `account`
  (compte importé, jamais reconnecté depuis la migration ; la liste lit la même
  existence pour masquer la dernière connexion remplie d'office). Rien d'autre :
  jamais `session`, adresse IP, user agent, jetons ni mot de passe d'autrui.
- **Session brute jamais propagée au client** : `getCurrentSession`/
  `requireSession`/`requireRole` renvoient l'objet session Better Auth (qui porte
  `session.token`) — l'utiliser comme garde ou en extraire `session.user.id`/
  `role` UNIQUEMENT. Ne pas passer la session entière (ni `session.session`) en
  prop d'un composant client.
- Les emails/noms qui atteignent le client (profil de l'utilisateur, listes admin,
  activity feed) sont des affichages **volontaires** — ne pas les « durcir ».
- **Suspension (`user.banned`) = pas de session.** `getCurrentSession`
  renvoie `null` pour un compte suspendu ; aucune garde ni DAL ne doit tester
  `banned` par ailleurs. Le plugin admin refuse la CRÉATION de session d'un
  banni mais ne revérifie jamais une session existante : `banUser` supprime
  donc les sessions, et ce `null` couvre la requête en vol. Le journal vit dans
  `user_bans` ; le drapeau reste le verrou lu par le plugin.
