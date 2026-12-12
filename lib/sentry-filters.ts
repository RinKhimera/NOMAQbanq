import type { ErrorEvent, EventHint } from "@sentry/nextjs"

// Un tiers (traduction/extension) qui mute le DOM pendant le streaming fait
// crasher le script inline $RS de React avec ce message précis — pas un bug
// applicatif. Double condition volontairement étroite : ne jamais l'élargir
// sans audit d'hydratation préalable (voir .claude/rules/data-layer.md).
export function isThirdPartyRsCrash(
  event: ErrorEvent,
  hint: EventHint,
): boolean {
  const error = hint.originalException
  const frames = event.exception?.values?.[0]?.stacktrace?.frames ?? []
  return (
    error instanceof TypeError &&
    error.message.includes("reading 'parentNode'") &&
    frames.some((f) => f.function === "$RS")
  )
}

const UNHANDLED_REJECTION = "auto.browser.global_handlers.onunhandledrejection"

// Message d'un fetch rejeté selon le navigateur (Chrome, Safari, Firefox). Le
// SDK y suffixe « (hôte) » quand l'URL demandée est absolue
// (`enhanceFetchErrorMessages`, actif par défaut). Une annulation (AbortError)
// n'en fait pas partie.
const NETWORK_FAILURE_MESSAGE =
  /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)( \([^)]+\))?$/

// Le parseur de pile du SDK rend une frame d'extension Safari en
// `safari-extension:(//…/x.js)` ou `safari-web-extension://…/x.js`.
const EXTENSION_SCHEME = /^(chrome|moz|safari|safari-web)-extension:/

// La normalisation des frames du SDK Next réécrit l'origine d'une frame en
// `app://` (`chrome-extension://…/x.js` devient `app:///x.js`) : un fichier
// .js hors de `app:///_next/` n'est donc pas notre bundle. Selon le moteur, une
// origine non spéciale peut valoir « null » et échapper à cette réécriture,
// d'où le test du schéma brut. Les scripts inline (URL de page, sans .js) ne
// comptent pas.
const isForeignScript = (filename: string | undefined) =>
  !!filename &&
  (EXTENSION_SCHEME.test(filename) ||
    (filename.startsWith("app:///") &&
      !filename.startsWith("app:///_next/") &&
      /\.js(?:[?#]|$)/.test(filename)))

// Un script tiers qui enveloppe `window.fetch` laisse sa propre promesse sans
// `catch` : l'échec réseau d'une Server Action, déjà converti en échec
// structuré par `callAction`, ressort en « unhandled rejection » (NOMAQBANQ-1Q).
// Condition volontairement étroite : TypeError en rejet non géré, message
// d'échec réseau, et frame d'un script étranger dans la pile.
export function isThirdPartyFetchRejection(event: ErrorEvent): boolean {
  const values = event.exception?.values ?? []
  return values.some(
    (v) =>
      v.type === "TypeError" &&
      v.mechanism?.type === UNHANDLED_REJECTION &&
      NETWORK_FAILURE_MESSAGE.test(v.value ?? "") &&
      (v.stacktrace?.frames ?? []).some((f) => isForeignScript(f.filename)),
  )
}

// Rejet émis par le pont JavaScript↔.NET de CefSharp, le Chromium embarqué des
// analyseurs de liens (Outlook SafeLinks) : l'automate visite la page et
// rejette une promesse avec une chaîne, sans pile, hors de notre code
// (getsentry/sentry-javascript#3440). Le SDK préfixe la valeur d'un rejet qui
// n'est pas une Error.
const HOST_BRIDGE_REJECTION =
  /^Non-Error promise rejection captured with value: Object Not Found Matching Id:\d+, MethodName:\w+, ParamCount:\d+$/

export function isHostBridgeRejection(event: ErrorEvent): boolean {
  const values = event.exception?.values ?? []
  return values.some(
    (v) =>
      v.mechanism?.type === UNHANDLED_REJECTION &&
      HOST_BRIDGE_REJECTION.test(v.value ?? ""),
  )
}

// Le parseur de pile du SDK rend le code sans fichier (console, script injecté
// par un outil d'automatisation) en `<anonymous>`, et l'origine d'un `eval` en
// chaîne vide. Une frame de notre bundle porte toujours son URL. Les fonctions
// natives (`JSON.parse (<anonymous>)`) sont aussi `<anonymous>`, mais sans
// numéro de ligne : une pile faite uniquement de natives ne prouve rien et
// reste visible (NOMAQBANQ-39, NOMAQBANQ-3B).
const hasNoFile = (filename: string | undefined) =>
  !filename || filename === "<anonymous>"

export function isInjectedScriptRejection(event: ErrorEvent): boolean {
  const values = event.exception?.values ?? []
  return values.some((v) => {
    const frames = v.stacktrace?.frames ?? []
    return (
      v.mechanism?.type === UNHANDLED_REJECTION &&
      frames.every((f) => hasNoFile(f.filename)) &&
      frames.some((f) => f.lineno !== undefined)
    )
  })
}

// Un navigateur sans interface bâti sur Deno (Obscura) exécute notre bundle
// dans un DOM incomplet : ses frames internes (`<obscura:bootstrap>`,
// `ext:core/…`) n'existent dans aucun navigateur d'utilisateur (NOMAQBANQ-3C).
const HEADLESS_RUNTIME_FRAME = /^(<obscura:|ext:)/

export function isHeadlessRuntimeError(event: ErrorEvent): boolean {
  const values = event.exception?.values ?? []
  return values.some((v) =>
    (v.stacktrace?.frames ?? []).some((f) =>
      HEADLESS_RUNTIME_FRAME.test(f.filename ?? ""),
    ),
  )
}
