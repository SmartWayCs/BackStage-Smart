import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertOctagon, ArrowLeft, CalendarClock, FolderKanban, History, MessageSquare, Paperclip, Send, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { PriorityBadge } from '@/components/ui/PriorityBadge'
import { PEDIDO_AFETADOS_LABEL, PEDIDO_FECHADO, PEDIDO_STATUS_CLASS, PEDIDO_STATUS_LABEL, PEDIDO_TIPO_LABEL } from '@/lib/constants'
import { toast } from '@/lib/toast'
import { formatDate, formatDateTime, isOverdue } from '@/lib/utils'
import { usePermissions } from '@/hooks/usePermissions'
import { useProfileMap } from '@/hooks/useProfileMap'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProjects } from '@/features/projects/api'
import { Gallery } from '@/features/project-detail/Gallery'
import { FileDrop } from './FileDrop'
import { RequestActions } from './RequestActions'
import { useRequest, useRequestAttachments, useRequestComments, useRequestEvents, useRequestMutations } from './api'
import type { PedidoEvento, PedidoStatus, Profile } from '@/types/database.types'

function Dado({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  )
}

/** Texto de uma linha do histórico. */
function eventoTexto(e: PedidoEvento) {
  const d = (e.detalhes ?? {}) as Record<string, string | null>
  switch (e.acao) {
    case 'aberto': return 'abriu o pedido'
    case 'editado': return 'editou os dados do pedido'
    case 'confirmado': return 'confirmou que o pedido foi resolvido'
    case 'prazo': return `alterou o prazo para ${formatDate(d.prazo)}${d.hora ? ` às ${String(d.hora).slice(0, 5)}` : ''}`
    case 'status': return `mudou de ${PEDIDO_STATUS_LABEL[d.de as PedidoStatus] ?? d.de} para ${PEDIDO_STATUS_LABEL[d.para as PedidoStatus] ?? d.para}`
    default: return e.acao
  }
}

/** Tela do pedido: dados, imagens e vídeos, conversa entre quem pediu e a TI, e histórico. */
export function RequestPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const { isAdmin: canEdit } = usePermissions()
  const profiles = useProfileMap()
  const projects = useProjects().data ?? []
  const q = useRequest(id)
  const comments = useRequestComments(id).data ?? []
  const files = useRequestAttachments(id).data ?? []
  const events = useRequestEvents(id).data ?? []
  const { comment, removeComment, upload, removeFile } = useRequestMutations(profile?.id)
  const [texto, setTexto] = useState('')
  const [novos, setNovos] = useState<File[]>([])
  const [aba, setAba] = useState<'conversa' | 'historico'>('conversa')

  if (q.isLoading) return <div className="space-y-4"><div className="skeleton h-40" /><div className="skeleton h-64" /></div>
  if (q.error) return <p className="text-sm text-red-600">Erro ao carregar o pedido: {(q.error as Error).message}</p>
  const p = q.data
  if (!p) return <p className="text-sm">Pedido não encontrado. <Link className="text-brand hover:underline" to="/pedidos">Voltar aos pedidos</Link></p>

  const own = p.solicitante_id === profile?.id
  const pode = (canEdit || own) && !PEDIDO_FECHADO.includes(p.status) // conversar e anexar
  const nome = (uid: string | null) => (uid ? profiles.get(uid)?.nome : undefined) ?? 'alguém'
  const sis = p.sistema_id ? projects.find((x) => x.id === p.sistema_id)?.nome ?? 'Projeto removido' : p.sistema_outro
  const atrasado = isOverdue(p.prazo, p.status !== 'aprovado', p.prazo_hora)
  const doPedido = files.filter((f) => !f.comment_id)
  const daMensagem = (cid: string) => files.filter((f) => f.comment_id === cid)
  const podeApagar = (f: { enviado_por: string | null }) => canEdit || f.enviado_por === profile?.id

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!texto.trim() && !novos.length) return
    // quem abriu respondendo um "Aguardando informação" devolve o pedido para a TI
    const status = own && p!.status === 'aguardando_info' ? 'em_analise' as const : undefined
    comment.mutate({ id, conteudo: texto.trim(), files: novos, status }, {
      onSuccess: () => { setTexto(''); setNovos([]) },
      onError: (err) => toast((err as Error).message),
    })
  }

  return (
    <section className="space-y-6">
      <Link to="/pedidos" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-brand"><ArrowLeft size={14} />Pedidos</Link>

      <header className="card space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-slate-500">#{p.numero}</span>
          <span className={clsx('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium', PEDIDO_STATUS_CLASS[p.status])}>{PEDIDO_STATUS_LABEL[p.status]}</span>
          <PriorityBadge value={p.urgencia} />
          {p.tipo && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{PEDIDO_TIPO_LABEL[p.tipo]}</span>}
          {p.para_trabalho && <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300"><AlertOctagon size={12} />Parando o trabalho</span>}
          <span className="ml-auto text-xs text-slate-500">Aberto em {formatDateTime(p.created_at)}</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{p.titulo}</h1>

        {p.status === 'aguardando_info' && (
          <p className="rounded-lg bg-orange-50 p-3 text-sm text-orange-900 dark:bg-orange-950/30 dark:text-orange-200">
            {own ? 'A TI precisa de mais informação. Responda na conversa abaixo: ao enviar, o pedido volta para análise.' : 'Esperando a resposta de quem abriu o pedido.'}
          </p>
        )}
        {p.status === 'resolvido' && (
          <p className="rounded-lg bg-teal-50 p-3 text-sm text-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
            Resolvido{p.decidido_por ? ` por ${nome(p.decidido_por)}` : ''}{p.resolvido_em ? ` em ${formatDateTime(p.resolvido_em)}` : ''}.
            {p.confirmado_em ? ` Confirmado por quem pediu em ${formatDateTime(p.confirmado_em)}.` : own ? ' Confira e confirme a solução, ou diga que não resolveu.' : ' Aguardando a confirmação de quem pediu.'}
          </p>
        )}

        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Dado label="Pedido por">{nome(p.solicitante_id)}{p.setor && <span className="text-slate-500"> · {p.setor}</span>}</Dado>
          <Dado label="Sistema">{sis ?? '—'}</Dado>
          <Dado label="Quem é afetado">{p.afetados ? PEDIDO_AFETADOS_LABEL[p.afetados] : '—'}</Dado>
          <Dado label="Precisa até">{formatDate(p.data_desejada)}</Dado>
          <Dado label="Prazo da TI">
            {p.prazo
              ? <span className={clsx('inline-flex items-center gap-1 font-medium', atrasado && 'text-red-600 dark:text-red-400')}><CalendarClock size={13} />{formatDate(p.prazo)}{p.prazo_hora && ` às ${p.prazo_hora.slice(0, 5)}`}{atrasado && ' (vencido)'}</span>
              : 'Ainda não definido'}
          </Dado>
          {p.inicio && <Dado label="Início">{formatDate(p.inicio)}</Dado>}
          {p.responsavel_id && <Dado label="Responsável na TI">{nome(p.responsavel_id)}</Dado>}
          {p.project_id && <Dado label={p.stage_id ? 'Etapa' : 'Projeto'}><Link to={p.stage_id ? `/projetos/${p.project_id}?etapa=${p.stage_id}` : `/projetos/${p.project_id}`} className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><FolderKanban size={13} />{p.stage_id ? `Abrir a etapa em ${projects.find((x) => x.id === p.project_id)?.nome ?? 'projeto'}` : 'Abrir o projeto'}</Link></Dado>}
        </dl>

        {p.descricao && <div><h2 className="mb-1 text-sm font-semibold">Motivo e detalhes</h2><p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{p.descricao}</p></div>}
        {p.passos && <div><h2 className="mb-1 text-sm font-semibold">Como acontece</h2><p className="whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{p.passos}</p></div>}
        {p.resposta && (
          <p className={clsx('rounded-lg p-3 text-sm', p.status === 'recusado' ? 'bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-200' : 'bg-slate-50 dark:bg-slate-800/60')}>
            <strong>Resposta da TI{p.decidido_por ? ` (${nome(p.decidido_por)})` : ''}:</strong> {p.resposta}
          </p>
        )}

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <RequestActions pedido={p} onDeleted={() => navigate('/pedidos')} />
        </div>
      </header>

      <section className="card space-y-3 p-6" aria-label="Imagens e vídeos">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 font-semibold"><Paperclip size={16} />Imagens e vídeos <span className="text-sm font-normal text-slate-500">{files.length}</span></h2>
        </div>
        <Gallery items={doPedido} canEdit={podeApagar} onDelete={(a) => removeFile.mutate(a, { onError: (err) => toast((err as Error).message) })}
          empty={files.length ? '' : 'Nenhuma imagem ou vídeo ainda.'} />
        {pode && (
          <FileDrop files={[]} onChange={(fs) => fs.forEach((file) => upload.mutate({ id, file }, { onError: (err) => toast(`“${file.name}”: ${(err as Error).message}`) }))} />
        )}
        {upload.isPending && <p className="text-xs text-slate-500">Enviando arquivos…</p>}
      </section>

      <section className="card p-4 sm:p-6">
        <div className="mb-4 flex gap-1" role="tablist">
          {([['conversa', MessageSquare, `Conversa (${comments.length})`], ['historico', History, 'Histórico']] as const).map(([v, Icon, l]) => (
            <button key={v} role="tab" aria-selected={aba === v} onClick={() => setAba(v)}
              className={clsx('btn rounded-lg px-3 py-1.5', aba === v ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800')}>
              <Icon size={14} />{l}
            </button>
          ))}
        </div>

        {aba === 'conversa' && (
          <div className="space-y-4">
            {!comments.length && <p className="text-sm text-slate-500">Nenhuma mensagem ainda.</p>}
            <ol className="space-y-3">
              {comments.map((c) => {
                const autor: Profile | undefined = c.autor_id ? profiles.get(c.autor_id) : undefined
                const mine = c.autor_id === profile?.id
                const daTi = autor?.role === 'ti' || autor?.role === 'admin'
                return (
                  <li key={c.id} className={clsx('group max-w-2xl rounded-xl p-3', mine ? 'ml-auto bg-brand/10' : 'bg-slate-50 dark:bg-slate-800/60')}>
                    <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                      <strong className="text-slate-700 dark:text-slate-200">{autor?.nome ?? 'alguém'}</strong>
                      {daTi && <span className="rounded bg-slate-200 px-1 text-[10px] font-semibold uppercase dark:bg-slate-700">TI</span>}
                      <span>{formatDateTime(c.created_at)}</span>
                      {(mine || profile?.role === 'ti') && (
                        <button className="ml-auto text-slate-400 opacity-0 transition hover:text-red-600 group-hover:opacity-100 [@media(hover:none)]:opacity-100" aria-label="Apagar mensagem"
                          onClick={() => { if (window.confirm('Apagar esta mensagem? Os anexos dela continuam no pedido.')) removeComment.mutate({ id, commentId: c.id }) }}><Trash2 size={13} /></button>
                      )}
                    </div>
                    {c.conteudo && <p className="whitespace-pre-wrap text-sm">{c.conteudo}</p>}
                    {daMensagem(c.id).length > 0 && (
                      <div className="mt-2"><Gallery compact items={daMensagem(c.id)} canEdit={podeApagar} empty="" onDelete={(a) => removeFile.mutate(a)} /></div>
                    )}
                  </li>
                )
              })}
            </ol>

            {pode ? (
              <form onSubmit={enviar} className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <textarea className="input" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)}
                  placeholder={own && p.status === 'aguardando_info' ? 'Responda o que a TI perguntou…' : 'Escreva uma mensagem…'}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(e) }} />
                <FileDrop compact files={novos} onChange={setNovos} />
                <div className="flex justify-end">
                  <button className="btn-primary" disabled={comment.isPending || (!texto.trim() && !novos.length)}><Send size={14} />{comment.isPending ? 'Enviando…' : 'Enviar'}</button>
                </div>
              </form>
            ) : (
              <p className="border-t border-slate-100 pt-4 text-sm text-slate-500 dark:border-slate-800">
                {PEDIDO_FECHADO.includes(p.status) ? 'Pedido encerrado: a conversa está fechada.' : 'Só quem abriu o pedido e a TI participam da conversa.'}
              </p>
            )}
          </div>
        )}

        {aba === 'historico' && (
          <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-slate-700">
            {events.map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[25px] top-1.5 size-2.5 rounded-full bg-brand ring-4 ring-white dark:ring-slate-900" />
                <p className="text-sm"><strong>{nome(e.usuario_id)}</strong> {eventoTexto(e)}</p>
                {e.acao === 'status' && (e.detalhes as Record<string, string | null>)?.resposta && ['aprovado', 'recusado'].includes(String((e.detalhes as Record<string, string>).para)) && (
                  <p className="text-xs text-slate-500">“{(e.detalhes as Record<string, string>).resposta}”</p>
                )}
                <p className="text-xs text-slate-500">{formatDateTime(e.created_at)}</p>
              </li>
            ))}
            {!events.length && <li className="text-sm text-slate-500">Sem registros.</li>}
          </ol>
        )}
      </section>
    </section>
  )
}
