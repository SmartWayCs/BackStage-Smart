import { Briefcase, Wrench, type LucideIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import { APP_LABEL, escolherApp, useMeusApps, type App } from './app-atual'

const INFO: Record<App, { icon: LucideIcon; texto: string; cor: string }> = {
  ti: { icon: Wrench, texto: 'Projetos, cronograma e pedidos da TI', cor: 'from-blue-500 to-indigo-600' },
  comercial: { icon: Briefcase, texto: 'Clientes, orçamentos e próximos passos', cor: 'from-amber-500 to-orange-600' },
}

/** Resumo rápido de cada app: projetos ativos e etapas atrasadas. */
function useResumo() {
  return useQuery({
    queryKey: ['resumo-apps'],
    queryFn: async () => {
      const hoje = new Date().toISOString().slice(0, 10)
      const [proj, atras] = await Promise.all([
        supabase.from('projects').select('id, area_id'),
        supabase.from('project_stages').select('project_id').lt('prazo', hoje).neq('status', 'concluido'),
      ])
      if (proj.error) throw proj.error
      if (atras.error) throw atras.error
      const area = new Map(proj.data.map((p) => [p.id, p.area_id]))
      const r: Record<string, { projetos: number; atrasadas: number }> = {}
      for (const p of proj.data) (r[p.area_id] ??= { projetos: 0, atrasadas: 0 }).projetos++
      for (const s of atras.data) { const a = area.get(s.project_id); if (a) (r[a] ??= { projetos: 0, atrasadas: 0 }).atrasadas++ }
      return r
    },
  })
}

/** Tela logo depois do login, para quem tem cargos em mais de uma área. */
export function EscolherApp({ login }: { login: string }) {
  const { profile } = useAuth()
  const { apps } = useMeusApps()
  const resumo = useResumo()
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="w-full max-w-3xl space-y-6 text-center">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Olá, {profile?.nome?.split(' ')[0]}</p>
          <h1 className="text-3xl font-bold tracking-tight">Em qual app você quer entrar?</h1>
          <p className="mt-1 text-sm text-slate-500">Depois dá para trocar pelo seletor no topo.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {apps.map((a) => {
            const { icon: Icon, texto, cor } = INFO[a]
            const r = resumo.data?.[a]
            return (
              <button key={a} onClick={() => escolherApp(a, login)}
                className="card card-hover group flex flex-col items-center gap-3 p-8 text-center transition hover:-translate-y-1">
                <span className={`grid size-16 place-items-center rounded-2xl bg-gradient-to-br ${cor} text-white shadow-lg transition group-hover:scale-110`}><Icon size={30} /></span>
                <span className="text-xl font-bold">{APP_LABEL[a]}</span>
                <span className="text-sm text-slate-500">{texto}</span>
                {r && (
                  <span className="text-xs text-slate-500">
                    {r.projetos} projeto{r.projetos === 1 ? '' : 's'}
                    {r.atrasadas > 0 && <span className="ml-1 font-medium text-red-600">· {r.atrasadas} etapa{r.atrasadas === 1 ? '' : 's'} atrasada{r.atrasadas === 1 ? '' : 's'}</span>}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
