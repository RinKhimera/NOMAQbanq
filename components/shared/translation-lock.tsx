"use client"

import { useEffect } from "react"

// Un traducteur de page (Google Traduction, Chrome) remplace les nœuds de
// texte par ses propres balises : au rendu suivant, React ne retrouve plus ses
// nœuds et lève `insertBefore` / `removeChild` (NOMAQBANQ-3D). L'attribut sur
// <html> couvre aussi les dialogues, rendus en portail hors du conteneur de la
// zone.
export const TranslationLock = () => {
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute("translate", "no")
    return () => root.removeAttribute("translate")
  }, [])

  return null
}
