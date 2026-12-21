import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "sonner"
import { describe, expect, it, vi } from "vitest"
import { CopyId } from "@/components/shared/copy-id"

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

const stubClipboard = (writeText: (text: string) => Promise<void>) =>
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })

describe("CopyId", () => {
  it("copie l'identifiant", async () => {
    const writeText = vi.fn(async () => {})
    stubClipboard(writeText)
    render(<CopyId id="q_123" />)

    await userEvent.click(
      screen.getByRole("button", { name: "Copier l'identifiant" }),
    )

    expect(writeText).toHaveBeenCalledWith("q_123")
    expect(document.querySelector(".lucide-check")).toBeInTheDocument()
  })

  it("prévient quand le navigateur refuse la copie", async () => {
    stubClipboard(async () => {
      throw new DOMException("Document is not focused", "NotAllowedError")
    })
    render(<CopyId id="q_123" />)

    await userEvent.click(
      screen.getByRole("button", { name: "Copier l'identifiant" }),
    )

    expect(toast.error).toHaveBeenCalledOnce()
    expect(document.querySelector(".lucide-check")).not.toBeInTheDocument()
  })
})
