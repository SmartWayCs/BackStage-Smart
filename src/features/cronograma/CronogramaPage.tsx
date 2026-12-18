import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, Plus, Undo2, X } from 'lucide-react'
import clsx from 'clsx'
import { formatHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useCargos } from '@/features/acessos/api'
import { useProfiles, useProjects } from '@/features/projects/api'
import { useCronograma, useCronogramaMutations } from './api'
import { ItemDialog } from './ItemDialog'
import { type Alteracao } from './Grade'
import { LinhaDoTempo } from './LinhaDoTempo'
import { ExportDialog, Exportacao, type PedidoExport } from './Exportar'
import { VerItem } from './VerItem'
import {
  ESTADO_CLASS, ESTADO_COR, ESTADO_LABEL, ESTADO_ORDER, estadoDo, SITUACAO_ORDER, SEM_PROJETO, colunasDeDias, corDoProjeto, definirCoresDosProjetos, diaMes, pessoasDo,
  difSemanas, segundaDe, somaDias, somaSemanas, somaUteis, textoPeriodo, textoSemana,
} from './semanas'
import type { CronogramaItem } from '@/types/database.types'

type Aberto = { item: CronogramaItem } | { novo: { user_id: string; ini: string; fim: string } } | { copia: CronogramaItem } | null

/** Zoom: quantos dias úteis cabem na tela, altura do bloco e quantas semanas as setas andam. */
const ZOOM = {
  '2s': { label: '2 semanas', dias: 10, altura: 52, passo: 1 },
  mes: { label: '1 mês', dias: 22, altura: 48, passo: 2 },
  '3m': { label: '3 meses', dias: 65, altura: 36, passo: 4 },
} as const

const mesDe = (dia: string) => new Date(`${dia}T00:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
type Zoom = keyof typeof ZOOM

/** Cronograma da TI: cada desenvolvedor coloca à mão o que vai fazer em cada semana, meses à frente. */
export function CronogramaPage() {
  const { profile } = useAuth()
  const { canEdit, app } = usePermissions()
  const todosCargos = useCargos()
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
  const hojeDia = todayISO()
  // Período carregado: cresce para os lados conforme a grade rola.
  const [range, setRange] = useState(() => ({ ini: somaSemanas(hoje, -12), semanas: 40 }))
  const inicio = range.ini
  const fim = somaDias(somaSemanas(inicio, range.semanas - 1), 4)
  // Primeiro dia visível e um contador que manda a grade rolar até ele.
  const [ancora, setAncora] = useState(() => somaSemanas(hoje, -1))
  const [pulo, setPulo] = useState(0)
  const [cheia, setCheia] = useState(false)
  const fimVisivel = somaUteis(ancora, z.dias - 1)

  /** Rola até o dia, aumentando o período carregado se precisar. */
  function irPara(dia: string) {
    const seg = segundaDe(dia)
    setRange((r) => {
      let { ini, semanas } = r
      if (seg < somaSemanas(ini, 4)) { const add = difSemanas(seg, ini) + 8; ini = somaSemanas(ini, -add); semanas += add }
      const ultima = somaSemanas(ini, semanas - 1)
      if (seg > somaSemanas(ultima, -8)) semanas += difSemanas(ultima, seg) + 12
      return { ini, semanas }
    })
    setAncora(dia)
    setPulo((p) => p + 1)
  }

  useEffect(() => {
    if (!cheia) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) setCheia(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
  }, [cheia])
  const pessoa = params.get('pessoa') ?? ''
  const projeto = params.get('projeto') ?? ''

  function setParam(pairs: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(pairs)) v ? next.set(k, v) : next.delete(k)
    setParams(next, { replace: true })
  }

  const dados = useCronograma(inicio, fim)
  const daSemana = useCronograma(hoje, somaDias(hoje, 4))

  const cols = useMemo(() => colunasDeDias(inicio, range.semanas), [inicio, range.semanas])
  // Linhas do cronograma: a equipe do app atual.
  const devs = useMemo(() => {
    const equipe = new Set((todosCargos.data ?? []).filter((c) => c.area_id === app && c.nivel === 'membro').map((c) => c.user_id))
    return (profiles.data ?? []).filter((p) => equipe.has(p.id))
  }, [profiles.data, todosCargos.data, app])
  const linhas = devs.filter((d) => !pessoa || d.id === pessoa)
  const nomeProjeto = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.nome])), [projects.data])
  // Cor de cada projeto pela ordem de criação: cores bem diferentes e estáveis.
  useMemo(() => definirCoresDosProjetos([...(projects.data ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((p) => p.id)), [projects.data])
  const filtra = (it: CronogramaItem) => (!projeto || (projeto === 'sem' ? !it.project_id : it.project_id === projeto))
  const itens = (dados.data ?? []).filter(filtra)

  const podeEditarLinha = (_userId: string) => canEdit
  const podeEditarItem = (_it: CronogramaItem) => canEdit
  const usados = [...new Set(itens.map((i) => i.project_id))]
  const nomePessoa = (id: string) => devs.find((d) => d.id === id)?.nome ?? 'outra pessoa'

  /** Mudança feita direto na grade (mover, esticar, concluir), com "Desfazer". */
  function alterar(it: CronogramaItem, patch: Alteracao) {
    const antes: Alteracao = {}
    for (const k of Object.keys(patch) as (keyof Alteracao)[]) (antes as Record<string, unknown>)[k] = it[k]
    update.mutate({ id: it.id, patch })
    const ini = patch.data_inicio ?? it.data_inicio, fim = patch.data_fim ?? it.data_fim
    const pessoas = pessoasDo({ user_id: patch.user_id ?? it.user_id, outros: patch.outros ?? it.outros })
    const texto = patch.situacao
      ? `“${it.titulo}” ${patch.situacao === 'concluido' ? 'marcada como concluída' : 'voltou para A fazer'}`
      : patch.user_id || patch.outros
        ? `“${it.titulo}” agora com ${pessoas.map(nomePessoa).join(' e ')} · ${textoPeriodo(ini, fim)}`
        : `“${it.titulo}” agora vai de ${textoPeriodo(ini, fim)}`
    setAviso({ texto, desfazer: () => { update.mutate({ id: it.id, patch: antes }); setAviso(null) } })
  }
  const textoFiltros = [
    pessoa && `Pessoa: ${devs.find((d) => d.id === pessoa)?.nome ?? '—'}`,
    projeto && `Projeto: ${projeto === 'sem' ? 'Sem projeto' : nomeProjeto.get(projeto) ?? '—'}`,
  ].filter(Boolean).join(' · ')

  const linha = profiles.data && (
    <LinhaDoTempo cols={cols} itens={itens} devs={linhas} hoje={hojeDia} nomeProjeto={nomeProjeto}
      diasVisiveis={z.dias} altura={z.altura} ancora={ancora} onAncora={setAncora} pulo={pulo} cheia={cheia}
      onBorda={(lado) => setRange((r) => lado === 'antes' ? { ini: somaSemanas(r.ini, -12), semanas: r.semanas + 12 } : { ...r, semanas: r.semanas + 12 })}
      podeEditarLinha={podeEditarLinha} podeEditarItem={podeEditarItem}
      onSelecionar={(user_id, ini, fim) => setAberto({ novo: { user_id, ini, fim } })}
      onSemana={canEdit ? (ini, fim) => setAberto({ novo: { user_id: profile!.id, ini, fim } }) : undefined}
      onAbrir={(it) => setAberto({ item: it })} onAlterar={alterar} />
  )
  const periodo = <>{mesDe(ancora)} · {diaMes(ancora)} a {diaMes(fimVisivel)}</>
  const controles = (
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
          <button key={k} className={clsx('btn rounded-lg px-3 py-1.5 text-xs', zoom === k && 'bg-brand text-white')} onClick={() => setParam({ zoom: k === 'mes' ? null : k })}>{ZOOM[k].label}</button>
        ))}
      </div>
      <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
        <button className="btn rounded-lg px-2 py-1.5" aria-label="Voltar" onClick={() => irPara(somaSemanas(segundaDe(ancora), -z.passo))}><ChevronLeft size={16} /></button>
        <button className="btn rounded-lg px-3 py-1.5 text-xs" onClick={() => irPara(somaSemanas(hoje, -1))}>Hoje</button>
        <button className="btn rounded-lg px-2 py-1.5" aria-label="Avançar" onClick={() => irPara(somaSemanas(segundaDe(ancora), z.passo))}><ChevronRight size={16} /></button>
      </div>
      <button className="btn-ghost rounded-xl border border-slate-200 dark:border-slate-700" onClick={() => setExportando(true)} disabled={Boolean(pedido)}>
        <Download size={15} />{pedido ? 'Exportando…' : 'Exportar'}
      </button>
      <button className="btn-ghost rounded-xl border border-slate-200 dark:border-slate-700" onClick={() => setCheia((c) => !c)} title={cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}>
        {cheia ? <><Minimize2 size={15} />Sair</> : <><Maximize2 size={15} />Tela cheia</>}
      </button>
      {canEdit && <button className="btn-primary" onClick={() => setAberto({ novo: { user_id: profile!.id, ini: hojeDia, fim: hojeDia } })}><Plus size={15} />Novo item</button>}
    </div>
  )

  return (
    <>
      <section className={clsx('space-y-5', pedido?.formato === 'pdf' && 'print:hidden')}>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Equipe de TI · dia a dia</p>
            <h1 className="text-3xl font-bold tracking-tight">Cronograma</h1>
            <p className="mt-1 text-sm text-slate-500">{periodo}</p>
          </div>
          {!cheia && controles}
        </header>

        {(profiles.isLoading || dados.isLoading) && <div className="skeleton h-64" />}
        {!cheia && linha}
        {cheia && createPortal(
          <div className="fixed inset-0 z-30 flex animate-fade-in flex-col gap-3 bg-[#f7f5f1] p-3 sm:p-4 dark:bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Cronograma</h2>
                <p className="text-xs text-slate-500">{periodo}</p>
              </div>
              {controles}
            </div>
            {linha}
          </div>,
          document.body,
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          {ESTADO_ORDER.map((e) => (
            <span key={e} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: ESTADO_COR[e] }} />{ESTADO_LABEL[e]}</span>
          ))}
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span>Faixa à esquerda = projeto:</span>
          {usados.map((id) => (
            <span key={id ?? 'sem'} className="flex items-center gap-1.5"><span className="h-3 w-1 rounded-sm" style={{ background: id ? corDoProjeto(id) : SEM_PROJETO }} />{id ? nomeProjeto.get(id) ?? 'Projeto' : 'Sem projeto'}</span>
          ))}
          <span>· Riscado = em pausa</span>
          <span>· Arraste o cabeçalho para os lados para andar no tempo</span>
          {canEdit && <span>· Arraste nos dias vazios da sua linha para incluir · Arraste o bloco para mudar a data ou passar para outra pessoa · Puxe as pontas para esticar · ○ marca como concluído</span>}
        </div>

        <EstaSemana itens={(daSemana.data ?? []).filter(filtra).filter((i) => !pessoa || pessoasDo(i).includes(pessoa))} devs={linhas} nomeProjeto={nomeProjeto} hoje={hoje} onOpen={(it) => setAberto({ item: it })}
          podeMarcar={podeEditarItem} onMarcar={(it) => alterar(it, { situacao: it.situacao === 'concluido' ? 'a_fazer' : 'concluido' })} />
      </section>

      {aberto && 'item' in aberto && !podeEditarItem(aberto.item) && <VerItem item={aberto.item} devs={devs} onClose={() => setAberto(null)} />}
      {aberto && !('item' in aberto && !podeEditarItem(aberto.item)) && (
        <ItemDialog key={'item' in aberto ? aberto.item.id : 'copia' in aberto ? `copia-${aberto.copia.id}` : 'novo'} devs={devs} onClose={() => setAberto(null)}
          onDuplicar={(it) => setAberto({ copia: it })}
          {...('item' in aberto ? { item: aberto.item } : 'copia' in aberto ? { copiaDe: aberto.copia } : { novo: aberto.novo })} />
      )}
      {exportando && (
        <ExportDialog deInicial={ancora} ateInicial={fimVisivel} filtros={textoFiltros ? `Filtros da tela: ${textoFiltros}.` : ''}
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
        <Exportacao pedido={pedido} filtra={filtra} devs={linhas} todos={devs} nomeProjeto={nomeProjeto} filtros={textoFiltros} onDone={() => setPedido(null)} />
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
          const meus = itens.filter((i) => pessoasDo(i).includes(d.id)).sort((a, b) => SITUACAO_ORDER.indexOf(a.situacao) - SITUACAO_ORDER.indexOf(b.situacao))
          return (
            <div key={d.id} className="card p-4">
              <p className="mb-2 font-medium">{d.nome}</p>
              {meus.length === 0 && <p className="text-sm text-slate-500">Nada planejado para esta semana.</p>}
              <ul className="space-y-1.5">
                {meus.map((it) => (
                  <li key={it.id} className="flex items-start gap-1">
                    <input type="checkbox" className="mt-2 size-4 shrink-0 accent-emerald-600" checked={it.situacao === 'concluido'} disabled={!podeMarcar(it)}
                      onChange={() => onMarcar(it)} aria-label={`Marcar “${it.titulo}” como concluído`} title="Marcar como concluído" />
                    <button type="button" onClick={() => onOpen(it)} className="flex min-w-0 flex-1 items-start gap-2 rounded-md p-1 text-left text-sm row-hover">
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-sm" style={{ background: corDoProjeto(it.project_id) }} />
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block', (it.situacao === 'em_pausa' || it.situacao === 'concluido') && 'line-through', it.situacao === 'concluido' && 'text-slate-500')}>{it.titulo}</span>
                        <span className="block text-xs text-slate-500">
                          {it.project_id ? nomeProjeto.get(it.project_id) ?? 'Projeto' : 'Sem projeto'} · {textoPeriodo(it.data_inicio, it.data_fim)}{it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}
                        </span>
                      </span>
                      <span className={clsx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', ESTADO_CLASS[estadoDo(it)])}>{ESTADO_LABEL[estadoDo(it)]}</span>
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
