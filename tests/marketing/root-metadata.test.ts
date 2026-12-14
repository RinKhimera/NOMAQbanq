import { describe, expect, it, vi } from "vitest"
import RootLayout, { metadata } from "@/app/layout"

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font" })
  return { IBM_Plex_Mono: font, IBM_Plex_Sans: font, Source_Serif_4: font }
})
vi.mock("@/lib/env/server", () => ({ env: {} }))

describe("métadonnées racine", () => {
  it("désactive les détections d'iOS, qui réécrivent le DOM avant l'hydratation", () => {
    expect(metadata.formatDetection).toEqual({
      telephone: false,
      email: false,
      date: false,
      address: false,
    })
  })
})

describe("traduction automatique du navigateur", () => {
  it("est interdite sur tout le document", () => {
    const html = RootLayout({ children: null })

    expect(html.props.translate).toBe("no")
  })

  it("n'est pas proposée par Chrome", () => {
    expect(metadata.other).toEqual({ google: "notranslate" })
  })
})
