import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, CalendarClock, CheckCheck, CheckCircle2, FolderKanban, Layers, MessageCircleQuestion, Pencil, RotateCcw, Search, Trash2, Wrench, XCircle } from 'lucide-react'
import clsx from 'clsx'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/lib/toast'
import { nowHM, todayISO } from '@/lib/utils'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProfiles, useProjects } from '@/features/projects/api'
import { FileDrop } from './FileDrop'
import { RequestDialog } from './RequestDialog'
import { useRequestMutations } from './api'
import type { PedidoRow, PedidoStatus } from '@/types/database.types'

const erro = (e: unknown) => toast((e as Error).message)

/** Aprovar com início, prazo e responsável, rever essas datas ou recusar, com uma resposta para quem pediu. */
function DecisionDialog({ pedido, decisao, onClose }: { pedido: PedidoRow; decisao: 'aprovado' | 'recusado'; onClose: () => void }) {
  const { profile } = useAuth()
  const { update } = useRequestMutations(profile?.id)
  const equipe = (useProfiles().data ?? []).filter((u) => u.role === 'ti')
  const [resposta, setResposta] = useState(pedido.resposta ?? '')
  const [inicio, setInicio] = useState(pedido.inicio ?? todayISO())
  const [prazo, setPrazo] = useState(pedido.prazo ?? pedido.data_desejada ?? '')
  const [hora, setHora] = useState(pedido.prazo_hora?.slice(0, 5) ?? '')
  const [responsavel, setResponsavel] = useState(pedido.responsavel_id ?? profile?.id ?? '')
  const recusar = decisao === 'recusado'
  const aprovado = pedido.status === 'aprovado'
  const datasInvertidas = !recusar && !!inicio && !!prazo && inicio > prazo
  function submit(e: FormEvent) {
    e.preventDefault()
    if (datasInvertidas) return
    update.mutate({
      id: pedido.id,
      patch: recusar
        ? { status: decisao, resposta: resposta.trim() || null, prazo: null, prazo_hora: null, inicio: null, responsavel_id: null }
        : { status: decisao, resposta: resposta.trim() || null, prazo, prazo_hora: hora || null, inicio: inicio || null, responsavel_id: responsavel || null },
    }, { onSuccess: onClose, onError: erro })
  }
  return (
    <Dialog title={recusar ? 'Recusar pedido' : aprovado ? 'Prazo do pedido' : 'Aprovar pedido'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm"><strong>#{pedido.numero} · {pedido.titulo}</strong></p>
        {!recusar && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm"><span>Quando vamos começar *</span>
              <input className="input" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
            <label className="block space-y-1 text-sm"><span>Prazo para resolver *</span>
              <input className="input" type="date" required autoFocus min={todayISO()} value={prazo} onChange={(e) => setPrazo(e.target.value)} /></label>
            <label className="block space-y-1 text-sm"><span>Horário (opcional)</span>
              <input className="input" type="time" min={prazo === todayISO() ? nowHM() : undefined} value={hora} onChange={(e) => setHora(e.target.value)} /></label>
            <label className="block space-y-1 text-sm"><span>Responsável *</span>
              <select className="input" required value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
                <option value="" disabled>Quem vai fazer</option>
                {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </select></label>
            {datasInvertidas && <p className="text-xs text-red-600 sm:col-span-2">O início não pode ser depois do prazo.</p>}
            <p className="text-xs text-slate-500 sm:col-span-2">Quando o pedido virar etapa, ela já entra no Cronograma com essas datas e esse responsável.</p>
          </div>
        )}
        <label className="block space-y-1 text-sm"><span>{recusar ? 'Motivo da recusa *' : 'Resposta para quem pediu (opcional)'}</span>
          <textarea className="input" rows={4} autoFocus={recusar} required={recusar} value={resposta} onChange={(e) => setResposta(e.target.value)}
            placeholder={recusar ? 'Explique por que não será feito agora.' : 'Ex.: Entra no próximo trimestre.'} /></label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className={clsx('btn', recusar ? 'bg-red-600 text-white hover:bg-red-700' : 'btn-primary')} disabled={update.isPending || (recusar ? !resposta.trim() : !prazo || !inicio || !responsavel || datasInvertidas)}>
            {recusar ? 'Recusar pedido' : aprovado ? 'Salvar' : 'Aprovar pedido'}</button>
        </div>
      </form>
    </Dialog>
  )
}

type Mensagem = { titulo: string; label: string; placeholder: string; botao: string; status: PedidoStatus; obrigatorio: boolean }

const MENSAGENS = {
  info: { titulo: 'Pedir mais informação', label: 'O que você precisa saber? *', placeholder: 'Ex.: Mande um print da tela com o erro e o horário em que aconteceu.', botao: 'Pedir informação', status: 'aguardando_info', obrigatorio: true },
  resolver: { titulo: 'Marcar como resolvido', label: 'O que foi feito (opcional)', placeholder: 'Ex.: Corrigido o filtro do relatório; já está no ar.', botao: 'Marcar resolvido', status: 'resolvido', obrigatorio: false },
  naoResolveu: { titulo: 'Não resolveu', label: 'O que ainda não está certo? *', placeholder: 'Explique o que continua acontecendo. Se puder, mande um print ou vídeo.', botao: 'Reabrir pedido', status: 'em_analise', obrigatorio: true },
} satisfies Record<string, Mensagem>

/** Mensagem na conversa que também muda a situação do pedido (pedir informação, resolver, reabrir). */
function MessageDialog({ pedido, m, onClose }: { pedido: PedidoRow; m: Mensagem; onClose: () => void }) {
  const { profile } = useAuth()
  const { comment, update } = useRequestMutations(profile?.id)
  const [texto, setTexto] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const busy = comment.isPending || update.isPending
  function submit(e: FormEvent) {
    e.preventDefault()
    if (texto.trim() || files.length) comment.mutate({ id: pedido.id, conteudo: texto.trim(), files, status: m.status }, { onSuccess: onClose, onError: erro })
    else update.mutate({ id: pedido.id, patch: { status: m.status } }, { onSuccess: onClose, onError: erro })
  }
  return (
    <Dialog title={m.titulo} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm"><strong>#{pedido.numero} · {pedido.titulo}</strong></p>
        <label className="block space-y-1 text-sm"><span>{m.label}</span>
          <textarea className="input" rows={4} autoFocus required={m.obrigatorio} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={m.placeholder} /></label>
        <FileDrop compact files={files} onChange={setFiles} />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy || (m.obrigatorio && !texto.trim())}>{busy ? 'Enviando…' : m.botao}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Pedido aprovado entra como etapa de um projeto que já existe (o prazo do pedido vira o prazo da etapa). */
function StageDialog({ pedido, onClose }: { pedido: PedidoRow; onClose: () => void }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { toStage } = useRequestMutations(profile?.id)
  const projects = useProjects().data ?? []
  const [projectId, setProjectId] = useState(pedido.sistema_id ?? '')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!projectId) return
    toStage.mutate({ id: pedido.id, projectId }, {
      onSuccess: (stageId) => { onClose(); navigate(`/projetos/${projectId}?etapa=${stageId}`) },
      onError: erro,
    })
  }
  return (
    <Dialog title="Virar etapa de um projeto" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm"><strong>#{pedido.numero} · {pedido.titulo}</strong></p>
        <label className="block space-y-1 text-sm"><span>Em qual projeto? *</span>
          <select className="input" required autoFocus value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="" disabled>Selecione o projeto</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select></label>
        <p className="text-xs text-slate-500">A etapa entra em Planejamento, com o nome, os detalhes, o início, o prazo e o responsável do pedido, e aparece no Cronograma. O pedido fica como “Foi para projeto” e aponta para a etapa.</p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={toStage.isPending || !projectId}>{toStage.isPending ? 'Criando…' : 'Criar etapa'}</button>
        </div>
      </form>
    </Dialog>
  )
}

type Aberto = { kind: 'stage' } | { kind: 'edit' } | { kind: 'decide'; d: 'aprovado' | 'recusado' } | { kind: 'msg'; m: Mensagem } | null

/**
 * Botões do pedido conforme a situação e quem está vendo.
 * TI/admin: analisar, pedir informação, aprovar, recusar, resolver, virar projeto, reabrir, excluir.
 * Quem abriu: editar, cancelar, confirmar a solução ou dizer que não resolveu.
 */
export function RequestActions({ pedido: p, onDeleted }: { pedido: PedidoRow; onDeleted?: () => void }) {
  const { profile } = useAuth()
  const { isAdmin: canEdit } = usePermissions()
  const navigate = useNavigate()
  const { update, remove, toProject } = useRequestMutations(profile?.id)
  const [open, setOpen] = useState<Aberto>(null)

  const own = p.solicitante_id === profile?.id
  const s = p.status
  const ti = canEdit
  const setStatus = (status: PedidoStatus) => update.mutate({ id: p.id, patch: { status } }, { onError: erro })
  const btn = 'btn-ghost rounded-lg border border-slate-200 dark:border-slate-700'

  const buttons = [
    ti && s === 'novo' && <button key="an" className={btn} onClick={() => setStatus('em_analise')}><Search size={14} />Analisar</button>,
    ti && (s === 'novo' || s === 'em_analise') && <button key="info" className={btn} onClick={() => setOpen({ kind: 'msg', m: MENSAGENS.info })}><MessageCircleQuestion size={14} />Pedir informação</button>,
    ti && ['novo', 'em_analise', 'aguardando_info'].includes(s) && <button key="ap" className={btn} onClick={() => setOpen({ kind: 'decide', d: 'aprovado' })}><CheckCircle2 size={14} />Aprovar</button>,
    ti && ['novo', 'em_analise', 'aguardando_info'].includes(s) && <button key="rec" className="btn-ghost rounded-lg border border-red-200 text-red-700 dark:border-red-900 dark:text-red-400" onClick={() => setOpen({ kind: 'decide', d: 'recusado' })}><XCircle size={14} />Recusar</button>,
    ti && s === 'aprovado' && <button key="pz" className={btn} onClick={() => setOpen({ kind: 'decide', d: 'aprovado' })}><CalendarClock size={14} />{p.prazo ? 'Alterar prazo' : 'Definir prazo'}</button>,
    ti && s === 'aprovado' && p.prazo && <button key="proj" className="btn-primary rounded-lg" disabled={toProject.isPending}
      onClick={() => { if (window.confirm(`Transformar “${p.titulo}” em projeto?`)) toProject.mutate(p.id, { onSuccess: (id) => navigate(`/projetos/${id}`), onError: erro }) }}><FolderKanban size={14} />Virar projeto</button>,
    ti && s === 'aprovado' && p.prazo && <button key="etapa" className={btn} onClick={() => setOpen({ kind: 'stage' })}><Layers size={14} />Virar etapa</button>,
    ti && ['novo', 'em_analise', 'aguardando_info', 'aprovado'].includes(s) && <button key="res" className="btn-ghost rounded-lg border border-teal-200 text-teal-700 dark:border-teal-900 dark:text-teal-300" onClick={() => setOpen({ kind: 'msg', m: MENSAGENS.resolver })}><Wrench size={14} />Resolvido</button>,
    ti && ['recusado', 'cancelado', 'resolvido'].includes(s) && !(own && s === 'resolvido') && <button key="reab" className={btn} onClick={() => setStatus('em_analise')}><RotateCcw size={14} />Reabrir</button>,
    own && s === 'resolvido' && !p.confirmado_em && <button key="conf" className="btn-primary rounded-lg" onClick={() => update.mutate({ id: p.id, patch: { confirmado_em: new Date().toISOString() } }, { onError: erro })}><CheckCheck size={14} />Confirmar solução</button>,
    own && s === 'resolvido' && <button key="nao" className={btn} onClick={() => setOpen({ kind: 'msg', m: MENSAGENS.naoResolveu })}><RotateCcw size={14} />Não resolveu</button>,
    own && (s === 'novo' || s === 'aguardando_info') && <button key="ed" className="btn-ghost rounded-lg" onClick={() => setOpen({ kind: 'edit' })}><Pencil size={14} />Editar</button>,
    own && ['novo', 'em_analise', 'aguardando_info'].includes(s) && <button key="canc" className="btn-ghost rounded-lg text-slate-500"
      onClick={() => { if (window.confirm(`Cancelar o pedido #${p.numero}? A TI deixa de trabalhar nele.`)) setStatus('cancelado') }}><Ban size={14} />Cancelar pedido</button>,
    (ti || (own && s === 'novo')) && <button key="del" className="btn-ghost ml-auto rounded-lg text-slate-400 hover:text-red-600" aria-label="Excluir pedido"
      onClick={() => { if (window.confirm(`Excluir o pedido #${p.numero} “${p.titulo}”? Conversa e anexos também serão apagados.`)) remove.mutate(p.id, { onSuccess: onDeleted, onError: erro }) }}><Trash2 size={14} /></button>,
  ].filter(Boolean)

  if (!buttons.length) return null
  return (
    <>
      <div className="flex flex-wrap gap-2">{buttons}</div>
      {open?.kind === 'stage' && <StageDialog pedido={p} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <RequestDialog pedido={p} onClose={() => setOpen(null)} />}
      {open?.kind === 'decide' && <DecisionDialog pedido={p} decisao={open.d} onClose={() => setOpen(null)} />}
      {open?.kind === 'msg' && <MessageDialog pedido={p} m={open.m} onClose={() => setOpen(null)} />}
    </>
  )
}
