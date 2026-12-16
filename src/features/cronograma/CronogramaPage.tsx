import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Plus, Undo2, X } from 'lucide-react'
import clsx from 'clsx'
import { formatHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useProfiles, useProjects } from '@/features/projects/api'
import { useCronograma, useCronogramaMutations } from './api'
import { ItemDialog } from './ItemDialog'
import { Grade, type Alteracao } from './Grade'
import { ExportDialog, Exportacao, type PedidoExport } from './Exportar'
import {
  SITUACAO_CLASS, SITUACAO_LABEL, SITUACAO_ORDER, SEM_PROJETO, colunasDeDias, corDoProjeto, diaMes,
  segundaDe, somaDias, somaSemanas, textoPeriodo, textoSemana,
} from './semanas'
import type { CronogramaItem } from '@/types/database.types'

type Aberto = { item: CronogramaItem } | { novo: { user_id: string; ini: string; fim: string } } | null

/** Zoom: quantas semanas cabem na tela, largura do dia, altura do bloco e quanto as setas andam. */
const ZOOM = {
  '2s': { label: '2 semanas', semanas: 2, antes: 0, largura: 110, altura: 52, passo: 1 },
  mes: { label: '1 mês', semanas: 5, antes: 1, largura: 56, altura: 48, passo: 4 },
  '3m': { label: '3 meses', semanas: 13, antes: 1, largura: 30, altura: 36, passo: 4 },
} as const
type Zoom = keyof typeof ZOOM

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
  const [aviso, setAviso] = useState<{ texto: string; desfazer: () => void } | null>(null)
  const { update } = useCronogramaMutations()
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 8000)
    return () => clearTimeout(t)
  }, [aviso])

  const hoje = segundaDe(todayISO())
  const zoom: Zoom = (params.get('zoom') as Zoom) in ZOOM ? params.get('zoom') as Zoom : 'mes'
  const z = ZOOM[zoom]
  const inicio = params.get('de') ? segundaDe(params.get('de')!) : somaSemanas(hoje, -z.antes)
  const fim = somaDias(somaSemanas(inicio, z.semanas - 1), 4)
  const hojeDia = todayISO()
  const pessoa = params.get('pessoa') ?? ''
  const projeto = params.get('projeto') ?? ''

  function setParam(pairs: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(pairs)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const dados = useCronograma(inicio, fim)
  const daSemana = useCronograma(hoje, somaDias(hoje, 4))

  const cols = useMemo(() => colunasDeDias(inicio, z.semanas), [inicio, z.semanas])
  const devs = useMemo(() => (profiles.data ?? []).filter((p) => p.role === 'ti' || p.role === 'admin'), [profiles.data])
  const linhas = devs.filter((d) => !pessoa || d.id === pessoa)
  const nomeProjeto = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.nome])), [projects.data])
  const filtra = (it: CronogramaItem) => (!projeto || (projeto === 'sem' ? !it.project_id : it.project_id === projeto))
  const itens = (dados.data ?? []).filter(filtra)

  const podeEditarLinha = (userId: string) => isAdmin || (role === 'ti' && userId === profile?.id)
  const usados = [...new Set(itens.map((i) => i.project_id))]
  const nomePessoa = (id: string) => devs.find((d) => d.id === id)?.nome ?? 'outra pessoa'

  /** Mudança feita direto na grade (mover, esticar, concluir), com "Desfazer". */
  function alterar(it: CronogramaItem, patch: Alteracao) {
    const antes: Alteracao = {}
    for (const k of Object.keys(patch) as (keyof Alteracao)[]) (antes as Record<string, unknown>)[k] = it[k]
    update.mutate({ id: it.id, patch })
    const ini = patch.data_inicio ?? it.data_inicio, fim = patch.data_fim ?? it.data_fim
    const texto = patch.situacao
      ? `“${it.titulo}” ${patch.situacao === 'feito' ? 'marcada como feita' : 'voltou para planejado'}`
      : patch.user_id
        ? `“${it.titulo}” passou para ${nomePessoa(patch.user_id)} · ${textoPeriodo(ini, fim)}`
        : `“${it.titulo}” agora vai de ${textoPeriodo(ini, fim)}`
    setAviso({ texto, desfazer: () => { update.mutate({ id: it.id, patch: antes }); setAviso(null) } })
  }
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
            <p className="mt-1 text-sm text-slate-500">{diaMes(inicio)} a {diaMes(fim)}</p>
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
            <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="Zoom">
              {(Object.keys(ZOOM) as Zoom[]).map((k) => (
                <button key={k} className={clsx('btn rounded-lg px-3 py-1.5 text-xs', zoom === k && 'bg-brand text-white')} onClick={() => setParam({ zoom: k === 'mes' ? null : k, de: null })}>{ZOOM[k].label}</button>
              ))}
            </div>
            <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
              <button className="btn rounded-lg px-2 py-1.5" aria-label="Voltar" onClick={() => setParam({ de: somaSemanas(inicio, -z.passo) })}><ChevronLeft size={16} /></button>
              <button className="btn rounded-lg px-3 py-1.5 text-xs" onClick={() => setParam({ de: null })}>Hoje</button>
              <button className="btn rounded-lg px-2 py-1.5" aria-label="Avançar" onClick={() => setParam({ de: somaSemanas(inicio, z.passo) })}><ChevronRight size={16} /></button>
            </div>
            <button className="btn-ghost rounded-xl border border-slate-200 dark:border-slate-700" onClick={() => setExportando(true)} disabled={Boolean(pedido)}>
              <Download size={15} />{pedido ? 'Exportando…' : 'Exportar'}
            </button>
            {canEdit && <button className="btn-primary" onClick={() => setAberto({ novo: { user_id: profile!.id, ini: hojeDia, fim: hojeDia } })}><Plus size={15} />Novo item</button>}
          </div>
        </header>

        {(profiles.isLoading || dados.isLoading) && <div className="skeleton h-64" />}

        {profiles.data && (
          <div className="card overflow-x-auto">
            <Grade cols={cols} modo="dia" itens={itens} devs={linhas} hoje={hojeDia} nomeProjeto={nomeProjeto}
              largura={z.largura} altura={z.altura} podeEditarLinha={podeEditarLinha}
              onSelecionar={(user_id, ini, fim) => setAberto({ novo: { user_id, ini, fim } })}
              onSemana={canEdit ? (ini, fim) => setAberto({ novo: { user_id: profile!.id, ini, fim } }) : undefined}
              onAbrir={(it) => setAberto({ item: it })} onAlterar={alterar} />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          {usados.map((id) => (
            <span key={id ?? 'sem'} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: id ? corDoProjeto(id) : SEM_PROJETO }} />{id ? nomeProjeto.get(id) ?? 'Projeto' : 'Sem projeto'}</span>
          ))}
          <span>· Contorno = em andamento · Apagado com ✓ = feito · Riscado = adiado</span>
          {canEdit && <span>· Arraste nos dias vazios para incluir · Arraste o bloco para mudar a data ou passar para outra pessoa · Puxe as pontas para esticar · ○ marca como feito</span>}
        </div>

        <EstaSemana itens={(daSemana.data ?? []).filter(filtra).filter((i) => !pessoa || i.user_id === pessoa)} devs={linhas} nomeProjeto={nomeProjeto} hoje={hoje} onOpen={(it) => setAberto({ item: it })}
          podeMarcar={(it) => podeEditarLinha(it.user_id)} onMarcar={(it) => alterar(it, { situacao: it.situacao === 'feito' ? 'planejado' : 'feito' })} />
      </section>

      {aberto && (
        <ItemDialog key={'item' in aberto ? aberto.item.id : 'novo'} devs={devs} onClose={() => setAberto(null)}
          {...('item' in aberto ? { item: aberto.item } : { novo: aberto.novo })} />
      )}
      {exportando && (
        <ExportDialog deInicial={inicio} ateInicial={fim} filtros={textoFiltros ? `Filtros da tela: ${textoFiltros}.` : ''}
          onClose={() => setExportando(false)} onExport={(p) => { setExportando(false); setPedido(p) }} />
      )}
      {aviso && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 animate-fade-up items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-2xl">
          <span className="truncate">{aviso.texto}</span>
          <button className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold text-sky-300 hover:bg-white/10" onClick={aviso.desfazer}><Undo2 size={14} />Desfazer</button>
          <button className="shrink-0 rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Fechar aviso" onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}
      {pedido && (
        <Exportacao pedido={pedido} filtra={filtra} devs={linhas} nomeProjeto={nomeProjeto} filtros={textoFiltros} onDone={() => setPedido(null)} />
      )}
    </>
  )
}

/** Resumo do que cada pessoa tem na semana atual: a pergunta mais comum da supervisão. */
function EstaSemana({ itens, devs, nomeProjeto, hoje, onOpen, podeMarcar, onMarcar }: {
  itens: CronogramaItem[]; devs: { id: string; nome: string }[]; nomeProjeto: Map<string, string>; hoje: string; onOpen: (it: CronogramaItem) => void
  podeMarcar: (it: CronogramaItem) => boolean; onMarcar: (it: CronogramaItem) => void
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
                  <li key={it.id} className="flex items-start gap-1">
                    <input type="checkbox" className="mt-2 size-4 shrink-0 accent-emerald-600" checked={it.situacao === 'feito'} disabled={!podeMarcar(it)}
                      onChange={() => onMarcar(it)} aria-label={`Marcar “${it.titulo}” como feito`} title="Marcar como feito" />
                    <button type="button" onClick={() => onOpen(it)} className="flex min-w-0 flex-1 items-start gap-2 rounded-md p-1 text-left text-sm row-hover">
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-sm" style={{ background: corDoProjeto(it.project_id) }} />
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block', (it.situacao === 'adiado' || it.situacao === 'feito') && 'line-through', it.situacao === 'feito' && 'text-slate-500')}>{it.titulo}</span>
                        <span className="block text-xs text-slate-500">
                          {it.project_id ? nomeProjeto.get(it.project_id) ?? 'Projeto' : 'Sem projeto'} · {textoPeriodo(it.data_inicio, it.data_fim)}{it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}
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
