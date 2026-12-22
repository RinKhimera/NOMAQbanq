import { describe, expect, it } from "vitest"
import {
  type EmphasisKind,
  parseEmphasis,
  stripEmphasis,
} from "@/features/questions/emphasis"
import { toggleEmphasis } from "@/features/questions/emphasis-edit"
import { splitParagraphs } from "@/features/questions/paragraphs"

const apply = (
  text: string,
  start: number,
  end: number,
  kind: EmphasisKind,
) => {
  const edit = toggleEmphasis(text, start, end, kind)
  if (!edit) throw new Error("emphase refusée")
  return {
    text: text.slice(0, edit.from) + edit.insert + text.slice(edit.to),
    start: edit.selectionStart,
    end: edit.selectionEnd,
  }
}

/** `[` et `]` marquent la sélection, à l'entrée comme à la sortie. */
const toggle = (marked: string, kind: EmphasisKind) => {
  const start = marked.indexOf("[")
  const end = marked.indexOf("]") - 1
  const next = apply(marked.replace(/[[\]]/g, ""), start, end, kind)
  return `${next.text.slice(0, next.start)}[${next.text.slice(next.start, next.end)}]${next.text.slice(next.end)}`
}

describe("toggleEmphasis", () => {
  it.each<[string, EmphasisKind, string]>([
    ["La [clé] est B", "bold", "La **[clé]** est B"],
    ["La [clé] est B", "italic", "La *[clé]* est B"],
    ["La [clé] est B", "underline", "La __[clé]__ est B"],
  ])("pose l'emphase sur la sélection : %s, %s", (before, kind, after) => {
    expect(toggle(before, kind)).toBe(after)
    expect(toggle(after, kind)).toBe(before)
  })

  it.each<[string, string, EmphasisKind, string]>([
    ["blancs hors des marqueurs", "La[ clé ]est", "bold", "La **[clé]** est"],
    ["combine", "**[clé]**", "italic", "***[clé]***"],
    ["retire une emphase combinée", "***[clé]***", "bold", "*[clé]*"],
    ["marqueurs sélectionnés avec le mot", "[**clé**]", "bold", "[clé]"],
    ["partie d'un passage marqué", "**la [clé] B**", "bold", "la [clé] B"],
    ["début du mot", "hyper[kaliémie]", "bold", "**[hyperkaliémie]**"],
    ["fin du mot", "[hyper]kaliémie", "bold", "**[hyperkaliémie]**"],
    ["absorbe un passage marqué", "[a **b** c]", "bold", "**[a b c]**"],
    ["prolonge un passage", "**a [b** c]", "bold", "**[a b c]**"],
    ["ne croise pas", "*a [b* c]", "bold", "**[*a b* c]**"],
  ])("%s", (_, before, kind, after) => {
    expect(toggle(before, kind)).toBe(after)
  })

  it("marque chaque paragraphe, puis les libère tous", () => {
    const before = "[Un.\n\nDeux.]"
    const after = "**[Un.**\n\n**Deux.]**"
    expect(toggle(before, "bold")).toBe(after)
    expect(toggle(after, "bold")).toBe(before)
  })

  it("complète une sélection en partie marquée au lieu de la retirer", () => {
    expect(toggle("[**Un.**\n\nDeux.]", "bold")).toBe("**[Un.**\n\n**Deux.]**")
  })

  it("sans sélection : insère les deux marqueurs, puis les retire", () => {
    expect(toggle("La [] est", "bold")).toBe("La **[]** est")
    expect(toggle("La **[]** est", "bold")).toBe("La [] est")
    expect(toggle("La **[]** est", "italic")).toBe("La ***[]*** est")
  })

  it("sans sélection, contre un mot ou une emphase : porte sur ce mot ou ce passage", () => {
    expect(toggle("hyper[]kaliémie", "bold")).toBe("**hyper[]kaliémie**")
    expect(toggle("La clé[] est", "bold")).toBe("La **clé[]** est")
    expect(toggle("La **clé B**[] est", "italic")).toBe("La ***clé B[]*** est")
  })

  it("curseur après une espace de fin : sort en la laissant derrière", () => {
    expect(toggle("La **mot []**", "bold")).toBe("La **mot** []")
    expect(toggle("La ***mot []*** fin", "italic")).toBe("La ***mot*** [] fin")
  })

  it("ne coupe jamais un appel de citation", () => {
    const { text } = apply("Voir clé [1-3].", 5, 11, "bold")
    expect(text).toBe("Voir **clé [1-3]**.")
    expect(apply("Voir [1].", 6, 6, "bold").text).toBe("Voir **[1]**.")
  })

  it.each([
    ["H. pylori* : FAUX", 3, 9, "italic"],
    ["****Haemophilus", 4, 15, "bold"],
  ] as const)(
    "refuse quand un marqueur isolé fausserait « %s »",
    (text, s, e, kind) => {
      expect(toggleEmphasis(text, s, e, kind)).toBeNull()
    },
  )

  it("curseur en fin de passage : en sort ; au milieu : retire l'emphase", () => {
    expect(toggle("La **clé[]** est", "bold")).toBe("La **clé**[] est")
    expect(toggle("La **c[]lé** est", "bold")).toBe("La c[]lé est")
  })

  it("toute suite d'actions garde le texte et couvre la sélection", () => {
    const plain = "Un (deux) l'eau, B.\nQuatre cinq\n\nSix sept [1] huit."
    const kinds: EmphasisKind[] = ["bold", "italic", "underline"]
    let seed = 404
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * n)
    }
    for (let run = 0; run < 400; run++) {
      let text = plain
      const steps: string[] = []
      for (let step = 0; step < 6; step++) {
        const a = random(text.length + 1)
        const b = random(text.length + 1)
        const [start, end] = a < b ? [a, b] : [b, a]
        const kind = kinds[random(3)]
        if (!/[\p{L}\p{N}]/u.test(text.slice(start, end))) continue
        const next = apply(text, start, end, kind)
        steps.push(`${kind} ${start}-${end} : ${next.text}`)
        text = next.text
        expect({ steps, plain: stripEmphasis(text) }).toEqual({ steps, plain })

        const again = apply(text, next.start, next.end, kind)
        expect({ steps, plain: stripEmphasis(again.text) }).toEqual({
          steps,
          plain,
        })
        const carried = (t: string) =>
          splitParagraphs(t)
            .flatMap(parseEmphasis)
            .filter((s) => s[kind])
            .reduce((n, s) => n + s.text.length, 0)
        expect({ steps, n: carried(again.text) }).not.toEqual({
          steps,
          n: carried(text),
        })
      }
    }
  })
})
