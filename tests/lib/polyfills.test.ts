import { afterEach, describe, expect, it } from "vitest"
import { installToSorted } from "@/lib/polyfills"

const native = Object.getOwnPropertyDescriptor(Array.prototype, "toSorted")!

const removeNative = () => {
  delete (Array.prototype as { toSorted?: unknown }).toSorted
}

describe("installToSorted", () => {
  afterEach(() => {
    Object.defineProperty(Array.prototype, "toSorted", native)
  })

  it("rend toSorted à un navigateur qui ne l'a pas, sans muter le tableau d'origine", () => {
    removeNative()
    const source = [3, 1, 2]

    installToSorted()

    expect(source.toSorted((a, b) => a - b)).toEqual([1, 2, 3])
    expect(source).toEqual([3, 1, 2])
  })

  it("trie comme la méthode native quand aucun comparateur n'est fourni", () => {
    removeNative()

    installToSorted()

    expect(["b", "c", "a"].toSorted()).toEqual(["a", "b", "c"])
  })

  it("reste invisible à un for…in sur un tableau", () => {
    removeNative()

    installToSorted()

    const keys: string[] = []
    for (const key in ["x"]) keys.push(key)
    expect(keys).toEqual(["0"])
  })

  it("ne remplace pas la méthode native quand elle existe", () => {
    installToSorted()

    expect(Array.prototype.toSorted).toBe(native.value)
  })
})
