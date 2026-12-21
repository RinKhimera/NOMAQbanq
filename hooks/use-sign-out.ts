"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { authClient } from "@/lib/auth-client"
import { callAuth, isAuthNetworkError } from "@/lib/auth-errors"

/**
 * Déconnexion puis retour à la connexion. Si la requête n'atteint pas le
 * serveur, la session vit encore : on reste sur la page et on le dit. Une
 * réponse en erreur redirige quand même, la page de connexion tranchera.
 */
export function useSignOut() {
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)

  const signOut = async () => {
    setSigningOut(true)
    const { error } = await callAuth(() => authClient.signOut())
    if (isAuthNetworkError(error)) {
      toast.error(error.message)
      setSigningOut(false)
      return
    }
    router.push("/connexion")
  }

  return { signOut, signingOut }
}
