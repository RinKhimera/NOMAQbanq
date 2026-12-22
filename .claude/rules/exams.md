---
paths:
  - "features/exams/**"
  - "features/attempts/**"
  - "features/training/**"
  - "features/analytics/**"
  - "features/questions/**"
  - "features/objectives/**"
  - "features/cron/**"
  - "app/(passation)/**"
  - "app/(evaluation)/**"
  - "app/(dashboard)/**"
  - "app/(admin)/admin/examens/**"
  - "app/(admin)/admin/questions/**"
  - "components/quiz/**"
  - "tests/integration/**"
---

# Examens, tentatives et banque de questions

Invariants métier (vocabulaire dans `CONTEXT.md`). Les patterns génériques
(DAL, Server Actions, transactions, pièges Drizzle) sont dans `data-layer.md`.

## Tentatives et passation

- **Écriture sur une tentative = `requireAttempt`** (`features/attempts/guard.ts`,
  `docs/adr/0001`). Toute action qui écrit sur une participation ou une session
  d'entraînement ouvre `db.transaction` et appelle
  `requireAttempt(tx, { kind, ref, actor, now, verb })` : `SELECT … FOR UPDATE`
  sur la tentative (propriété dans le WHERE — autrui = `NOT_FOUND`), puis la
  politique du verbe (table en tête du module : fenêtre/TTL, accès, pause,
  budget). Refus par code, message par `refusalMessage(code, kind)` ; les refus
  propres à l'action (« question hors examen », « déjà en pause ») restent
  locaux. Plus de garde de statut dans le WHERE des UPDATE : le verrou est la
  discipline (seule exception : `closeAttempts`, qui sert aussi le balayage
  du cron sans verrou et re-vérifie « encore ouverte » dans son WHERE final).
  **Le cron est le seul écrivain de la clôture par expiration** :
  une action qui constate l'expiration refuse (`EXPIRED`) sans rien écrire.
  Les examens ferment à minuit : le formulaire admin ne propose que des
  dates, et `fromLocalDay` pose le minuit du navigateur de l'admin, à l'heure
  de l'Est. Le cron est calé dessus (`vercel.json`, passages à 4 h 05, 5 h 05
  et 6 h 05 UTC, sans heure d'été) : minuit à Toronto tombe à 4 h UTC en été
  et à 5 h UTC en hiver, d'où un passage 5 min après la fermeture et un
  réessai 1 h plus tard toute l'année (Vercel ne relance pas un appel en
  échec). Le troisième passage est un second réessai en été ; en hiver, celui
  de 4 h 05 UTC précède la fermeture et n'a rien à clore. Permettre une
  heure de fermeture, ou un admin hors de l'heure de l'Est, impose de revoir
  `vercel.json`.
  **La clôture elle-même a UN écrivain : `closeAttempts`**
  (`features/attempts/close.ts`, vocabulaire dans `CONTEXT.md`). Il possède le
  compte des justes, le dénominateur par type (questions de l'examen blanc
  pour une participation, nombre tiré pour une session d'entraînement), la
  garde « encore ouverte » et l'écriture (statut, score, `completedAt`) ;
  `{ id }` sous le verrou d'une action, `{ expiredBefore, limit, id? }` pour
  les crons et pour `createTrainingSession` qui libère la place.
  Un appelant ne recopie ni l'agrégat ni la formule (`scoreSql`) ni un UPDATE
  sur la tentative ; la règle est prouvée une fois dans
  `tests/integration/attempt-close.test.ts`, les tests des appelants ne
  gardent que leur mapping (statut demandé, crédit de pause). `isAutoSubmit`
  (client) n'a qu'un effet : exempter le `close` du budget — jamais une
  écriture de réponse.
- **Passation d'examen — invariante d'accès** : le contenu des questions n'est
  livré/écrit que pour une participation `in_progress` (créée par `startExam`,
  seul à vérifier finalisation + audience + fenêtre + accès + suspension à
  la création ; seuls l'audience et l'accès sont levés pour un admin).
  Suspendre un examen (`exams.is_active = false`, `CONTEXT.md` ; `suspendExam`
  et `liftExamSuspension` refusent un examen en préparation ou clos) ferme les
  NOUVELLES participations, admin compris, sans couper une épreuve en cours :
  `requireAttempt` ne lit pas `isActive`, volontairement. Il reste visible de
  qui le voyait. Repasser en préparation lève la suspension
  (`BACK_TO_PREPARATION`). **Ce qu'un étudiant voit = un seul prédicat**,
  `visibleToStudent` (`features/exams/dal.student.ts`) : liste, compteurs du
  tableau de bord, lecture d'un examen. Il porte l'audience et le masquage
  (`exams.is_hidden`, audience d'abonnés seulement : accès Examens actif ou
  participation) ; ne pas recopier ces conditions dans un lecteur. Le contenu
  d'un examen d'abonnés reste gardé à part par `examAccessMissing` : un ancien
  participant sans accès voit l'examen, pas sa correction. La page evaluation
  ne met les questions dans le payload RSC qu'en `in_progress` (le client
  `router.refresh()` après `startExam`) ; `getExamWithQuestions` re-garde
  `hasAccess("exam")` pour `subscribers` (défense en profondeur — un `null` sur
  la page détail rend la carte paywall à un non-abonné, PAS un 404 ; un abonné
  reçoit le 404, il n'a rien à acheter). Budget-temps anti-triche
  gardé À L'ÉCRITURE (verbe `answer` de `requireAttempt`, au-delà de
  `startedAt + completionTime + grâce`), pas seulement à la finalisation.
  Toute écriture du jeu de questions et `startExam` prennent un `FOR UPDATE`
  commun sur la ligne `exams` ; `requireAttempt` ne verrouille QUE la participation (`OF p`).
- **Une participation `in_progress` survit à son budget** : le cron ne la clôt
  qu'à la fermeture de l'examen. Une lecture « examen en cours » teste le
  budget (`remainingMs`) avant d'afficher un temps restant.

## Verrou de clé et lectures de score

- **Verrou de clé de réponse = un seul module**,
  `features/questions/answer-key-lock.ts` (voir `CONTEXT.md`). Tant qu'un
  examen contenant une question est ouvert, sa clé est retenue pour tout
  lecteur qui y participe (pour tout le monde sur le canal anonyme ; jamais
  pour un admin). Trois entrées, à ne pas contourner : `lockFor(viewer,
candidats)` → `Lock.reveal(row, niveau)` sur les canaux de RÉVÉLATION
  (correction d'entraînement, résultats et explications d'examen, notation du
  quiz public) — `reveal` décide quels champs de CORRECTION blanchir et pose
  `keyWithheld` ; `isCorrect` d'une réponse se masque à côté, par `Lock.has`,
  car il révèle la clé combiné à `selectedAnswer` ; `excludeLocked(viewer,
colonne)` dans le WHERE des canaux de
  SÉLECTION (corpus de révision, tirage du quiz public). Masquer la correction
  ne suffit pas : l'appartenance d'une question au lot « mes ratées » dit déjà
  « tu t'es trompé ». `pickRevisionQuestionIds` et `getRevisionCounts`
  prennent le `viewer` en paramètre **requis** : un oubli casse la
  compilation au lieu du silence. Une réponse dont la clé est retenue n'est
  **ni juste ni fausse** : `SessionResults` la compte « différée », et un
  lecteur qui dérive un compteur de `isCorrect` doit d'abord lire
  `keyWithheld`.
- **Lecture d'un score de tentative = un seul module**,
  `features/attempts/readable-score.ts` : `participationScore(lecteur)` et
  `trainingSessionScore(lecteur)` rendent le score, ou `null` s'il est retenu
  (ou, pour une série, si elle n'a pas été close avec un score). Le
  score enregistré compte les réponses différées, le lire à côté des
  compteurs qui les excluent (ou avant/après dans une moyenne) redonnerait la
  clé par soustraction. La colonne `score` de `exam_participations` et de
  `training_sessions` ne se lit nulle part ailleurs (verrou :
  `tests/architecture/attempt-score-reads.test.ts`). Le lecteur est une
  intention : `{ viewer }` (ce lecteur lit une ligne qu'il a le droit de
  lire : la sienne, ou celle d'autrui s'il est admin, jamais retenu ; un
  étudiant ne s'y passe pas pour la ligne d'un autre), `"owner"` (classement, percentile,
  courriel de clôture, suivi admin : la retenue s'indexe sur le PROPRIÉTAIRE
  de la ligne, son score lu par un camarade lui revient, et un lecteur admin
  y voit ce que voient les candidats ; cette forme n'existe pas pour une
  série, que nul autre que son propriétaire ou un admin ne lit) ou `"raw"` (lecture admin, agrégat de
  plateforme ; tout nouveau lecteur brut s'ajoute à la liste du verrou, avec
  sa raison). Une PARTICIPATION est retenue par son examen propre tant qu'il
  est ouvert (`end_date > now()`, la borne du verrou), réponses ou non — une
  participation auto-soumise sans réponse a un score `0` enregistré qui, lu
  pendant la fenêtre, fabrique « 0 réussi · 0 % » — et par toute réponse à une
  question d'un examen ouvert que passe son propriétaire. Une session
  d'entraînement n'a pas d'examen propre : retenue par ses réponses seules.
  La retenue se juge à l'horloge de Postgres, le masquage de la correction
  (`lockFor`) à celle de Node : à l'instant où un examen ferme, l'écart entre
  les deux peut rendre un score retenu à côté d'une correction ouverte, ou
  l'inverse ; accepté.
  Un agrégat s'écrit sur la projection, sans filtre à part (`avg(score)`,
  `count(score)`, `score >= seuil`) : un score retenu en sort de lui-même, et
  une moyenne sans lecture lisible est `null`, jamais `0` (faux « 0 % »). Le
  prédicat (`scoreWithheldForOwner`) et « quel examen retient »
  (`withholdingExamTitle`) restent dans le module du verrou, et le décompte
  des réponses données (`participationAnswerCount`,
  `trainingSessionAnswerCount`) vit avec la lecture du score, dont il partage
  la sous-requête ; un lecteur ne
  les compose pas. La règle est prouvée une fois dans
  `tests/integration/readable-score.test.ts`, les tests des lecteurs ne
  gardent que leur câblage. Les
  composants rendent `null` comme « retenu » (`formatScore`). Le score n'est
  jamais recalculé ni réécrit ; les vues de passation (`getExamSession`,
  `getTrainingSessionById`) ne le portent pas. Corollaire :
  `completeTrainingSession`/`finalizeExam` ne renvoient plus le décompte des
  justes au navigateur.
- **Population d'examen = un seul module**, `features/exams/population.ts`
  (`SUBMITTED`, `populationAccount`, `examPopulation`) : classement candidat,
  percentile et chiffres de la fiche. Ne pas recopier `role = 'user'`,
  `deleted_at IS NULL` ni la liste des statuts soumis (`isSubmitted` en est la
  forme TS). Un fragment SQL construit au chargement lit `@/db/schema` à
  l'import : jamais dans un module largement importé (`dal.shared.ts`), sinon
  un test unitaire qui mocke le schéma partiellement casse au chargement.
- **Tableau de bord étudiant** (`features/analytics/dal.dashboard.ts`) :
  `getMyDashboard(period)` porte la période (`lib/dashboard-period.ts`,
  journées civiles de l'Est, aujourd'hui compris) et la tendance contre la
  période précédente de même durée. Filtrés : score moyen, séries, courbes ;
  toujours sur « Tout » : examens complétés, disponibles, anneau N / M. Une
  participation soumise à un examen encore ouvert COMPTE comme complétée (le
  compte ne révèle rien) mais son score retenu sort de toute moyenne, de la
  courbe et du « N / M réussis ». Le taux de complétion divise par les examens
  disponibles (`visibleToStudent`, hors suspendus encore ouverts qu'il
  n'a pas commencés) les participations à CES examens : une participation à
  un examen suspendu compte comme les autres. Moyennes et tendance au
  PLANCHER (`floor`, tendance calculée sur les moyennes brutes) : 59,67 ne
  s'affiche jamais 60 % « réussite », un recul de 1,7 s'affiche −2. La
  courbe d'entraînement est une moyenne par semaine civile
  (`date_trunc('week', … at time zone …)`), bornée strictement par la
  période : une semaine entamée avant ne compte que ses jours dans la
  période (`startDay`, libellé « Depuis le … ») ; une semaine sans série
  lisible n'a pas de point, jamais un point à 0.
- **Page Progression** (`features/analytics/dal.progression.ts`,
  vocabulaire dans `CONTEXT.md`) : la maîtrise a UNE règle,
  `latestAnswersSql` + `masteryPercent` (`answers-sql.ts`), lue par
  `masteryCounts` (`mastery.ts`) : la page la projette par `toDomainMastery`,
  le tableau de bord par `domainMastery` (`getMyDomainMastery`) ;
  la tendance relit la même règle sur les réponses d'avant le début de la
  période, et vaut l'écart des parts BRUTES au plancher (`masteryTrend`),
  comme la tendance du score moyen, jamais l'écart de deux maîtrises
  arrondies. Couverture, maîtrise par objectif et réponses de la période
  écartent une question à clé retenue au numérateur ET au dénominateur
  (`excludeLocked`), comme « Questions non vues ». Les compteurs de révision
  par domaine (`getRevisionCountsByDomain`) partagent les prédicats de
  `getRevisionCounts`. Le « N / M réussis » de la bande est celui de la
  période (`periodGradedCount`), l'anneau du tableau de bord reste sur
  « Tout ». Un jour d'activité ne compte qu'une série `completed` ou une
  participation soumise, à l'heure de l'Est ; une participation
  `auto_submitted` compte le jour de son début (`started_at`), car le cron
  peut la clore des heures après l'épreuve.

## Composition d'un examen

- **Examen en préparation** (`exams.finalized_at IS NULL`, `CONTEXT.md`) :
  dates et durée nullables, exigées par la contrainte
  `exams_finalized_complete` dès la finalisation. Toute lecture étudiante
  filtre `finalized_at IS NOT NULL` (liste, page, classement, résultats,
  tableau de bord) et lit les dates par `finalizedDates`/`finalizedDate`
  (`features/exams/dal.shared.ts`), qui affirment l'invariant ; une lecture
  qui part d'une participation n'a pas à filtrer (`startExam` refuse un examen
  non finalisé, admin compris, et le jeu ne repasse en préparation qu'avant
  la première participation). Côté admin, `getAdminExam` et `adminPhaseOf`.
  Un compteur par phase filtre `finalized_at` en plus des dates : un examen
  remis en préparation garde les siennes. Écritures : `saveExam`
  (« Enregistrer » : titre et visé suffisent à le rendre valide, mais dates,
  pause et audience sont toujours envoyées, un champ omis est refusé, jamais
  lu comme « effacer » ; seul `questionIds` absent conserve le jeu) et
  `finalizePreparedExam` partagent avec les écritures du compositeur les
  étapes de `features/exams/actions.ts`, sous le verrou `exams FOR UPDATE` ; changer
  le jeu ou le visé d'un examen finalisé le remet en préparation (un visé
  ramené à la taille du jeu n'est pas un changement). Tout écrivain pose
  `finalized_at` et `target_question_count` explicitement : aucune des deux
  colonnes n'a de défaut, fixtures de test comprises. Le verrou
  de clé anonyme couvre aussi un examen en préparation, dates ou non.
- **Compositeur d'examen** : la règle de complétion est pure
  (`planCompletion`, `features/exams/completion.ts` : prorata des questions
  disponibles par domaine, anciennes puis récentes du même domaine, report
  sur les autres domaines, jamais une clé à vérifier) ; la DAL fournit l'offre
  (`getBankSupply`) et tire au hasard (`drawFromBank`). Les écritures
  (`addExamQuestions`, `removeExamQuestions`) passent par `composeTx`, sous le
  verrou de l'examen, avec les gardes de `saveExam` (participation, visé) ;
  l'aperçu n'écrit rien.
- **Dernière utilisation** : `notUsedInLastExams(n, colonne)`
  (`features/questions/last-use.ts`), prédicat corrélé (examens par date
  d'ouverture, suspendus compris, examens en préparation exclus) ; sa
  lecture par question est `getLastUses` (même ordre), et une question est
  récente quand cet examen est l'un des `RECENT_EXAMS_DEFAULT` derniers.

## Banque de questions

- **Clé à vérifier / clé confirmée = une règle, deux formes** :
  `keyReview` (`features/questions/key-review.ts`, pure : fiche, formulaire)
  et `keyToVerifySql` (`features/questions/dal.ts` : onglet, compteur, export),
  sur les mêmes constantes. Une confirmation tient tant que les réponses n'ont
  pas doublé (10 nouvelles au moins) ; `updateQuestion` l'efface quand
  l'énoncé, les options ou la clé changent. **Question figée** : tant qu'un
  examen finalisé **en cours** (`start_date <= now() < end_date`) contient la
  question, `updateQuestion` refuse sous verrou de la ligne un changement
  d'énoncé (aux espaces de bord près), d'options ou de clé, et
  `setQuestionImages` un changement du jeu `statement` (le même jeu réécrit
  passe ; `explanation` jamais refusé). Le refus nomme l'examen qui ferme le
  plus tard (départage par identifiant). Un examen à venir, en préparation
  ou clos ne fige rien ; d'où le refus de `saveExam` de repousser dans le
  futur l'ouverture d'un examen qui a des participations
  (`POSTPONE_STARTED`). Le
  formulaire annonce le gel d'un examen à venir (`freezeOf`,
  `question-page-data.ts`). Différent du verrou de clé, qui couvre aussi
  l'examen à venir.
- **Classement du CMC** (`lib/cmc-classification.ts`, vocabulaire dans
  `CONTEXT.md`) : les listes, libellés et définitions de la dimension des
  soins et de l'activité du médecin vivent dans ce module pur, que les enums
  Postgres reprennent. Les colonnes sont nullables (question à classer) ;
  `createQuestion` et `updateQuestion` exigent les deux valeurs,
  `classifyQuestion` n'écrit qu'elles : sans verrou (la dernière écriture
  gagne), permise sur une question figée, sans effet sur la clé confirmée ni
  sur la date de modification.
  « À classer » a une forme SQL, `unclassifiedSql` (onglet, compteur, export,
  file `getClassificationQueue`), et une forme TS, `isClassified`. La file et
  `classifyQuestion` couvrent aussi une question supprimée qu'un examen
  contient encore (`classifiableSql`) : sans elle, le rendement de cet examen
  ne s'afficherait jamais. L'onglet de la liste ne montre que la banque. Le
  classement suit la clé : `toQuizQuestion` ne le porte ni à `level: null`,
  ni quand le verrou retient la clé (l'activité du médecin écarte à elle seule
  des choix) ; le select de passation d'un examen ne le lit pas, celui d'une
  série le lit et le pont l'écarte (filet : `passation-anti-cheat.test.ts`).
  Conséquence : tant qu'un examen ouvert retient une question, le rendement
  par dimension et par activité d'un examen clos qui la partage ne s'affiche
  pas pour ce lecteur. Le rendement d'un examen est
  `examPerformance` : `null` dès qu'une question de l'examen est à classer,
  réponses à correction différée hors numérateur et dénominateur, pourcentage
  au plancher, `percent: null` sans question corrigeable.
- **Référentiel des objectifs du CMC** (`features/objectives/`, vocabulaire
  dans `CONTEXT.md`) : toute question porte `objective_id`, jamais un libellé
  libre. Les règles d'un libellé et la clé normalisée vivent dans `label.ts`
  (pur, partagé avec le formulaire ; la migration 0023 recopie le nettoyage
  en SQL). Toute écriture d'un libellé pose aussi
  `cmc_objectives.normalized_key = objectiveKey(label)` (`labelled`, fixtures
  de test comprises), calculée en JS : Postgres n'a pas d'équivalent exact de
  `\p{Diacritic}` ni de `toLocaleLowerCase("fr")`, ne jamais la recalculer en
  SQL. Unicité de la clé entre objectifs valides : index partiel
  `cmc_objectives_normalized_key_key` (`WHERE needs_fix = false`, les valeurs
  invalides se réduisant souvent à une clé vide). `assertUniqueKey` la
  vérifie d'abord sous `pg_advisory_xact_lock` pour proposer l'objectif
  existant ; un `23505` (écriture hors du verrou) donne le même refus, sans
  capture (`settle`). Ordre des verrous : objectif(s), puis question —
  partout (`updateQuestion`, fusion, correction), sinon une fusion
  concurrente interbloque. Une entrée `needs_fix` (valeur invalide) n'est
  proposée nulle part et refusée par `createQuestion`/`updateQuestion`. La
  fusion et la correction ne changent que `objective_id` (date de
  modification comprise). Lecture du libellé : `objectiveLabelSql`, corrélée
  sur `"questions"`. La vitrine passe par `getCachedDomainObjectives`
  (étiquette `objectives`, 14 j), que toute écriture du référentiel invalide,
  comme les écritures de question qui changent domaine, objectif ou
  existence.
- **Suppression de question = hybride** (`deleteQuestion`) : on TENTE le hard
  delete, arbitré par les FK `restrict` — Postgres lève `23001`
  (restrict_violation ; PAS `23503`, réservé aux inserts) → fallback soft
  delete ; aucun check applicatif → aucune race. Hard = cascade DB + purge S3
  best-effort ; soft = médias CONSERVÉS (encore servis en passation/correction :
  `exams/dal` ne filtre pas `deletedAt`, c'est voulu). Audit/GC des orphelins :
  `bun run audit:medias` (dry-run ; `--purge` explicite ; exige `s3:ListBucket`).
- **Emphase de l'explication** (`features/questions/emphasis.ts`) : marqueurs
  `**`, `*`, `__` gardés dans le texte enregistré. Toute nouvelle surface passe
  par `CorrectionExplanation`, ou par `stripEmphasis` si elle n'affiche pas
  d'emphase (l'export JSON reste brut, exprès). Jamais d'emphase dans un choix : une réponse se compare au texte
  exact de l'option.
