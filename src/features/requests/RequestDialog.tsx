import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { Dialog } from '@/components/ui/Dialog'
import { PEDIDO_AFETADOS, PEDIDO_AFETADOS_LABEL, PEDIDO_TIPOS, PEDIDO_TIPO_LABEL, PRIORITY_LABEL } from '@/lib/constants'
import { toast } from '@/lib/toast'
import { todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProjects } from '@/features/projects/api'
import { FileDrop } from './FileDrop'
import { useRequestMutations, type PedidoForm } from './api'
import type { PedidoAfetados, PedidoRow, PedidoTipo, PedidoUrgencia } from '@/types/database.types'

const URGENCIAS: PedidoUrgencia[] = ['baixa', 'media', 'alta', 'urgente']
const OUTRO = '__outro'
const SETOR_KEY = 'pedido-setor' // lembra o último setor usado neste navegador

function lastSetor() {
  try { return localStorage.getItem(SETOR_KEY) ?? '' } catch { return '' }
}

/** Abrir pedido (com anexos) ou editar os dados enquanto ele está Novo ou Aguardando informação. */
export function RequestDialog({ pedido, onClose }: { pedido?: PedidoRow; onClose: () => void }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { create, update } = useRequestMutations(profile?.id)
  const projects = useProjects().data ?? []

  const [titulo, setTitulo] = useState(pedido?.titulo ?? '')
  const [tipo, setTipo] = useState<PedidoTipo | ''>(pedido?.tipo ?? '')
  const [sistema, setSistema] = useState(pedido?.sistema_id ?? (pedido?.sistema_outro ? OUTRO : ''))
  const [sistemaOutro, setSistemaOutro] = useState(pedido?.sistema_outro ?? '')
  const [setor, setSetor] = useState(pedido?.setor ?? (pedido ? '' : lastSetor()))
  const [urgencia, setUrgencia] = useState<PedidoUrgencia | ''>(pedido?.urgencia ?? '') // sem padrão: a escolha é de quem abre
  const [paraTrabalho, setParaTrabalho] = useState(pedido?.para_trabalho ?? false)
  const [afetados, setAfetados] = useState<PedidoAfetados | ''>(pedido?.afetados ?? '')
  const [dataDesejada, setDataDesejada] = useState(pedido?.data_desejada ?? '')
  const [descricao, setDescricao] = useState(pedido?.descricao ?? '')
  const [passos, setPassos] = useState(pedido?.passos ?? '')
  const [files, setFiles] = useState<File[]>([])
  const busy = create.isPending || update.isPending
  const ok = titulo.trim() && tipo && urgencia && (sistema !== OUTRO || sistemaOutro.trim())

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!ok) return
    const form: PedidoForm = {
      titulo: titulo.trim(), urgencia: urgencia as PedidoUrgencia, tipo: tipo as PedidoTipo,
      setor: setor.trim() || null, descricao: descricao.trim() || null,
      sistema_id: sistema && sistema !== OUTRO ? sistema : null,
      sistema_outro: sistema === OUTRO ? sistemaOutro.trim() : null,
      para_trabalho: paraTrabalho, afetados: afetados || null, data_desejada: dataDesejada || null,
      passos: tipo === 'erro' ? passos.trim() || null : null,
    }
    try { if (form.setor) localStorage.setItem(SETOR_KEY, form.setor) } catch { /* ignore */ }
    if (pedido) {
      update.mutate({ id: pedido.id, patch: form }, { onSuccess: onClose })
      return
    }
    create.mutate({ form, files }, {
      onSuccess: ({ id, falhas }) => {
        if (falhas) toast(`Pedido aberto, mas ${falhas} arquivo(s) não foram enviados. Tente anexar de novo na tela do pedido.`)
        onClose()
        navigate(`/pedidos/${id}`)
      },
    })
  }

  const label = 'block space-y-1 text-sm'
  return (
    <Dialog title={pedido ? `Editar pedido #${pedido.numero}` : 'Novo pedido à TI'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <label className={label}><span>O que você precisa? *</span>
          <input className="input" required autoFocus maxLength={140} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Relatório de produção em tempo real" /></label>

        <fieldset className="space-y-1.5">
          <legend className="text-sm">Tipo *</legend>
          <div className="flex flex-wrap gap-1.5">
            {PEDIDO_TIPOS.map((t) => (
              <button key={t} type="button" onClick={() => setTipo(t)} aria-pressed={tipo === t}
                className={clsx('btn rounded-full border px-3 py-1.5', tipo === t ? 'border-brand bg-brand text-white' : 'border-slate-200 text-slate-600 hover:border-brand dark:border-slate-700 dark:text-slate-300')}>
                {PEDIDO_TIPO_LABEL[t]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}><span>Sistema afetado</span>
            <select className="input" value={sistema} onChange={(e) => setSistema(e.target.value)}>
              <option value="">Nenhum / não sei</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value={OUTRO}>Outro…</option>
            </select></label>
          <label className={label}><span>Setor</span>
            <input className="input" value={setor} onChange={(e) => setSetor(e.target.value)} placeholder="Ex.: Comercial" /></label>
          <label className={label}><span>Urgência *</span>
            <select className="input" required value={urgencia} onChange={(e) => setUrgencia(e.target.value as PedidoUrgencia)}>
              <option value="" disabled>Selecione</option>
              {URGENCIAS.map((u) => <option key={u} value={u}>{PRIORITY_LABEL[u]}</option>)}</select></label>
        </div>
        {sistema === OUTRO && (
          <label className={label}><span>Qual sistema? *</span>
            <input className="input" required value={sistemaOutro} onChange={(e) => setSistemaOutro(e.target.value)} placeholder="Ex.: ERP, e-mail, impressora do almoxarifado" /></label>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <label className={label}><span>Quem é afetado?</span>
            <select className="input" value={afetados} onChange={(e) => setAfetados(e.target.value as PedidoAfetados | '')}>
              <option value="">Não informado</option>
              {PEDIDO_AFETADOS.map((a) => <option key={a} value={a}>{PEDIDO_AFETADOS_LABEL[a]}</option>)}
            </select></label>
          <label className={label}><span>Preciso até</span>
            <input className="input" type="date" min={pedido ? undefined : todayISO()} value={dataDesejada} onChange={(e) => setDataDesejada(e.target.value)} /></label>
          <label className="flex items-center gap-2 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700">
            <input type="checkbox" checked={paraTrabalho} onChange={(e) => setParaTrabalho(e.target.checked)} />
            Está parando o trabalho
          </label>
        </div>

        <label className={label}><span>Motivo e detalhes</span>
          <textarea className="input" rows={4} value={descricao} onChange={(e) => setDescricao(e.target.value)}
            placeholder="Qual é o problema ou a necessidade? O que mudaria se isso fosse resolvido?" /></label>

        {tipo === 'erro' && (
          <label className={label}><span>Como acontece?</span>
            <textarea className="input" rows={3} value={passos} onChange={(e) => setPassos(e.target.value)}
              placeholder={'1. Abro a tela de…\n2. Clico em…\n3. Aparece o erro…'} /></label>
        )}

        {!pedido && (
          <div className="space-y-1">
            <span className="text-sm">Imagens e vídeos</span>
            <FileDrop files={files} onChange={setFiles} />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy || !ok}>
            {busy ? (files.length ? 'Enviando arquivos…' : 'Enviando…') : pedido ? 'Salvar' : 'Enviar pedido'}</button>
        </div>
      </form>
    </Dialog>
  )
}
