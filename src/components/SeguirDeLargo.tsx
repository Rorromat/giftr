'use client'

import { useEffect } from 'react'
import { anotarQueYaNoEsta, seguirDeLargo } from '@/lib/historial'

/**
 * En "Esto no está": si se llegó yendo para atrás (el deseo que se eliminó, una lista que ya no existe), sigue de largo
 * hasta donde la persona estaba, y la anota para que atrás y la flecha no vuelvan a caer acá (ver anotarQueYaNoEsta).
 */
export function SeguirDeLargo() {
  useEffect(() => {
    anotarQueYaNoEsta(location.pathname)
    seguirDeLargo()
  }, [])
  return null
}
