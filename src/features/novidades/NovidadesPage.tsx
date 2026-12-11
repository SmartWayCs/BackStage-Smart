import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Sparkles } from 'lucide-react'
import clsx from 'clsx'
import { supabase } from '@/lib/supabase'
import { formatDateTime } from '@/lib/utils'
import { useAllStages, useProjects } from '@/features/projects/api'
import { Gallery } from '@/features/project-detail/Gallery'

const DIA = 86_400_000
const PERIODOS = [[1, 'Esta semana'], [4, '4 semanas'], [12, '3 meses']] as const

function segunda(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}
const rotuloSemana = (ini: Date) => {
  const fim = new Date(ini.getTime() + 6 * DIA)
  const f = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
  return segunda(new Date()).getTime() === ini.getTime() ? `Esta semana (${f(ini)} a ${f(fim)})` : `Semana de ${f(ini)} a ${f(fim)}`
}

/** Imagens e vídeos das etapas listadas. */
function useStageAttachments(ids: string[]) {
  const key = [...ids].sort().join(',')
  return useQuery({
    queryKey: ['attachments', 'novidades', key],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('attachments').select('*').in('stage_id', ids).order('created_at')
      if (error) throw error
      return data
    },
  })
}

/** O que a TI entregou, semana a semana: montado sozinho com as etapas concluídas e as imagens delas. */
export function NovidadesPage() {
  const stages = useAllStages()
  const projects = useProjects().data ?? []
  const [semanas, setSemanas] = useState<number>(4)
  const [projeto, setProjeto] = useState('')

  const nomes = useMemo(() => new Map(projects.map((p) => [p.id, p.nome])), [projects])
  const feitas = useMemo(() => {
    const desde = segunda(new Date()).getTime() - (semanas - 1) * 7 * DIA
    return (stages.data ?? [])
      .filter((s) => s.status === 'concluido' && s.concluida_em && new Date(s.concluida_em).getTime() >= desde && (!projeto || s.project_id === projeto))
      .sort((a, b) => (b.concluida_em ?? '').localeCompare(a.concluida_em ?? ''))
  }, [stages.data, semanas, projeto])
  const anexos = useStageAttachments(feitas.map((s) => s.id)).data ?? []

  const grupos = useMemo(() => {
    const m = new Map<number, typeof feitas>()
    for (const s of feitas) {
      const k = segunda(new Date(s.concluida_em!)).getTime()
      m.set(k, [...(m.get(k) ?? []), s])
    }
    return [...m].sort((a, b) => b[0] - a[0])
  }, [feitas])
  const projetosComEntrega = new Set(feitas.map((s) => s.project_id)).size

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">O que a TI entregou</p>
          <h1 className="text-3xl font-bold tracking-tight">Novidades</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">Montado sozinho com as etapas concluídas, com as imagens e vídeos de cada uma.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input h-10 w-auto rounded-lg" value={projeto} onChange={(e) => setProjeto(e.target.value)} aria-label="Projeto">
            <option value="">Todos os projetos</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900" role="group" aria-label="Período">
            {PERIODOS.map(([n, l]) => (
              <button key={n} onClick={() => setSemanas(n)} aria-pressed={semanas === n}
                className={clsx('btn rounded-lg px-3 py-1.5', semanas === n ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500')}>{l}</button>
            ))}
          </div>
        </div>
      </header>

      {stages.isLoading && <div className="skeleton h-64" />}
      {stages.data && (
        <p className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <Sparkles size={16} /><strong>{feitas.length}</strong> {feitas.length === 1 ? 'entrega' : 'entregas'} em <strong>{projetosComEntrega}</strong> {projetosComEntrega === 1 ? 'projeto' : 'projetos'}
        </p>
      )}
      {stages.data && !feitas.length && (
        <div className="card grid place-items-center gap-2 p-10 text-center">
          <CheckCircle2 size={28} className="text-slate-400" />
          <p className="font-semibold">Nenhuma etapa concluída nesse período</p>
          <p className="text-sm text-slate-500">Tente um período maior.</p>
        </div>
      )}

      {grupos.map(([ini, lista]) => (
        <section key={ini} className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><span className="h-4 w-1 rounded-full bg-emerald-500" />{rotuloSemana(new Date(ini))}<span className="rounded-full bg-slate-100 px-2 text-xs font-normal text-slate-500 dark:bg-slate-800">{lista.length}</span></h2>
          <ol className="grid gap-4 lg:grid-cols-2">
            {lista.map((s) => {
              const midias = anexos.filter((a) => a.stage_id === s.id)
              return (
                <li key={s.id} className="card animate-fade-up space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to={`/projetos/${s.project_id}`} className="text-xs font-medium text-brand hover:underline">{nomes.get(s.project_id) ?? 'Projeto'}</Link>
                      <h3 className="text-lg font-semibold leading-snug tracking-tight">
                        <Link to={`/projetos/${s.project_id}?etapa=${s.id}`} className="hover:text-brand">{s.nome}</Link>
                      </h3>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"><CheckCircle2 size={12} />Concluída</span>
                  </div>
                  {s.descricao && <p className="line-clamp-4 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{s.descricao}</p>}
                  {midias.length > 0 && <Gallery compact items={midias} canEdit={false} onDelete={() => undefined} empty="" />}
                  <p className="text-xs text-slate-500">Concluída em {formatDateTime(s.concluida_em!)}</p>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </section>
  )
}
