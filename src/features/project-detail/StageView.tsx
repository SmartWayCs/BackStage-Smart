import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Clock, Lock, NotebookText, X } from 'lucide-react'
import clsx from 'clsx'
import { AnimatedBar } from '@/components/ui/AnimatedBar'
import { Avatar } from '@/components/ui/Avatar'
import { StatusTag } from '@/components/ui/StatusTag'
import { Markdown } from '@/components/Markdown'
import { RISCO_CLASS, RISCO_LABEL } from '@/lib/constants'
import { formatDate, formatHours } from '@/lib/utils'
import { useProfileMap } from '@/hooks/useProfileMap'
import { useStageOwners } from '@/features/projects/api'
import { useAttachments } from './api'
import { Gallery } from './Gallery'
import type { Stage } from '@/types/database.types'

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{icon}{title}</h3>
      {children}
    </section>
  )
}

/** Apresentação da etapa, só para leitura: o que é, em que pé está, imagens e notas. Seções vazias não aparecem. */
export function StageView({ stage, projectId, number, onClose }: { stage: Stage; projectId: string; number?: number; onClose: () => void }) {
  const profileMap = useProfileMap()
  const { owners } = useStageOwners()
  const images = (useAttachments(projectId).data ?? []).filter((a) => a.stage_id === stage.id)
  const people = (owners.get(stage.id) ?? []).map((id) => profileMap.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const prev = stage.horas_previstas
  const real = stage.horas_realizadas ?? 0
  const temHoras = stage.horas_previstas !== null || stage.horas_realizadas !== null
  const temDatas = Boolean(stage.data_inicio || stage.prazo)
  const mostraRisco = stage.risco && stage.status !== 'concluido'

  return createPortal(
    <div className="fixed inset-0 z-40 grid animate-fade-in place-items-center bg-black/50 p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={stage.nome}
        className="card max-h-[90vh] w-full max-w-3xl animate-fade-up overflow-y-auto"
        onMouseDown={(e) => e.stopPropagation()}>

        <header className="space-y-4 border-b border-slate-100 p-6 pb-5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusTag value={stage.status} />
              {stage.bloqueada && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800 dark:bg-red-950/50 dark:text-red-300"><Lock size={11} />Bloqueada</span>}
              {mostraRisco && <span className={clsx('rounded-full px-2.5 py-1 text-xs font-medium', RISCO_CLASS[stage.risco!])}>{RISCO_LABEL[stage.risco!]}</span>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {number !== undefined && <span className="font-mono text-xs text-slate-400">#{number}</span>}
              <button className="btn-ghost px-2" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
            </div>
          </div>

          <h2 className="text-2xl font-semibold leading-tight tracking-tight">{stage.nome}</h2>

          {(people.length > 0 || temDatas || temHoras) && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600 dark:text-slate-300">
              {people.length > 0 && (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {people.map((p) => <span key={p.id} className="flex items-center gap-1.5"><Avatar nome={p.nome} src={p.avatar_url} size={22} />{p.nome}</span>)}
                </span>
              )}
              {temDatas && <span className="flex items-center gap-1.5"><CalendarDays size={15} className="text-slate-400" />{formatDate(stage.data_inicio)} → {formatDate(stage.prazo)}</span>}
              {temHoras && <span className="flex items-center gap-1.5"><Clock size={15} className="text-slate-400" />{formatHours(real)}{prev !== null && <> de {formatHours(prev)}</>}</span>}
            </div>
          )}

          {prev !== null && prev > 0 && (
            <div className="space-y-1">
              <AnimatedBar value={real} max={prev} />
              <p className={clsx('text-right text-xs tabular-nums text-slate-500', real > prev && 'font-medium text-red-600')}>
                {Math.round((real / prev) * 100)}%{real > prev ? ' · acima do previsto' : ' das horas previstas'}
              </p>
            </div>
          )}
        </header>

        <div className="space-y-6 p-6">
          {stage.bloqueada && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              <p className="flex items-center gap-1.5 font-medium"><Lock size={14} />Etapa bloqueada</p>
              <p className="mt-1">{stage.bloqueio_motivo || 'Sem motivo informado.'}</p>
            </div>
          )}

          {stage.descricao?.trim()
            ? <div className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-200"><Markdown text={stage.descricao} /></div>
            : <p className="text-sm italic text-slate-400">Sem explicação ainda.</p>}

          {images.length > 0 && (
            <Section title={`Imagens (${images.length})`}>
              <Gallery items={images} canEdit={false} onDelete={() => {}} />
            </Section>
          )}

          {stage.notas?.trim() && (
            <Section title="Notas" icon={<NotebookText size={13} />}>
              <div className="rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60"><Markdown text={stage.notas} /></div>
            </Section>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
