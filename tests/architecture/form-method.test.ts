import { describe, expect, it } from "vitest"
import { readSource, walk } from "./source-files"

// Un formulaire soumis avant l'hydratation part nativement, en GET par défaut :
// ses champs (mot de passe compris) se retrouvent dans l'URL, donc dans
// l'historique et les journaux du serveur.
const FORM_TAG = /<form\b(?:=>|[^>])*>/g

const forms = ["app", "components"]
  .flatMap((dir) => walk(dir))
  .flatMap((file) =>
    [...readSource(file).matchAll(FORM_TAG)].map(([tag]) => ({ file, tag })),
  )

describe("formulaires", () => {
  it("le balayage trouve les formulaires du site", () => {
    expect(forms.map((f) => f.file)).toContain(
      "app/(auth)/connexion/_components/sign-in-form.tsx",
    )
  })

  it('chacun déclare method="post"', () => {
    const offenders = forms
      .filter(({ tag }) => !/\bmethod="post"/.test(tag))
      .map((f) => f.file)
    expect(offenders).toEqual([])
  })
})
