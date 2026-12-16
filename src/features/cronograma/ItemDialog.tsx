import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { parseHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useAllStages, useProjects } from '@/features/projects/api'
import { useCronogramaMutations } from './api'
import { SITUACAO_LABEL, SITUACAO_ORDER, segundaDe, textoPeriodo } from './semanas'
import type { CronogramaItem, CronogramaSituacao, Profile } from '@/types/database.types'

interface Props {
  item?: CronogramaItem
  /** Para item novo: pessoa e semana já escolhidas (clique numa célula). */
  novo?: { user_id: string; semana: string }
  devs: Profile[]
  onClose: () => void
}

/** Criar, editar ou só ver (supervisão) um item do cronograma. */
export function ItemDialog({ item, novo, devs, onClose }: Props) {
  const { profile } = useAuth()
  const { isAdmin, role } = usePermissions()
  const projects = useProjects().data ?? []
  const stages = useAllStages().data ?? []
  const { create, update, remove } = useCronogramaMutations()

  const [userId, setUserId] = useState(item?.user_id ?? novo?.user_id ?? profile?.id ?? '')
  const [titulo, setTitulo] = useState(item?.titulo ?? '')
  const [descricao, setDescricao] = useState(item?.descricao ?? '')
  const [projectId, setProjectId] = useState(item?.project_id ?? '')
  const [stageId, setStageId] = useState(item?.stage_id ?? '')
  const [ini, setIni] = useState(item?.semana_inicio ?? novo?.semana ?? segundaDe(todayISO()))
  const [fim, setFim] = useState(item?.semana_fim ?? novo?.semana ?? ini)
  const [horas, setHoras] = useState(item?.horas_previstas?.toString() ?? '')
  const [situacao, setSituacao] = useState<CronogramaSituacao>(item?.situacao ?? 'planejado')

  const dono = item?.user_id ?? userId
  const podeEditar = isAdmin || (role === 'ti' && dono === profile?.id)
  const semIni = segundaDe(ini || fim)
  const semFim = segundaDe(fim || ini)
  const invertido = semFim < semIni
  const etapas = stages.filter((s) => s.project_id === projectId)
  const pessoas = isAdmin ? devs : devs.filter((d) => d.id === dono)

  function escolherEtapa(id: string) {
    setStageId(id)
    const e = stages.find((s) => s.id === id)
    if (e && !titulo.trim()) setTitulo(e.nome)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (invertido) return
    const v = {
      user_id: userId, titulo: titulo.trim(), descricao: descricao.trim() || null,
      project_id: projectId || null, stage_id: projectId ? stageId || null : null,
      semana_inicio: semIni, semana_fim: semFim, horas_previstas: parseHours(horas), situacao,
    }
    if (item) update.mutate({ id: item.id, patch: v }, { onSuccess: onClose })
    else create.mutate(v, { onSuccess: onClose })
  }

  function excluir() {
    if (!item || !window.confirm(`Excluir “${item.titulo}” do cronograma?`)) return
    remove.mutate(item.id, { onSuccess: onClose })
  }

  const label = 'block space-y-1 text-sm'
  const salvando = create.isPending || update.isPending

  return (
    <Dialog title={item ? (podeEditar ? 'Editar item do cronograma' : item.titulo) : 'Novo item do cronograma'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={!podeEditar} className="grid gap-3 sm:grid-cols-2">
          <label className={`${label} sm:col-span-2`}><span>O que vai ser feito *</span>
            <input className="input" required value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Correção dos contadores na troca de bateria" /></label>

          <label className={label}><span>Pessoa</span>
            <select className="input" value={userId} onChange={(e) => setUserId(e.target.value)} disabled={!isAdmin || !podeEditar}>
              {pessoas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select></label>
          <label className={label}><span>Situação</span>
            <select className="input" value={situacao} onChange={(e) => setSituacao(e.target.value as CronogramaSituacao)}>
              {SITUACAO_ORDER.map((s) => <option key={s} value={s}>{SITUACAO_LABEL[s]}</option>)}</select></label>

          <label className={label}><span>Projeto (opcional)</span>
            <select className="input" value={projectId} onChange={(e) => { setProjectId(e.target.value); setStageId('') }}>
              <option value="">Sem projeto</option>
              {[...projects].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
          <label className={label}><span>Etapa (opcional)</span>
            <select className="input" value={stageId} onChange={(e) => escolherEtapa(e.target.value)} disabled={!projectId || !podeEditar}>
              <option value="">{projectId ? 'Sem etapa' : 'Escolha um projeto antes'}</option>
              {etapas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></label>

          <label className={label}><span>Semana de início</span>
            <input className="input" type="date" required value={ini} onChange={(e) => { setIni(e.target.value); if (!fim || e.target.value > fim) setFim(e.target.value) }} /></label>
          <label className={label}><span>Semana de fim</span>
            <input className="input" type="date" required value={fim} onChange={(e) => setFim(e.target.value)} /></label>
          <p className={`text-xs sm:col-span-2 ${invertido ? 'text-red-600' : 'text-slate-500'}`}>
            {invertido ? 'A semana de fim está antes da de início.' : `Ocupa ${textoPeriodo(semIni, semFim)} — pode escolher qualquer dia, vale a semana inteira (segunda a sexta).`}
          </p>

          <label className={label}><span>Horas previstas (opcional)</span>
            <input className="input" inputMode="decimal" placeholder="Ex.: 16" value={horas} onChange={(e) => setHoras(e.target.value)} /></label>
          <div />

          <label className={`${label} sm:col-span-2`}><span>Detalhes (opcional)</span>
            <textarea className="input" rows={4} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que entra, o que depende de alguém, observações para a supervisão…" /></label>
        </fieldset>

        <div className="flex items-center justify-between gap-2">
          {item && podeEditar
            ? <button type="button" className="btn-ghost text-red-600" onClick={excluir}><Trash2 size={15} />Excluir</button>
            : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>{podeEditar ? 'Cancelar' : 'Fechar'}</button>
            {podeEditar && <button className="btn-primary" disabled={salvando || invertido}>{salvando ? 'Salvando…' : 'Salvar'}</button>}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
