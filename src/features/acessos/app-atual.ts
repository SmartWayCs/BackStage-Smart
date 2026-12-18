import { useMemo, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMeusAcessos } from './api'

/**
 * O BackStage tem dois apps, TI e Comercial (as áreas). Cada pessoa entra nos apps liberados
 * para ela, e todas as telas (projetos, quadro, cronograma, dashboard…) mostram só o app atual.
 */
export type App = 'ti' | 'comercial'
export const APP_LABEL: Record<App, string> = { ti: 'TI', comercial: 'Comercial' }

const CHAVE = 'app-atual'
const ouvintes = new Set<() => void>()
const ler = () => { try { return localStorage.getItem(CHAVE) } catch { return null } }
export function escolherApp(app: App) {
  try { localStorage.setItem(CHAVE, app) } catch { /* ignore */ }
  ouvintes.forEach((f) => f())
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }

/** Apps em que a pessoa entra: o do perfil, as áreas liberadas e as áreas dos projetos avulsos. */
export function useMeusApps(): { apps: App[]; carregando: boolean } {
  const { profile } = useAuth()
  const acessos = useMeusAcessos()
  const areasDosProjetos = useQuery({
    queryKey: ['projects', 'areas-visiveis', profile?.id],
    enabled: !!profile,
    queryFn: async () => {
      const { data, error } = await supabase.from('projects').select('area_id')
      if (error) throw error
      return [...new Set(data.map((p) => p.area_id))]
    },
  })
  return useMemo(() => {
    const set = new Set<string>()
    if (profile?.role === 'ti') set.add('ti')
    if (profile?.role === 'comercial') set.add('comercial')
    for (const a of acessos.data ?? []) if (a.area_id) set.add(a.area_id)
    for (const a of areasDosProjetos.data ?? []) set.add(a)
    const apps = (['ti', 'comercial'] as App[]).filter((a) => set.has(a))
    return { apps, carregando: acessos.isLoading || areasDosProjetos.isLoading }
  }, [profile?.role, acessos.data, acessos.isLoading, areasDosProjetos.data, areasDosProjetos.isLoading])
}

/** O app atual: o escolhido, se a pessoa ainda tem acesso a ele; senão o primeiro dela. */
export function useAppAtual(): App {
  const { profile } = useAuth()
  const escolhido = useSyncExternalStore(assinar, ler, () => null)
  const { apps } = useMeusApps()
  if (escolhido && apps.includes(escolhido as App)) return escolhido as App
  return apps[0] ?? (profile?.role === 'comercial' ? 'comercial' : 'ti')
}
