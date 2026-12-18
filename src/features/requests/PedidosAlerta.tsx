import { Link } from 'react-router-dom'
import { AlertOctagon, ArrowRight, BellRing, Hourglass } from 'lucide-react'
import clsx from 'clsx'
import { PriorityBadge } from '@/components/ui/PriorityBadge'
import { PEDIDO_STATUS_LABEL, PRIORITY_ORDER } from '@/lib/constants'
import { timeAgo } from '@/lib/utils'
import { usePermissions } from '@/hooks/usePermissions'
import { useProfileMap } from '@/hooks/useProfileMap'
import { useAuth } from '@/features/auth/AuthProvider'
import { useRequests } from './api'
import type { PedidoRow } from '@/types/database.types'

const MAX = 5

/** Parando o trabalho primeiro, depois a urgência mais alta, depois o mais antigo. */
const ordem = (a: PedidoRow, b: PedidoRow) =>
  Number(b.para_trabalho) - Number(a.para_trabalho)
  || PRIORITY_ORDER.indexOf(b.urgencia) - PRIORITY_ORDER.indexOf(a.urgencia)
  || a.created_at.localeCompare(b.created_at)

/**
 * Alerta fixo da página principal. Não tem botão de fechar: some quando o pedido anda.
 * TI/admin: pedidos sem decisão (Novo ou Em análise).
 * Quem pediu: pedidos seus em que a TI pediu informação ou que esperam a confirmação da solução.
 */
export function PedidosAlerta() {
  const { profile } = useAuth()
  const { isAdmin: canEdit } = usePermissions()
  const profiles = useProfileMap()
  const all = useRequests().data ?? []

  const pendentes = (canEdit
    ? all.filter((p) => p.status === 'novo' || p.status === 'em_analise')
    : all.filter((p) => p.solicitante_id === profile?.id && (p.status === 'aguardando_info' || (p.status === 'resolvido' && !p.confirmado_em)))
  ).sort(ordem)

  if (!pendentes.length) return null
  const grave = pendentes.some((p) => p.para_trabalho || p.urgencia === 'urgente')
  const n = pendentes.length
  const titulo = canEdit
    ? `${n} ${n === 1 ? 'pedido esperando' : 'pedidos esperando'} análise da TI`
    : `${n} ${n === 1 ? 'pedido seu precisa' : 'pedidos seus precisam'} de você`

  return (
    <section role="alert" aria-label={titulo}
      className={clsx('animate-fade-up overflow-hidden rounded-2xl border-2 shadow-lg',
        grave ? 'border-red-300 bg-red-50 shadow-red-500/10 dark:border-red-900 dark:bg-red-950/30' : 'border-amber-300 bg-amber-50 shadow-amber-500/10 dark:border-amber-900 dark:bg-amber-950/30')}>
      <header className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
        <span className={clsx('grid size-10 place-items-center rounded-full text-white', grave ? 'bg-red-500' : 'bg-amber-500')}>
          {canEdit ? <BellRing size={18} className="animate-[wiggle_1s_ease-in-out_infinite_2s]" /> : <Hourglass size={18} />}
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className={clsx('text-lg font-bold tracking-tight', grave ? 'text-red-900 dark:text-red-100' : 'text-amber-900 dark:text-amber-100')}>{titulo}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {canEdit ? 'Analise, peça mais informação, aprove com prazo ou recuse.' : 'Responda a TI ou confirme se a solução ficou certa.'}
          </p>
        </div>
        <Link to="/pedidos" className="btn-primary w-full rounded-xl px-4 py-2.5 sm:w-auto">Ver pedidos<ArrowRight size={15} /></Link>
      </header>
      <ul className="divide-y divide-black/5 border-t border-black/5 bg-white/60 dark:divide-white/5 dark:border-white/5 dark:bg-slate-900/40">
        {pendentes.slice(0, MAX).map((p) => (
          <li key={p.id}>
            <Link to={`/pedidos/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition sm:px-5 hover:bg-white dark:hover:bg-slate-900">
              <span className="font-mono text-xs text-slate-500">#{p.numero}</span>
              <span className="min-w-0 flex-1 basis-48 truncate font-medium">{p.titulo}</span>
              {p.para_trabalho && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300"><AlertOctagon size={12} />Parando o trabalho</span>}
              <PriorityBadge value={p.urgencia} />
              <span className="text-xs text-slate-500">
                {canEdit
                  ? <>{p.solicitante_id ? profiles.get(p.solicitante_id)?.nome ?? 'alguém' : 'integração'} · {PEDIDO_STATUS_LABEL[p.status]} · {timeAgo(p.created_at)}</>
                  : p.status === 'aguardando_info' ? 'A TI pediu informação' : 'Confirme a solução'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {n > MAX && <p className="border-t border-black/5 px-5 py-2 text-xs text-slate-500 dark:border-white/5">e mais {n - MAX}. <Link to="/pedidos" className="font-medium text-brand hover:underline">Ver todos</Link></p>}
    </section>
  )
}
