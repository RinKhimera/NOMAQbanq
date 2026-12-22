import { render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { SignInForm } from "@/app/(auth)/connexion/_components/sign-in-form"
import { SignUpForm } from "@/app/(auth)/inscription/_components/sign-up-form"
import ForgotPasswordPage from "@/app/(auth)/mot-de-passe-oublie/page"
import ResetPasswordPage from "@/app/(auth)/reinitialiser-mot-de-passe/page"

vi.mock("@/lib/auth-client", () => ({ authClient: {} }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("token=jeton"),
}))

const FORMS: [string, ReactElement][] = [
  ["connexion", <SignInForm key="in" />],
  ["inscription", <SignUpForm key="up" />],
  ["mot de passe oublié", <ForgotPasswordPage key="forgot" />],
  ["réinitialisation", <ResetPasswordPage key="reset" />],
]

describe("formulaires d'authentification avant l'hydratation", () => {
  it.each(FORMS)(
    "%s : le HTML du serveur ne peut pas être soumis, le formulaire monté si",
    (_, form) => {
      const html = document.createElement("div")
      html.innerHTML = renderToString(form)
      const submit = html.querySelector('[data-testid="auth-submit"]')
      expect(submit).not.toBeNull()
      expect(submit).toBeDisabled()

      render(form)
      expect(screen.getByTestId("auth-submit")).toBeEnabled()
    },
  )
})
