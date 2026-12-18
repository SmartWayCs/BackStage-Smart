import { useMemo, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMeusCargos } from './api'

/**
 * O BackStage tem dois apps, TI e Comercial (as áreas). Cada pessoa entra nos apps liberados
 * para ela, e todas as telas (projetos, quadro, cronograma, dashboard…) mostram só o app atual.
 */
export type App = 'ti' | 'comercial'
export const APP_LABEL: Record<App, string> = { ti: 'TI', comercial: 'Comercial' }

const CHAVE = 'app-atual'
const ouvintes = new Set<() => void>()
const ler = () => { try { return localStorage.getItem(CHAVE) } catch { return null } }
const CHAVE_LOGIN = 'app-escolhido-no-login'
/** Guarda o app e marca que, neste login, a pessoa já escolheu (a tela de escolha não volta). */
export function escolherApp(app: App, login?: string) {
  try {
    localStorage.setItem(CHAVE, app)
    if (login) localStorage.setItem(CHAVE_LOGIN, login)
  } catch { /* ignore */ }
  ouvintes.forEach((f) => f())
}
const lerLogin = () => { try { return localStorage.getItem(CHAVE_LOGIN) } catch { return null } }

/**
 * Quem tem mais de um app escolhe em qual entrar a cada login. O login é identificado pela hora
 * em que a pessoa entrou (muda a cada login; renovar a sessão não muda).
 */
export function usePrecisaEscolherApp(): { precisa: boolean; login: string } {
  const { session } = useAuth()
  const { apps, carregando } = useMeusApps()
  const escolhidoNoLogin = useSyncExternalStore(assinar, lerLogin, () => null)
  const login = session?.user.last_sign_in_at ?? ''
  return { precisa: !carregando && apps.length > 1 && !!login && escolhidoNoLogin !== login, login }
}
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }

/** Apps em que a pessoa entra: as áreas dos cargos dela e as áreas dos projetos avulsos. */
export function useMeusApps(): { apps: App[]; carregando: boolean } {
  const { profile } = useAuth()
  const cargos = useMeusCargos()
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
    for (const c of cargos) set.add(c.area_id)
    for (const a of areasDosProjetos.data ?? []) set.add(a)
    const apps = (['ti', 'comercial'] as App[]).filter((a) => set.has(a))
    return { apps, carregando: areasDosProjetos.isLoading }
  }, [cargos, areasDosProjetos.data, areasDosProjetos.isLoading])
}

/** O app atual: o escolhido, se a pessoa ainda tem acesso a ele; senão o primeiro dela. */
export function useAppAtual(): App {
  const { profile } = useAuth()
  const escolhido = useSyncExternalStore(assinar, ler, () => null)
  const { apps } = useMeusApps()
  if (escolhido && apps.includes(escolhido as App)) return escolhido as App
  return apps[0] ?? (profile?.role === 'comercial' ? 'comercial' : 'ti')
}
