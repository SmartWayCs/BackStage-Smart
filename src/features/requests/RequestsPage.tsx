import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertOctagon, CalendarClock, CheckCircle2, FolderKanban, Hourglass, Inbox, MessageSquare, Paperclip, Play, Plus, Search, Wrench } from 'lucide-react'
import clsx from 'clsx'
import { Pagination } from '@/components/ui/Pagination'
import { PriorityBadge } from '@/components/ui/PriorityBadge'
import { StatTile } from '@/components/ui/StatTile'
import { PEDIDO_STATUS_CLASS, PEDIDO_STATUS_LABEL, PEDIDO_STATUS_ORDER, PEDIDO_TIPOS, PEDIDO_TIPO_LABEL } from '@/lib/constants'
import { formatDate, isImageName, isOverdue, isVideoName, timeAgo } from '@/lib/utils'
import { useProfileMap } from '@/hooks/useProfileMap'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProjects } from '@/features/projects/api'
import { useSignedUrls } from '@/features/project-detail/api'
import { RequestActions } from './RequestActions'
import { RequestDialog } from './RequestDialog'
import { useRequestCounts, useRequests } from './api'
import type { PedidoStatus, PedidoTipo } from '@/types/database.types'

const isMedia = (n: string) => isImageName(n) || isVideoName(n)
const POR_PAGINA = 12

/** Fila de pedidos: supervisão, TI e admin abrem; a TI analisa, pede informação, aprova com prazo, resolve ou transforma em projeto. */
export function RequestsPage() {
  const { profile } = useAuth()
  const profiles = useProfileMap()
  const q = useRequests()
  const counts = useRequestCounts().data
  const projects = useProjects().data ?? []
  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.nome])), [projects])
  const [filter, setFilter] = useState<PedidoStatus | 'todos'>('todos')
  const [tipo, setTipo] = useState<PedidoTipo | ''>('')
  const [sistema, setSistema] = useState('')
  const [mine, setMine] = useState(false)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [page, setPage] = useState(1)
  useEffect(() => { setPage(1) }, [filter, tipo, sistema, mine, search]) // filtro novo volta para a 1ª página

  const all = q.data ?? []
  const sistemas = useMemo(() => [...new Set(all.map((p) => p.sistema_id).filter(Boolean))] as string[], [all])
  const base = useMemo(() => {
    const term = search.trim().toLowerCase().replace(/^#/, '')
    return all.filter((p) =>
      (!mine || p.solicitante_id === profile?.id) &&
      (!tipo || p.tipo === tipo) &&
      (!sistema || p.sistema_id === sistema) &&
      (!term || `${p.numero} ${p.titulo} ${p.setor ?? ''} ${p.sistema_outro ?? ''}`.toLowerCase().includes(term)))
  }, [all, mine, tipo, sistema, search, profile?.id])
  const count = (s: PedidoStatus) => base.filter((p) => p.status === s).length
  const filtered = filter === 'todos' ? base : base.filter((p) => p.status === filter)
  const lastPage = Math.max(1, Math.ceil(filtered.length / POR_PAGINA))
  const current = Math.min(page, lastPage)
  const list = filtered.slice((current - 1) * POR_PAGINA, current * POR_PAGINA)

  // Miniatura: primeira imagem ou vídeo de cada pedido visível
  const thumbs = useMemo(() => {
    const m = new Map<string, { path: string; video: boolean }>()
    for (const p of list) {
      const a = counts?.get(p.id)?.anexos.find((x) => isMedia(x.nome))
      if (a) m.set(p.id, { path: a.arquivo_url, video: isVideoName(a.nome) })
    }
    return m
  }, [list, counts])
  const urls = useSignedUrls([...thumbs.values()].map((t) => t.path)).data ?? {}

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Fila de pedidos</p>
          <h1 className="text-3xl font-bold tracking-tight">Pedidos à TI</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-500">Abra o pedido com prints e vídeos. A TI analisa, pede mais informação se precisar, define o prazo, resolve ou transforma em projeto. Tudo fica na conversa e no histórico do pedido.</p>
        </div>
        {profile && <button className="btn-primary rounded-xl px-4 py-2.5" onClick={() => setCreating(true)}><Plus size={16} />Novo pedido</button>}
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile icon={Inbox} label="Novos" value={count('novo')} delay={0} />
        <StatTile icon={Search} label="Em análise" value={count('em_analise')} tone="violet" delay={60} />
        <StatTile icon={Hourglass} label="Aguardando info" value={count('aguardando_info')} tone={count('aguardando_info') > 0 ? 'red' : 'brand'} delay={120} />
        <StatTile icon={CheckCircle2} label="Aprovados" value={count('aprovado')} tone="green" delay={160} />
        <StatTile icon={Wrench} label="Resolvidos" value={count('resolvido')} tone="green" delay={200} />
      </div>

      <div className="card space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input h-10 rounded-lg pl-9" placeholder="Buscar por nº, pedido ou setor…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="input h-10 w-auto rounded-lg" value={tipo} onChange={(e) => setTipo(e.target.value as PedidoTipo | '')} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            {PEDIDO_TIPOS.map((t) => <option key={t} value={t}>{PEDIDO_TIPO_LABEL[t]}</option>)}
          </select>
          <select className="input h-10 w-auto rounded-lg" value={sistema} onChange={(e) => setSistema(e.target.value)} aria-label="Sistema">
            <option value="">Todos os sistemas</option>
            {sistemas.map((id) => <option key={id} value={id}>{projectName.get(id) ?? 'Projeto removido'}</option>)}
          </select>
          <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Só os meus</label>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por situação">
          {([['todos', 'Todos', base.length], ...PEDIDO_STATUS_ORDER.map((s) => [s, PEDIDO_STATUS_LABEL[s], count(s)] as const)] as const).map(([v, l, n]) => (
            <button key={v} onClick={() => setFilter(v as PedidoStatus | 'todos')} aria-pressed={filter === v}
              className={clsx('btn rounded-lg px-3 py-1.5', filter === v ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
              {l}<span className="text-xs tabular-nums opacity-70">{n}</span>
            </button>
          ))}
        </div>
      </div>

      {q.isLoading && <div className="grid gap-4 lg:grid-cols-2"><div className="skeleton h-44" /><div className="skeleton h-44" /></div>}
      {q.error && <p className="text-sm text-red-600">Erro ao carregar os pedidos: {(q.error as Error).message}</p>}
      {q.data && !list.length && (
        <div className="card grid place-items-center gap-2 p-10 text-center">
          <Inbox size={28} className="text-slate-400" />
          <p className="font-semibold">{all.length ? 'Nenhum pedido com esses filtros' : 'Nenhum pedido ainda'}</p>
          <p className="max-w-sm text-sm text-slate-500">{all.length ? 'Tente limpar a busca ou trocar a situação.' : 'Clique em “Novo pedido” para abrir o primeiro.'}</p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {list.map((p, i) => {
          const owner = p.solicitante_id ? profiles.get(p.solicitante_id)?.nome : undefined
          const decider = p.decidido_por ? profiles.get(p.decidido_por)?.nome : undefined
          const atrasado = isOverdue(p.prazo, p.status !== 'aprovado', p.prazo_hora)
          const c = counts?.get(p.id)
          const thumb = thumbs.get(p.id)
          const sis = p.sistema_id ? projectName.get(p.sistema_id) : p.sistema_outro
          return (
            <article key={p.id} className="card animate-fade-up flex flex-col gap-3 p-5" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-slate-500">#{p.numero}</span>
                <span className={clsx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', PEDIDO_STATUS_CLASS[p.status])}>{PEDIDO_STATUS_LABEL[p.status]}</span>
                <PriorityBadge value={p.urgencia} />
                {p.tipo && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{PEDIDO_TIPO_LABEL[p.tipo]}</span>}
                {p.para_trabalho && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300"><AlertOctagon size={12} />Parando o trabalho</span>}
                <span className="ml-auto text-xs text-slate-500">{timeAgo(p.created_at)}</span>
              </div>

              <Link to={`/pedidos/${p.id}`} className="group flex gap-3">
                {thumb && (
                  <span className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                    {!urls[thumb.path] ? <span className="skeleton block size-full" />
                      : thumb.video ? <video src={`${urls[thumb.path]}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
                        : <img src={urls[thumb.path]} alt="" loading="lazy" className="size-full object-cover" />}
                    {thumb.video && <span className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-black/60 p-1.5 text-white"><Play size={12} fill="currentColor" /></span></span>}
                  </span>
                )}
                <span className="min-w-0 space-y-1">
                  <span className="block text-lg font-semibold leading-snug tracking-tight group-hover:text-brand">{p.titulo}</span>
                  {p.descricao && <span className="line-clamp-2 block whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{p.descricao}</span>}
                </span>
              </Link>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>Por <strong>{owner ?? 'alguém'}</strong>{p.setor && ` · ${p.setor}`}</span>
                {sis && <span>Sistema: <strong>{sis}</strong></span>}
                {p.data_desejada && <span>Precisa até {formatDate(p.data_desejada)}</span>}
                {!!c?.mensagens && <span className="inline-flex items-center gap-1"><MessageSquare size={12} />{c.mensagens}</span>}
                {!!c?.anexos.length && <span className="inline-flex items-center gap-1"><Paperclip size={12} />{c.anexos.length}</span>}
              </div>
              {p.prazo && (
                <p className={clsx('inline-flex w-fit items-center gap-1.5 text-sm font-medium', atrasado && 'text-red-600 dark:text-red-400')}>
                  <CalendarClock size={14} />Prazo: {formatDate(p.prazo)}{p.prazo_hora && ` às ${p.prazo_hora.slice(0, 5)}`}{atrasado && ' (vencido)'}
                </p>
              )}
              {p.resposta && (
                <p className={clsx('rounded-lg p-3 text-sm', p.status === 'recusado' ? 'bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200' : 'bg-slate-50 dark:bg-slate-800/60')}>
                  <strong>Resposta da TI{decider ? ` (${decider})` : ''}:</strong> {p.resposta}
                </p>
              )}
              {p.status === 'aguardando_info' && p.solicitante_id === profile?.id && (
                <Link to={`/pedidos/${p.id}`} className="rounded-lg bg-orange-50 p-3 text-sm font-medium text-orange-800 hover:underline dark:bg-orange-950/30 dark:text-orange-200">A TI precisa de mais informação. Abra o pedido para responder.</Link>
              )}
              {p.project_id && <Link to={p.stage_id ? `/projetos/${p.project_id}?etapa=${p.stage_id}` : `/projetos/${p.project_id}`} className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand hover:underline"><FolderKanban size={14} />{p.stage_id ? `Abrir a etapa em ${projectName.get(p.project_id) ?? 'projeto'}` : 'Abrir o projeto criado'}</Link>}

              <div className="mt-auto border-t border-slate-100 pt-3 dark:border-slate-800">
                <RequestActions pedido={p} />
              </div>
            </article>
          )
        })}
      </div>

      <Pagination page={current} pageSize={POR_PAGINA} total={filtered.length} onChange={(n) => { setPage(n); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />

      {creating && <RequestDialog onClose={() => setCreating(false)} />}
    </section>
  )
}
