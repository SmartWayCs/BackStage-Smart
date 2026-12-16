import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import clsx from 'clsx'
import { formatHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useProfiles, useProjects } from '@/features/projects/api'
import { useCronograma } from './api'
import { ItemDialog } from './ItemDialog'
import {
  SITUACAO_CLASS, SITUACAO_LABEL, SITUACAO_ORDER, SEM_PROJETO, corDoProjeto, diaMes, difSemanas,
  segundaDe, somaDias, somaSemanas, textoPeriodo, textoSemana,
} from './semanas'
import type { CronogramaItem } from '@/types/database.types'

const COL_NOME = 176
const COL_SEMANA = 58
const LINHA = 30

type Aberto = { item: CronogramaItem } | { novo: { user_id: string; semana: string } } | null

/** Cronograma da TI: cada desenvolvedor coloca à mão o que vai fazer em cada semana, meses à frente. */
export function CronogramaPage() {
  const { profile } = useAuth()
  const { isAdmin, role, canEdit } = usePermissions()
  const profiles = useProfiles()
  const projects = useProjects()
  const [params, setParams] = useSearchParams()
  const [aberto, setAberto] = useState<Aberto>(null)

  const hoje = segundaDe(todayISO())
  const inicio = params.get('de') ? segundaDe(params.get('de')!) : somaSemanas(hoje, -1)
  const meses = params.get('meses') === '6' ? 6 : 3
  const total = meses === 6 ? 26 : 13
  const fim = somaSemanas(inicio, total - 1)
  const pessoa = params.get('pessoa') ?? ''
  const projeto = params.get('projeto') ?? ''

  function setParam(pairs: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(pairs)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const dados = useCronograma(inicio, fim)
  const daSemana = useCronograma(hoje, hoje)

  const semanas = useMemo(() => Array.from({ length: total }, (_, i) => somaSemanas(inicio, i)), [inicio, total])
  // O mês da semana é o da quinta-feira (onde cai a maior parte dos dias úteis).
  const grupos = useMemo(() => {
    const out: { mes: string; n: number }[] = []
    for (const s of semanas) {
      const mes = new Date(`${somaDias(s, 3)}T00:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '')
      const last = out[out.length - 1]
      if (last && last.mes === mes) last.n++
      else out.push({ mes, n: 1 })
    }
    return out
  }, [semanas])

  const devs = useMemo(() => (profiles.data ?? []).filter((p) => p.role === 'ti' || p.role === 'admin'), [profiles.data])
  const linhas = devs.filter((d) => !pessoa || d.id === pessoa)
  const nomeProjeto = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.nome])), [projects.data])
  const filtra = (it: CronogramaItem) => (!projeto || (projeto === 'sem' ? !it.project_id : it.project_id === projeto))
  const itens = (dados.data ?? []).filter(filtra)

  const podeEditarLinha = (userId: string) => isAdmin || (role === 'ti' && userId === profile?.id)
  const cols = `${COL_NOME}px repeat(${total}, minmax(${COL_SEMANA}px, 1fr))`
  const usados = [...new Set(itens.map((i) => i.project_id))]

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Equipe de TI · semana a semana</p>
          <h1 className="text-3xl font-bold tracking-tight">Cronograma</h1>
          <p className="mt-1 text-sm text-slate-500">{textoPeriodo(inicio, fim)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select className="input w-auto py-1.5" value={pessoa} onChange={(e) => setParam({ pessoa: e.target.value || null })} aria-label="Filtrar por pessoa">
            <option value="">Todas as pessoas</option>
            {devs.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
          </select>
          <select className="input w-auto py-1.5" value={projeto} onChange={(e) => setParam({ projeto: e.target.value || null })} aria-label="Filtrar por projeto">
            <option value="">Todos os projetos</option>
            <option value="sem">Sem projeto</option>
            {[...(projects.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="Quantos meses mostrar">
            {[3, 6].map((m) => (
              <button key={m} className={clsx('btn rounded-lg px-3 py-1.5 text-xs', meses === m && 'bg-brand text-white')} onClick={() => setParam({ meses: m === 3 ? null : '6' })}>{m} meses</button>
            ))}
          </div>
          <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
            <button className="btn rounded-lg px-2 py-1.5" aria-label="Voltar 4 semanas" onClick={() => setParam({ de: somaSemanas(inicio, -4) })}><ChevronLeft size={16} /></button>
            <button className="btn rounded-lg px-3 py-1.5 text-xs" onClick={() => setParam({ de: null })}>Hoje</button>
            <button className="btn rounded-lg px-2 py-1.5" aria-label="Avançar 4 semanas" onClick={() => setParam({ de: somaSemanas(inicio, 4) })}><ChevronRight size={16} /></button>
          </div>
          {canEdit && <button className="btn-primary" onClick={() => setAberto({ novo: { user_id: profile!.id, semana: hoje } })}><Plus size={15} />Novo item</button>}
        </div>
      </header>

      {(profiles.isLoading || dados.isLoading) && <div className="skeleton h-64" />}

      {profiles.data && (
        <div className="card overflow-x-auto">
          <div style={{ minWidth: COL_NOME + total * COL_SEMANA }}>
            <div className="grid border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60" style={{ gridTemplateColumns: cols }}>
              <div className="sticky left-0 z-20 row-span-2 border-r border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900" />
              {grupos.map((g, i) => (
                <div key={i} className="border-r border-slate-200 px-2 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-slate-700 dark:text-slate-300" style={{ gridColumn: `span ${g.n}` }}>{g.mes}</div>
              ))}
              {semanas.map((s) => (
                <div key={s} title={`Semana de ${textoSemana(s)}`}
                  className={clsx('border-r border-t border-slate-200 py-1 text-center text-[11px] tabular-nums dark:border-slate-700', s === hoje ? 'bg-brand font-bold text-white' : 'text-slate-500')}>{diaMes(s)}</div>
              ))}
            </div>

            {linhas.map((d) => {
              const meus = itens.filter((i) => i.user_id === d.id)
                .map((it) => ({ it, a: Math.max(0, difSemanas(inicio, it.semana_inicio)), b: Math.min(total - 1, difSemanas(inicio, it.semana_fim)) }))
                .sort((x, y) => x.a - y.a || y.b - x.b)
              // Itens que se cruzam vão para faixas diferentes.
              const fimFaixa: number[] = []
              const postos = meus.map((m) => {
                let f = fimFaixa.findIndex((e) => e < m.a)
                if (f < 0) { f = fimFaixa.length; fimFaixa.push(m.b) } else fimFaixa[f] = m.b
                return { ...m, faixa: f }
              })
              const nFaixas = Math.max(1, fimFaixa.length + (podeEditarLinha(d.id) ? 1 : 0))
              const editavel = podeEditarLinha(d.id)
              return (
                <div key={d.id} className="grid border-b border-slate-100 dark:border-slate-800" style={{ gridTemplateColumns: cols, gridTemplateRows: `repeat(${nFaixas}, ${LINHA}px)`, rowGap: 4, paddingBlock: 4 }}>
                  <div className="sticky left-0 z-20 flex flex-col justify-center border-r border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-900" style={{ gridColumn: 1, gridRow: `1 / span ${nFaixas}`, marginBlock: -4 }}>
                    <span className="truncate text-sm font-medium">{d.nome}</span>
                    <span className="text-[11px] text-slate-500">{meus.length} {meus.length === 1 ? 'item' : 'itens'}</span>
                  </div>
                  {semanas.map((s, i) => (
                    <button key={s} type="button" disabled={!editavel} tabIndex={-1}
                      aria-label={editavel ? `Novo item para ${d.nome} na semana de ${textoSemana(s)}` : undefined}
                      onClick={() => setAberto({ novo: { user_id: d.id, semana: s } })}
                      className={clsx('border-r border-slate-100 dark:border-slate-800', s === hoje && 'bg-brand/5 dark:bg-brand/10', editavel && 'cursor-cell hover:bg-brand/10')}
                      style={{ gridColumn: i + 2, gridRow: `1 / span ${nFaixas}`, marginBlock: -4 }} />
                  ))}
                  {postos.map(({ it, a, b, faixa }) => {
                    const cor = corDoProjeto(it.project_id)
                    const proj = it.project_id ? nomeProjeto.get(it.project_id) : null
                    return (
                      <button key={it.id} type="button" onClick={() => setAberto({ item: it })}
                        title={`${it.titulo}${proj ? ` · ${proj}` : ''} · ${SITUACAO_LABEL[it.situacao]} · ${textoPeriodo(it.semana_inicio, it.semana_fim)}${it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}`}
                        className={clsx('z-10 mx-0.5 flex min-w-0 items-center gap-1 rounded-md px-2 text-left text-[11px] font-medium text-white shadow-sm transition hover:brightness-110',
                          it.situacao === 'feito' && 'opacity-60', it.situacao === 'adiado' && 'opacity-50 line-through',
                          it.situacao === 'em_andamento' && 'ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900',
                          it.semana_inicio < inicio && 'rounded-l-none', it.semana_fim > fim && 'rounded-r-none')}
                        style={{ gridColumn: `${a + 2} / ${b + 3}`, gridRow: faixa + 1, background: cor, ['--tw-ring-color' as string]: cor }}>
                        {it.situacao === 'feito' && <Check size={12} className="shrink-0" />}
                        <span className="truncate">{it.titulo}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
            {linhas.length === 0 && <p className="p-6 text-sm text-slate-500">Nenhum usuário com perfil TI ou Admin.</p>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        {usados.map((id) => (
          <span key={id ?? 'sem'} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: id ? corDoProjeto(id) : SEM_PROJETO }} />{id ? nomeProjeto.get(id) ?? 'Projeto' : 'Sem projeto'}</span>
        ))}
        <span>· Contorno = em andamento · Apagado com ✓ = feito · Riscado = adiado</span>
        {canEdit && <span>· Clique numa semana vazia da sua linha para incluir</span>}
      </div>

      <EstaSemana itens={(daSemana.data ?? []).filter(filtra).filter((i) => !pessoa || i.user_id === pessoa)} devs={linhas} nomeProjeto={nomeProjeto} hoje={hoje} onOpen={(it) => setAberto({ item: it })} />

      {aberto && (
        <ItemDialog key={'item' in aberto ? aberto.item.id : 'novo'} devs={devs} onClose={() => setAberto(null)}
          {...('item' in aberto ? { item: aberto.item } : { novo: aberto.novo })} />
      )}
    </section>
  )
}

/** Resumo do que cada pessoa tem na semana atual: a pergunta mais comum da supervisão. */
function EstaSemana({ itens, devs, nomeProjeto, hoje, onOpen }: {
  itens: CronogramaItem[]; devs: { id: string; nome: string }[]; nomeProjeto: Map<string, string>; hoje: string; onOpen: (it: CronogramaItem) => void
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Esta semana <span className="text-sm font-normal text-slate-500">({textoSemana(hoje)})</span></h2>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {devs.map((d) => {
          const meus = itens.filter((i) => i.user_id === d.id).sort((a, b) => SITUACAO_ORDER.indexOf(a.situacao) - SITUACAO_ORDER.indexOf(b.situacao))
          return (
            <div key={d.id} className="card p-4">
              <p className="mb-2 font-medium">{d.nome}</p>
              {meus.length === 0 && <p className="text-sm text-slate-500">Nada planejado para esta semana.</p>}
              <ul className="space-y-1.5">
                {meus.map((it) => (
                  <li key={it.id}>
                    <button type="button" onClick={() => onOpen(it)} className="flex w-full items-start gap-2 rounded-md p-1 text-left text-sm row-hover">
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-sm" style={{ background: corDoProjeto(it.project_id) }} />
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block', it.situacao === 'adiado' && 'line-through')}>{it.titulo}</span>
                        <span className="block text-xs text-slate-500">
                          {it.project_id ? nomeProjeto.get(it.project_id) ?? 'Projeto' : 'Sem projeto'} · {textoPeriodo(it.semana_inicio, it.semana_fim)}{it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}
                        </span>
                      </span>
                      <span className={clsx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', SITUACAO_CLASS[it.situacao])}>{SITUACAO_LABEL[it.situacao]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}
