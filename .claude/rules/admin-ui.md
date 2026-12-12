---
paths:
  - "app/(admin)/**"
  - "components/admin/**"
---

# Admin UI Rules

## Utilisateurs et transactions : pas de panneau latéral

- **Utilisateurs** : une seule vue détaillée, la page `/admin/utilisateurs/[id]`
  (fil d'Ariane). La liste (`?q=&role=&periode=&suspendus=1&segment=&tri=&page=`)
  pagine par offset, 20 lignes, parce qu'elle se trie par colonne.
- **Transactions** : « dossier client ». Liste des clients à gauche (keyset par
  20, `?q=&filtre=&apres=|avant=`), dossier à droite (`?client=`), transaction
  dépliée `?tx=` (posée par `history.replaceState`, sans requête serveur).
  L'historique d'un compte vit dans son dossier, jamais dans la fiche.
- **Etat derive de l'URL** : la page serveur lit les paramètres, l'écran client
  les réécrit dans une transition (rechargement en place, contenu conservé).

## Progression des étudiants : tableau et vue miroir

- **Tableau** `/admin/progression` : une ligne par étudiant (population de
  l'examen : ni admin ni compte supprimé ; suspendus et inactifs compris),
  chiffres de la bande de sa page Progression sur la période, « Dernière
  activité » toutes périodes. Une requête agrégée par page
  (`getStudentProgressList`), bâtie sur les fragments du tableau de bord et de
  la progression (`examBandSql`, `trainingBandSql`, `activityEventsSql`) :
  un chiffre n'a qu'une définition, ne pas le recopier. Valeur absente en
  dernier dans les deux sens. État dans l'URL (`progression-params.ts` :
  `?q=&acces=&actifs=1&periode=&tri=&ordre=&page=`).
- **Détail** `/admin/progression/[id]` : la vue étudiante elle-même
  (`ProgressionView` avec `student`), lue avec l'étudiant pour lecteur
  (`getStudentProgress` → `dashboardOf`, `progressionOf`, `examHistoryOf`) :
  score et clé retenus pour lui le restent. Sans actions étudiantes, chaque
  examen mène à la copie admin. Le lien du tableau porte `liste=1` : sans lui
  (fiche, lien direct), « Hors de la liste filtrée ». Voisins :
  `getStudentProgressNeighbors`. Consultation ni journalisée ni signalée.

## Questions : liste et page de détail

- **Liste** `/admin/questions` : onglets à compteur (Toutes, Clé à vérifier,
  Sans références, Sans classement, un seul passage SQL :
  `getQuestionTabCounts`), recherche, domaine, `FilterPanelButton` (images,
  dernière utilisation, examen précis, objectif dépendant du domaine,
  dimension des soins, activité du médecin), 20 lignes par offset. Tout l'état
  vit dans l'URL (`question-params.ts` :
  `?q=&onglet=&domaine=&objectif=&images=&dimension=&activite=&depuis=&examen=&tri=&ordre=&page=`).
  Chaque ligne porte son classement (`ClassificationPills`, `showMissing`).
- **Classer les questions** `/admin/questions/classer` (bouton de l'en-tête
  de la liste, toujours présent, et du bandeau de l'onglet « Sans
  classement », sur le domaine filtré) : la file
  `getClassificationQueue`, par lots de 25, regroupée par objectif. Une
  question classée quitte la file ; « Passer » la laisse et l'écran saute les
  questions passées (`?domaine=&passees=`). L'écran avance sur son état local
  (classées et passées de ce lot) : chaque enregistrement relit la file
  (`revalidatePath` de l'action), d'où le décompte borné aux questions que le
  lot montre encore ; l'écran ne navigue qu'au lot épuisé.
  Une question supprimée encore en examen y est signalée, sans lien vers sa
  fiche. Raccourcis : 1 à 4 (touche physique, sans Maj sur un clavier AZERTY)
  pour la dimension puis l'activité, Retour arrière, Entrée, S ; ignorés dans
  un champ. Entrée enregistre un classement complet où que soit le focus,
  sauf sur un lien ; incomplet, elle garde son rôle sur l'élément focalisé.
  Le formulaire de question porte les deux mêmes choix (`ClassificationPicker`), obligatoires.
- **Détail** `/admin/questions/[id]` : page seule, fil d'Ariane. Elle porte
  les paramètres de la liste d'où l'on vient : précédent / suivant
  (`getQuestionNeighbors`, mêmes filtres et même ordre que la liste, à travers
  les pages), « Retour à la liste », `/modifier` et son retour. Une question
  ouverte par lien direct est « Hors de la liste filtrée ».
- **Contenu du détail** : `QuestionDetailContent`
  (`components/admin/question-detail/`), rendu par la page et, sans actions,
  par un aperçu en Dialog (`examLinks={false}`). Un nouvel usage le réutilise,
  il ne recopie pas la répartition ni les alertes.
- **Constitution d'examen** : le compositeur (voir « Examens blancs »)
  reprend `QuestionDetailContent` en aperçu et le filtre « dernière
  utilisation » de la liste.

## Objectifs du CMC

- **`/admin/questions/objectifs`** (lien « Objectifs du CMC » de la liste) :
  tout le référentiel arrive avec la page (`getObjectiveEntries`), groupé par
  `objectivesBoard` (`features/objectives/groups.ts`). « À traiter » : un
  groupe par clé normalisée (fusionner, ou garder tel quel une valeur seule,
  rattacher / détacher), puis les valeurs invalides, corrigées question par
  question dans un volet (chaque choix s'enregistre aussitôt). « Traités » :
  les objectifs revus, avec renommer, fusionner dans un autre et supprimer ;
  « Nouvel objectif » dans l'en-tête. Onglet et domaine dans l'URL
  (`?onglet=traites&domaine=`), posés par `history.replaceState` ; les
  écritures font `router.refresh()`.

## Examens blancs

- **Liste `/admin/examens` = vue de pilotage**, sans onglets, bande ni
  recherche : « En cours » (une carte par examen, participations et
  fermeture), « À préparer » (à venir et en préparation, vérifications de
  `lib/exam-readiness.ts`, la même règle que le récapitulatif du formulaire),
  « Terminés » (tableau, 5 derniers puis le reste). Lecture unique
  `getExamsOverview`, phase par `adminPhaseOf`. Pas de panneau latéral : la
  fiche `/admin/examens/[id]` est la seule vue détaillée.
- **Chiffres d'un examen** (`ExamFigures`) : sur la population du classement
  d'examen (ni admin ni compte supprimé), même si le classement admin montre
  toutes les lignes avec leur badge. Absence de score = « — ».
- **Formulaire** : « Enregistrer » (`saveExam`, titre et visé suffisent),
  « Finaliser » (`saveExam` puis `finalizePreparedExam`, erreurs par étape),
  « Enregistrer les modifications » pour un examen finalisé ; retour sur la
  fiche. Le jeu de questions ne s'y choisit pas.
- **Compositeur** `/admin/examens/[id]/questions` : plan par domaine, banque
  (`getExamBank`, état dans l'URL), sélection, « Compléter les N restantes »
  (`previewExamCompletion` puis `addExamQuestions`). `?retour=fiche|formulaire`
  fixe où ramène « Terminé ». Modifier le jeu d'un examen finalisé sans
  participation le remet en préparation : l'écran le confirme avant la
  première écriture.
- **Liens** : `constants/exam-routes.ts` (liste, fiche, formulaire,
  compositeur et son retour, copie, création ou réouverture) ; fil d'Ariane
  `ExamBreadcrumb` (`examens/_components/`), commun aux écrans d'examen.

## Tableau de bord

- **Disposition** (`admin-dashboard-client.tsx`) : une grille
  `lg:grid-cols-2 lg:grid-rows-[auto_1fr]` porte Revenus, le fil d'activité
  (`lg:row-span-2`) et Questions par domaine, dans cet ordre de DOM ; une
  seconde porte Actions rapides et Alertes. Sans `items-start` : la rangée
  `1fr` absorbe l'écart de hauteur entre le fil et la colonne de gauche, le
  blanc reste dans une carte. Des rangées indépendantes de deux colonnes
  rouvrent un vide sous la carte la plus courte (#389).
- **Une carte étirée centre son état vide** : `className="flex-1"` sur
  l'`EmptyState` compact, sinon il reste collé en haut.
- **`loading.tsx` reprend la même grille** : une rangée ajoutée à la page
  s'ajoute au squelette.

## Chiffres clés

`StatBand` (catalogue de `design-system.md`), pas de cartes à icône et
tendance. La liste des questions n'a pas de bande : ses compteurs sont ceux des
onglets ; la liste des examens non plus : ses chiffres vivent dans ses cartes.
