import { Link } from 'react-router-dom'
import { CalendarDays, Clock, ExternalLink, FolderKanban, Layers, Users } from 'lucide-react'
import clsx from 'clsx'
import { Dialog } from '@/components/ui/Dialog'
import { Avatar } from '@/components/ui/Avatar'
import { formatHours } from '@/lib/utils'
import { useAllStages, useProjects } from '@/features/projects/api'
import { ESTADO_CLASS, ESTADO_COR, ESTADO_LABEL, corDoProjeto, diasUteis, estadoDo, iso, pessoasDo, textoPeriodo } from './semanas'
import type { CronogramaItem, Profile } from '@/types/database.types'

/** Visualização da tarefa para quem só lê (supervisão): sem formulário, só o que importa. */
export function VerItem({ item, devs, onClose }: { item: CronogramaItem; devs: Profile[]; onClose: () => void }) {
  const projeto = useProjects().data?.find((p) => p.id === item.project_id)
  const etapa = useAllStages().data?.find((s) => s.id === item.stage_id)
  const pessoas = pessoasDo(item).map((id) => devs.find((d) => d.id === id) ?? { id, nome: 'Usuário removido', avatar_url: null })

  const hoje = iso(new Date())
  const estado = estadoDo(item, hoje)
  const cor = ESTADO_COR[estado]
  const total = diasUteis(item.data_inicio, item.data_fim)
  const feito = item.situacao === 'concluido'
  const antes = hoje < item.data_inicio
  const depois = hoje > item.data_fim
  const passados = antes ? 0 : depois ? total : diasUteis(item.data_inicio, hoje)
  const pct = feito ? 100 : Math.round((passados / Math.max(1, total)) * 100)

  const prazo = feito ? 'Concluída'
    : antes ? `Começa em ${diasUteis(hoje, item.data_inicio) - 1} ${diasUteis(hoje, item.data_inicio) - 1 === 1 ? 'dia útil' : 'dias úteis'}`
    : depois ? `Atrasada há ${diasUteis(item.data_fim, hoje) - 1} ${diasUteis(item.data_fim, hoje) - 1 === 1 ? 'dia útil' : 'dias úteis'}`
    : (() => { const r = diasUteis(hoje, item.data_fim) - 1; return r === 0 ? 'Termina hoje' : `Faltam ${r} ${r === 1 ? 'dia útil' : 'dias úteis'}` })()

  return (
    <Dialog title="Tarefa do cronograma" onClose={onClose} wide>
      <div className="-mt-1 space-y-5">
        <div className="rounded-xl border-l-[6px] bg-slate-50 p-4 dark:bg-slate-800/60" style={{ borderColor: cor }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className={clsx('text-xl font-bold leading-snug', item.situacao === 'em_pausa' && 'line-through')}>{item.titulo}</h3>
            <span className={clsx('shrink-0 rounded-full px-3 py-1 text-xs font-semibold', ESTADO_CLASS[estado])}>{ESTADO_LABEL[estado]}</span>
          </div>
          {projeto && (
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="size-2.5 rounded-sm" style={{ background: corDoProjeto(projeto.id) }} />{projeto.nome}
              {etapa && <span className="text-slate-400">· {etapa.nome}</span>}
            </p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="font-medium">{prazo}</span>
            <span className="text-slate-500">{textoPeriodo(item.data_inicio, item.data_fim)} · {total} {total === 1 ? 'dia útil' : 'dias úteis'}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tempo da tarefa">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: cor }} />
          </div>
        </div>

        <dl className="grid gap-4 sm:grid-cols-2">
          <Fato icone={Users} rotulo={pessoas.length > 1 ? 'Pessoas' : 'Responsável'}>
            <div className="flex flex-wrap gap-2">
              {pessoas.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 dark:bg-slate-800">
                  <Avatar nome={p.nome} src={p.avatar_url} size={22} />{p.nome}
                </span>
              ))}
            </div>
          </Fato>
          <Fato icone={CalendarDays} rotulo="Período">{textoPeriodo(item.data_inicio, item.data_fim)}</Fato>
          <Fato icone={Clock} rotulo="Horas previstas">{item.horas_previstas !== null ? formatHours(item.horas_previstas) : <span className="text-slate-400">Não informadas</span>}</Fato>
          <Fato icone={FolderKanban} rotulo="Projeto">
            {projeto
              ? <Link to={`/projetos/${projeto.id}`} className="inline-flex items-center gap-1 text-brand hover:underline" onClick={onClose}>{projeto.nome}<ExternalLink size={13} /></Link>
              : <span className="text-slate-400">Sem projeto</span>}
          </Fato>
          {etapa && <Fato icone={Layers} rotulo="Etapa">{etapa.nome}</Fato>}
        </dl>

        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Detalhes</p>
          {item.descricao
            ? <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/60">{item.descricao}</p>
            : <p className="text-sm text-slate-400">Sem detalhes.</p>}
        </div>

        <div className="flex justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </Dialog>
  )
}

function Fato({ icone: Icone, rotulo, children }: { icone: typeof Users; rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800"><Icone size={16} /></span>
      <div className="min-w-0 text-sm">
        <dt className="text-xs text-slate-500">{rotulo}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
    </div>
  )
}
