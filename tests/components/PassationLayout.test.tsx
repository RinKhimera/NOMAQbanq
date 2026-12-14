import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import PassationLayout from "@/app/(passation)/layout"

vi.mock("@/lib/auth-guards", () => ({
  requireSession: vi.fn(async () => ({ user: { username: "ada" } })),
}))
vi.mock("@/components/shared/onboarding-guard", () => ({
  OnboardingGuard: () => null,
}))

const renderLayout = async () =>
  render(await PassationLayout({ children: <p>Question 1</p> }))

describe("PassationLayout", () => {
  it("soustrait le contenu de la passation à la traduction automatique", async () => {
    await renderLayout()

    expect(
      screen.getByText("Question 1").parentElement?.getAttribute("translate"),
    ).toBe("no")
  })

  it("verrouille la traduction sur le document, pour les dialogues rendus hors du conteneur", async () => {
    await renderLayout()

    expect(document.documentElement.getAttribute("translate")).toBe("no")
  })

  it("rend la traduction au reste du site en quittant la passation", async () => {
    const { unmount } = await renderLayout()

    unmount()

    expect(document.documentElement.hasAttribute("translate")).toBe(false)
  })
})
