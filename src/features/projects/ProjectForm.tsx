import { useState, type FormEvent } from 'react'
import { PRIORITY_LABEL, PRIORITY_ORDER } from '@/lib/constants'
import { parseTags } from '@/lib/utils'
import { MemberPicker } from './MemberPicker'
import { useAreas } from '@/features/acessos/api'
import { usePermissions } from '@/hooks/usePermissions'
import type { Priority, ProjetoModo } from '@/types/database.types'

export interface NewProjectValues {
  nome: string; descricao: string | null; prioridade: Priority; modo: ProjetoModo
  responsaveis_ids: string[]; data_inicio: string | null; prazo: string | null; tags: string[]; area_id: string
}

export function ProjectForm({ onSubmit, busy, onCancel }: {
  onSubmit: (v: NewProjectValues) => void; busy: boolean; onCancel: () => void
}) {
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [prioridade, setPrioridade] = useState<Priority>('media')
  const [modo, setModo] = useState<ProjetoModo>('desenvolvimento')
  const [responsaveis, setResponsaveis] = useState<string[]>([])
  const [inicio, setInicio] = useState('')
  const [prazo, setPrazo] = useState('')
  const [tags, setTags] = useState('')
  // O projeto nasce no app atual; quem edita mais de um app pode escolher outro.
  const { areasEditaveis, app } = usePermissions()
  const areas = (useAreas().data ?? []).filter((a) => areasEditaveis.includes(a.id))
  const [area, setArea] = useState('')
  const areaId = area || app

  function submit(e: FormEvent) {
    e.preventDefault()
    onSubmit({
      nome: nome.trim(), descricao: descricao.trim() || null, prioridade, modo,
      responsaveis_ids: responsaveis, data_inicio: inicio || null, prazo: prazo || null, tags: parseTags(tags), area_id: areaId,
    })
  }

  const label = 'block space-y-1 text-sm'
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className={label}><span>Nome *</span>
        <input className="input" required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} /></label>
      <label className={label}><span>Descrição</span>
        <textarea className="input" rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} /></label>
      <div className="space-y-1 text-sm"><span>Responsáveis</span><MemberPicker value={responsaveis} onChange={setResponsaveis} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}><span>Prioridade</span>
          <select className="input" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Priority)}>
            {PRIORITY_ORDER.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</select></label>
        <label className={label}><span>Tags (separadas por vírgula)</span>
          <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
        {areas.length > 1 && (
          <label className={label}><span>Área</span>
            <select className="input" value={areaId} onChange={(e) => setArea(e.target.value)}>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
        )}
        <label className={label}><span>Fase do projeto</span>
          <select className="input" value={modo} onChange={(e) => setModo(e.target.value as ProjetoModo)}>
            <option value="desenvolvimento">Em desenvolvimento</option>
            <option value="manutencao">Em manutenção (já entregue)</option></select></label>
        <label className={label}><span>Início (opcional)</span>
          <input className="input" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
        <label className={label}><span>Prazo (opcional)</span>
          <input className="input" type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></label>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancelar</button>
        <button className="btn-primary" disabled={busy || !nome.trim() || !areaId}>{busy ? 'Criando…' : 'Criar projeto'}</button>
      </div>
    </form>
  )
}
