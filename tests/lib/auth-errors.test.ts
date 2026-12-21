import { describe, expect, it } from "vitest"
import { callAuth, isAuthNetworkError, mapAuthError } from "@/lib/auth-errors"
import { NETWORK_ERROR_MESSAGE } from "@/lib/safe-action"

describe("mapAuthError", () => {
  it("classe EMAIL_NOT_VERIFIED", () => {
    expect(mapAuthError({ code: "EMAIL_NOT_VERIFIED" }).kind).toBe(
      "email_not_verified",
    )
  })

  it("classe INVALID_EMAIL_OR_PASSWORD", () => {
    expect(mapAuthError({ code: "INVALID_EMAIL_OR_PASSWORD" }).kind).toBe(
      "invalid_credentials",
    )
  })

  it("classe PASSWORD_TOO_LONG comme des identifiants invalides", () => {
    const r = mapAuthError({ code: "PASSWORD_TOO_LONG", status: 400 })
    expect(r.kind).toBe("invalid_credentials")
    expect(r.message).toBe("Courriel ou mot de passe incorrect.")
  })

  it("classe BANNED_USER en suspension", () => {
    const r = mapAuthError({ code: "BANNED_USER", status: 403 })
    expect(r.kind).toBe("banned")
    expect(r.message).toBe("Ce compte est suspendu.")
  })

  it("classe le 429 en message de rate-limit", () => {
    const r = mapAuthError({ status: 429 })
    expect(r.kind).toBe("generic")
    expect(r.message).toContain("Trop de tentatives")
  })

  it("classe USER_ALREADY_EXISTS en générique", () => {
    expect(
      mapAuthError({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }).kind,
    ).toBe("generic")
  })

  it("retombe sur générique pour inconnu / null", () => {
    expect(mapAuthError({ code: "WHATEVER" }).kind).toBe("generic")
    expect(mapAuthError(null).kind).toBe("generic")
    expect(mapAuthError(undefined).message).toBeTruthy()
  })
})

describe("callAuth", () => {
  it("rend tel quel le résultat d'un appel qui aboutit", async () => {
    const result = { data: { ok: true }, error: null }

    await expect(callAuth(async () => result)).resolves.toBe(result)
  })

  it("convertit un rejet réseau en erreur lisible par mapAuthError", async () => {
    const { data, error } = await callAuth(async () => {
      throw new TypeError("Failed to fetch")
    })

    expect(data).toBeNull()
    expect(isAuthNetworkError(error)).toBe(true)
    expect(error.message).toBe(NETWORK_ERROR_MESSAGE)
    expect(mapAuthError(error)).toEqual({
      kind: "generic",
      message: NETWORK_ERROR_MESSAGE,
    })
  })

  it("ne prend pas une erreur HTTP pour un rejet réseau", () => {
    expect(isAuthNetworkError({ code: "TOO_MANY_REQUESTS", status: 429 })).toBe(
      false,
    )
    expect(isAuthNetworkError(null)).toBe(false)
  })
})
