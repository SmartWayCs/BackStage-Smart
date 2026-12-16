import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Plus } from 'lucide-react'
import clsx from 'clsx'
import { formatHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useProfiles, useProjects } from '@/features/projects/api'
import { useCronograma } from './api'
import { ItemDialog } from './ItemDialog'
import { Grade } from './Grade'
import { ExportDialog, Exportacao, type PedidoExport } from './Exportar'
import {
  SITUACAO_CLASS, SITUACAO_LABEL, SITUACAO_ORDER, SEM_PROJETO, corDoProjeto,
  segundaDe, somaDias, somaSemanas, textoPeriodo, textoSemana,
} from './semanas'
import type { CronogramaItem } from '@/types/database.types'

type Aberto = { item: CronogramaItem } | { novo: { user_id: string; semana: string } } | null

/** Cronograma da TI: cada desenvolvedor coloca à mão o que vai fazer em cada semana, meses à frente. */
export function CronogramaPage() {
  const { profile } = useAuth()
  const { isAdmin, role, canEdit } = usePermissions()
  const profiles = useProfiles()
  const projects = useProjects()
  const [params, setParams] = useSearchParams()
  const [aberto, setAberto] = useState<Aberto>(null)
  const [exportando, setExportando] = useState(false)
  const [pedido, setPedido] = useState<PedidoExport | null>(null)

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
  const devs = useMemo(() => (profiles.data ?? []).filter((p) => p.role === 'ti' || p.role === 'admin'), [profiles.data])
  const linhas = devs.filter((d) => !pessoa || d.id === pessoa)
  const nomeProjeto = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.nome])), [projects.data])
  const filtra = (it: CronogramaItem) => (!projeto || (projeto === 'sem' ? !it.project_id : it.project_id === projeto))
  const itens = (dados.data ?? []).filter(filtra)

  const podeEditarLinha = (userId: string) => isAdmin || (role === 'ti' && userId === profile?.id)
  const usados = [...new Set(itens.map((i) => i.project_id))]
  const textoFiltros = [
    pessoa && `Pessoa: ${devs.find((d) => d.id === pessoa)?.nome ?? '—'}`,
    projeto && `Projeto: ${projeto === 'sem' ? 'Sem projeto' : nomeProjeto.get(projeto) ?? '—'}`,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <section className={clsx('space-y-5', pedido?.formato === 'pdf' && 'print:hidden')}>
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
            <button className="btn-ghost rounded-xl border border-slate-200 dark:border-slate-700" onClick={() => setExportando(true)} disabled={Boolean(pedido)}>
              <Download size={15} />{pedido ? 'Exportando…' : 'Exportar'}
            </button>
            {canEdit && <button className="btn-primary" onClick={() => setAberto({ novo: { user_id: profile!.id, semana: hoje } })}><Plus size={15} />Novo item</button>}
          </div>
        </header>

        {(profiles.isLoading || dados.isLoading) && <div className="skeleton h-64" />}

        {profiles.data && (
          <div className="card overflow-x-auto">
            <Grade semanas={semanas} itens={itens} devs={linhas} hoje={hoje} nomeProjeto={nomeProjeto}
              podeEditarLinha={podeEditarLinha}
              onNovo={(user_id, semana) => setAberto({ novo: { user_id, semana } })}
              onAbrir={(it) => setAberto({ item: it })} />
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
      </section>

      {aberto && (
        <ItemDialog key={'item' in aberto ? aberto.item.id : 'novo'} devs={devs} onClose={() => setAberto(null)}
          {...('item' in aberto ? { item: aberto.item } : { novo: aberto.novo })} />
      )}
      {exportando && (
        <ExportDialog deInicial={inicio} ateInicial={somaDias(fim, 4)} filtros={textoFiltros ? `Filtros da tela: ${textoFiltros}.` : ''}
          onClose={() => setExportando(false)} onExport={(p) => { setExportando(false); setPedido(p) }} />
      )}
      {pedido && (
        <Exportacao pedido={pedido} filtra={filtra} devs={linhas} nomeProjeto={nomeProjeto} filtros={textoFiltros} onDone={() => setPedido(null)} />
      )}
    </>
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
