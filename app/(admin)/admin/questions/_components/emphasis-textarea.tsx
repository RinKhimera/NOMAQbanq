"use client"

import { Bold, Italic, Underline } from "lucide-react"
import { type ComponentProps, type KeyboardEvent, useRef } from "react"
import { flushSync } from "react-dom"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { EmphasisKind } from "@/features/questions/emphasis"
import { toggleEmphasis } from "@/features/questions/emphasis-edit"
import { TOUCH_SIZE } from "@/lib/touch-target"

const ACTIONS = [
  { kind: "bold", label: "Gras", key: "b", Icon: Bold },
  { kind: "italic", label: "Italique", key: "i", Icon: Italic },
  { kind: "underline", label: "Souligné", key: "u", Icon: Underline },
] as const satisfies readonly {
  kind: EmphasisKind
  label: string
  key: string
  Icon: typeof Bold
}[]

type EmphasisTextareaProps = Omit<
  ComponentProps<typeof Textarea>,
  "value" | "onChange" | "onKeyDown" | "ref"
> & {
  value: string
  onValueChange: (value: string) => void
}

/** Zone de texte dont les boutons posent et retirent l'emphase. */
export const EmphasisTextarea = ({
  value,
  onValueChange,
  ...props
}: EmphasisTextareaProps) => {
  const ref = useRef<HTMLTextAreaElement>(null)

  const toggle = (kind: EmphasisKind) => {
    const el = ref.current
    if (!el) return
    const edit = toggleEmphasis(
      el.value,
      el.selectionStart,
      el.selectionEnd,
      kind,
    )
    el.focus()
    if (!edit) {
      toast.error(
        "Un * ou __ isolé, juste à côté, fausserait l'emphase. Retirez-le d'abord.",
      )
      return
    }
    if (edit.from !== edit.to || edit.insert !== "") {
      el.setSelectionRange(edit.from, edit.to)
      // Seule `execCommand` inscrit la modification dans l'historique du
      // navigateur : écrire la valeur par l'état React priverait de Ctrl+Z.
      const written =
        edit.insert === ""
          ? document.execCommand?.("delete")
          : document.execCommand?.("insertText", false, edit.insert)
      if (!written) {
        const next =
          el.value.slice(0, edit.from) + edit.insert + el.value.slice(edit.to)
        flushSync(() => onValueChange(next))
      }
    }
    el.setSelectionRange(edit.selectionStart, edit.selectionEnd)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
    const action = ACTIONS.find((a) => a.key === e.key.toLowerCase())
    if (!action) return
    e.preventDefault()
    toggle(action.kind)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label="Emphase" className="flex gap-1">
        {ACTIONS.map(({ kind, label, key, Icon }) => (
          <Button
            key={kind}
            type="button"
            size="icon-sm"
            variant="ghost"
            className={TOUCH_SIZE}
            aria-label={label}
            aria-keyshortcuts={`Control+${key.toUpperCase()} Meta+${key.toUpperCase()}`}
            title={`${label} (Ctrl+${key.toUpperCase()})`}
            data-testid={`btn-emphasis-${kind}`}
            onClick={() => toggle(kind)}
          >
            <Icon aria-hidden />
          </Button>
        ))}
      </div>
      <Textarea
        {...props}
        ref={ref}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
    </div>
  )
}
