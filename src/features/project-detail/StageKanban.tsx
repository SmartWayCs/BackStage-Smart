import { useMemo, useRef, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, TouchSensor, closestCorners, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CalendarDays, Clock, ImageIcon, Lock, Pencil } from 'lucide-react'
import clsx from 'clsx'
import { AvatarStack } from '@/components/ui/AvatarStack'
import { ETAPA_STATUS_DOT, ETAPA_STATUS_LABEL, ETAPA_STATUS_ORDER, RISCO_CLASS, RISCO_LABEL } from '@/lib/constants'
import { formatDate, formatHours, positionBetween } from '@/lib/utils'
import type { EtapaStatus, Profile, Stage } from '@/types/database.types'

interface Props {
  stages: Stage[] // já na ordem da posição
  canEdit: boolean
  people: (id: string) => Profile[]
  images: (id: string) => number
  onOpen: (id: string) => void
  onEdit: (id: string) => void
  onChange: (id: string, patch: Partial<Pick<Stage, 'status' | 'posicao'>>) => void
}

const COL = 'col:'

function KanbanCard({ s, number, people, imgs, canEdit, onEdit }: { s: Stage; number: number; people: Profile[]; imgs: number; canEdit: boolean; onEdit?: () => void }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-snug">{s.nome}</h3>
        <span className="flex shrink-0 items-center font-mono text-[11px] text-slate-400">
          #{number}
          {canEdit && onEdit && (
            <button type="button" className="btn-ghost ml-0.5 p-1 text-slate-500 hover:text-brand" aria-label={`Editar etapa ${s.nome}`} title="Editar etapa"
              onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onEdit() }}><Pencil size={13} /></button>
          )}
        </span>
      </div>
      {(s.bloqueada || (s.risco && s.status !== 'concluido')) && (
        <div className="flex flex-wrap gap-1.5">
          {s.bloqueada && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950/50 dark:text-red-300"><Lock size={11} />Bloqueada</span>}
          {s.risco && s.status !== 'concluido' && <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', RISCO_CLASS[s.risco])}>{RISCO_LABEL[s.risco]}</span>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        {(s.horas_previstas !== null || s.horas_realizadas !== null) && <span className="flex items-center gap-1"><Clock size={12} />{s.horas_realizadas ?? 0} / {formatHours(s.horas_previstas)}</span>}
        {(s.data_inicio || s.prazo) && <span className="flex items-center gap-1"><CalendarDays size={12} />{formatDate(s.data_inicio)} → {formatDate(s.prazo)}</span>}
        {imgs > 0 && <span className="flex items-center gap-1"><ImageIcon size={12} />{imgs}</span>}
      </div>
      {people.length > 0 && <div className="text-xs"><AvatarStack people={people} /></div>}
    </>
  )
}

function SortableCard({ s, disabled, children, onOpen }: { s: Stage; disabled: boolean; children: React.ReactNode; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: s.id, disabled })
  return (
    <article ref={setNodeRef} {...attributes} {...listeners} role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter') onOpen() }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={clsx('card item-hover touch-manipulation space-y-2 p-3 text-sm', disabled ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing', isDragging && 'opacity-40')}>
      {children}
    </article>
  )
}

function Column({ status, count, children }: { status: EtapaStatus; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: COL + status })
  return (
    <section className="flex w-72 shrink-0 flex-col rounded-xl bg-slate-100 dark:bg-slate-900/60" aria-label={ETAPA_STATUS_LABEL[status]}>
      <h2 className="flex items-center gap-2 p-3 text-sm font-semibold">
        <span className={clsx('size-2.5 rounded-full', ETAPA_STATUS_DOT[status])} />{ETAPA_STATUS_LABEL[status]}
        <span className="ml-auto rounded bg-slate-200 px-1.5 text-xs font-normal dark:bg-slate-800">{count}</span>
      </h2>
      <div ref={setNodeRef} className={clsx('min-h-40 flex-1 space-y-2 rounded-b-xl p-2 pt-0 transition-colors', isOver && 'bg-brand/10')}>{children}</div>
    </section>
  )
}

/** Quadro estilo Trello das etapas de um projeto: uma coluna por status.
 *  Arrastar para outra coluna muda o status; dentro da coluna, muda a ordem. */
export function StageKanban({ stages, canEdit, people, images, onOpen, onEdit, onChange }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const justDragged = useRef(false)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
  const byStatus = useMemo(() => {
    const m = new Map<EtapaStatus, Stage[]>(ETAPA_STATUS_ORDER.map((st) => [st, []]))
    for (const s of stages) m.get(s.status)?.push(s)
    return m
  }, [stages])
  const number = (id: string) => stages.findIndex((s) => s.id === id) + 1

  function onDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null)
    justDragged.current = true
    setTimeout(() => { justDragged.current = false }, 200)
    if (!over || active.id === over.id) return
    const stage = stages.find((s) => s.id === active.id)
    if (!stage) return
    const overId = String(over.id)
    const overStage = stages.find((s) => s.id === overId)
    const status = overStage ? overStage.status : (overId.replace(COL, '') as EtapaStatus)
    if (!ETAPA_STATUS_ORDER.includes(status)) return

    // a coluna de destino sem o card arrastado; acha onde ele entra
    const col = (byStatus.get(status) ?? []).filter((s) => s.id !== stage.id)
    let at = col.length // soltou no espaço vazio da coluna: vai para o fim
    if (overStage) {
      at = col.findIndex((s) => s.id === overStage.id)
      // na mesma coluna, descendo: entra depois do card de baixo
      const same = stage.status === status
      if (same && number(stage.id) < number(overStage.id)) at += 1
    }
    const posicao = positionBetween(col[at - 1]?.posicao, col[at]?.posicao)
    const patch: Partial<Pick<Stage, 'status' | 'posicao'>> = { posicao }
    if (stage.status !== status) patch.status = status
    onChange(stage.id, patch)
  }

  const active = stages.find((s) => s.id === activeId)
  const open = (id: string) => { if (!justDragged.current) onOpen(id) }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={(e) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd}
      onDragCancel={() => { setActiveId(null); justDragged.current = true; setTimeout(() => { justDragged.current = false }, 200) }}>
      <div className="flex items-start gap-3 overflow-x-auto pb-4">
        {ETAPA_STATUS_ORDER.map((st) => {
          const items = byStatus.get(st) ?? []
          return (
            <Column key={st} status={st} count={items.length}>
              <SortableContext items={items.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                {items.map((s) => (
                  <SortableCard key={s.id} s={s} disabled={!canEdit} onOpen={() => open(s.id)}>
                    <KanbanCard s={s} number={number(s.id)} people={people(s.id)} imgs={images(s.id)} canEdit={canEdit} onEdit={() => onEdit(s.id)} />
                  </SortableCard>
                ))}
              </SortableContext>
              {!items.length && <p className="p-3 text-center text-xs text-slate-400">{canEdit ? 'Arraste uma etapa para cá' : 'Nenhuma etapa'}</p>}
            </Column>
          )
        })}
      </div>
      <DragOverlay>
        {active && (
          <div className="card rotate-2 scale-105 space-y-2 p-3 text-sm shadow-2xl">
            <KanbanCard s={active} number={number(active.id)} people={people(active.id)} imgs={images(active.id)} canEdit={false} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
