import { useState, type FormEvent } from 'react'
import { Check, Copy, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { Dialog } from '@/components/ui/Dialog'
import { parseHours, todayISO } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { useAllStages, useProjects } from '@/features/projects/api'
import { useCronogramaMutations } from './api'
import { SITUACAO_LABEL, SITUACAO_ORDER, diasUteis, pessoasDo, textoPeriodo } from './semanas'
import type { CronogramaItem, CronogramaSituacao, Profile } from '@/types/database.types'

interface Props {
  item?: CronogramaItem
  /** Para item novo: pessoa e dias já escolhidos (arrastando na grade). */
  novo?: { user_id: string; ini: string; fim: string }
  /** Cópia de um item: abre preenchido como item novo (só grava ao salvar). */
  copiaDe?: CronogramaItem
  devs: Profile[]
  onClose: () => void
  onDuplicar?: (it: CronogramaItem) => void
}

/** Criar, editar ou só ver (supervisão) um item do cronograma. */
export function ItemDialog({ item, novo, copiaDe, devs, onClose, onDuplicar }: Props) {
  const { profile } = useAuth()
  const { isAdmin, role } = usePermissions()
  const projects = useProjects().data ?? []
  const stages = useAllStages().data ?? []
  const { create, update, remove } = useCronogramaMutations()

  const base = item ?? copiaDe
  const eu = profile?.id ?? ''
  const [pessoas, setPessoas] = useState<string[]>(() => base ? pessoasDo(base) : [novo?.user_id ?? eu])
  const [titulo, setTitulo] = useState(base?.titulo ?? '')
  const [descricao, setDescricao] = useState(base?.descricao ?? '')
  const [projectId, setProjectId] = useState(base?.project_id ?? '')
  // A cópia não leva a etapa: cada etapa tem uma tarefa só no cronograma.
  const [stageId, setStageId] = useState(copiaDe ? '' : base?.stage_id ?? '')
  // Só as etapas criadas com o Cronograma ligado (no_cronograma) andam juntas; as antigas ficam como estavam.
  const ligada = Boolean(item?.stage_id && stages.find((s) => s.id === item.stage_id)?.no_cronograma)
  const [ini, setIni] = useState(base?.data_inicio ?? novo?.ini ?? todayISO())
  const [fim, setFim] = useState(base?.data_fim ?? novo?.fim ?? ini)
  const [horas, setHoras] = useState(base?.horas_previstas?.toString() ?? '')
  const [situacao, setSituacao] = useState<CronogramaSituacao>(copiaDe ? 'planejado' : base?.situacao ?? 'planejado')

  // Admin edita tudo; TI edita o que tem o nome dele (sozinho ou dividindo).
  const podeEditar = isAdmin || (role === 'ti' && (item ? pessoasDo(item).includes(eu) : true))
  // TI não pode tirar a si mesmo de um item (perderia o acesso a ele).
  const travado = (id: string) => !isAdmin && id === eu
  function alternarPessoa(id: string) {
    if (travado(id)) return
    setPessoas((ps) => ps.includes(id) ? ps.filter((p) => p !== id) : [...ps, id])
  }
  const invertido = Boolean(ini && fim && fim < ini)
  const uteis = ini && fim && !invertido ? diasUteis(ini, fim) : 0
  const etapas = stages.filter((s) => s.project_id === projectId && (!s.no_cronograma || s.id === stageId))

  function escolherEtapa(id: string) {
    setStageId(id)
    const e = stages.find((s) => s.id === id)
    if (e && !titulo.trim()) setTitulo(e.nome)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (invertido || pessoas.length === 0) return
    const ordem = devs.map((d) => d.id).filter((id) => pessoas.includes(id))
    const v = {
      user_id: ordem[0] ?? pessoas[0]!, outros: ordem.slice(1), titulo: titulo.trim(), descricao: descricao.trim() || null,
      project_id: projectId || null, stage_id: projectId ? stageId || null : null,
      data_inicio: ini, data_fim: fim, horas_previstas: parseHours(horas), situacao,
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
    <Dialog title={item ? (podeEditar ? 'Editar item do cronograma' : item.titulo) : copiaDe ? 'Cópia do item' : 'Novo item do cronograma'} onClose={onClose} wide>
      {copiaDe && <p className="mb-3 rounded-md bg-brand/10 px-3 py-2 text-sm text-brand">Cópia de “{copiaDe.titulo}”. Ajuste o que precisar (data, pessoas…) e salve para criar.</p>}
      {ligada && podeEditar && (
        <p className="mb-3 rounded-md bg-brand/10 px-3 py-2 text-sm text-brand">
          Esta tarefa é a etapa do projeto. O que mudar aqui (datas, pessoas, situação, horas, nome) muda na etapa também.
        </p>
      )}
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={!podeEditar} className="grid gap-3 sm:grid-cols-2">
          <label className={`${label} sm:col-span-2`}><span>O que vai ser feito *</span>
            <input className="input" required value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Correção dos contadores na troca de bateria" /></label>

          <div className={`${label}`}><span>Pessoas {pessoas.length > 1 && <span className="text-xs text-slate-500">· dividem a tarefa</span>}</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pessoas">
              {devs.map((d) => {
                const on = pessoas.includes(d.id)
                return (
                  <button key={d.id} type="button" aria-pressed={on} onClick={() => alternarPessoa(d.id)} disabled={!podeEditar || travado(d.id)}
                    className={clsx('inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition disabled:cursor-default',
                      on ? 'border-brand bg-brand text-white' : 'border-slate-300 hover:border-brand dark:border-slate-600')}>
                    {on && <Check size={13} />}{d.nome}
                  </button>
                )
              })}
            </div>
            {pessoas.length === 0 && <span className="text-xs text-red-600">Escolha pelo menos uma pessoa.</span>}
          </div>
          <label className={label}><span>Situação</span>
            <select className="input" value={situacao} onChange={(e) => setSituacao(e.target.value as CronogramaSituacao)}>
              {SITUACAO_ORDER.map((s) => <option key={s} value={s}>{SITUACAO_LABEL[s]}</option>)}</select></label>

          <label className={label}><span>Projeto (opcional)</span>
            <select className="input" value={projectId} onChange={(e) => { setProjectId(e.target.value); setStageId('') }} disabled={ligada || !podeEditar}>
              <option value="">Sem projeto</option>
              {[...projects].sort((a, b) => a.nome.localeCompare(b.nome)).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
          <label className={label}><span>Etapa (opcional)</span>
            <select className="input" value={stageId} onChange={(e) => escolherEtapa(e.target.value)} disabled={ligada || !projectId || !podeEditar}>
              <option value="">{projectId ? 'Sem etapa' : 'Escolha um projeto antes'}</option>
              {etapas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></label>

          <label className={label}><span>Data de início</span>
            <input className="input" type="date" required value={ini} onChange={(e) => { setIni(e.target.value); if (!fim || e.target.value > fim) setFim(e.target.value) }} /></label>
          <label className={label}><span>Data de fim</span>
            <input className="input" type="date" required value={fim} onChange={(e) => setFim(e.target.value)} /></label>
          <p className={`text-xs sm:col-span-2 ${invertido ? 'text-red-600' : 'text-slate-500'}`}>
            {invertido ? 'A data de fim está antes da de início.' : `${textoPeriodo(ini, fim)} · ${uteis} ${uteis === 1 ? 'dia útil' : 'dias úteis'}`}
          </p>

          <label className={label}><span>Horas previstas (opcional)</span>
            <input className="input" inputMode="decimal" placeholder="Ex.: 16" value={horas} onChange={(e) => setHoras(e.target.value)} /></label>
          <div />

          <label className={`${label} sm:col-span-2`}><span>Detalhes (opcional)</span>
            <textarea className="input" rows={4} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="O que entra, o que depende de alguém, observações para a supervisão…" /></label>
        </fieldset>

        <div className="flex items-center justify-between gap-2">
          {item && podeEditar
            ? <span className="flex gap-1">
                {ligada
                  ? <span className="self-center text-xs text-slate-500">Para tirar do cronograma, exclua a etapa no projeto.</span>
                  : <button type="button" className="btn-ghost text-red-600" onClick={excluir}><Trash2 size={15} />Excluir</button>}
                {onDuplicar && <button type="button" className="btn-ghost" onClick={() => onDuplicar(item)}><Copy size={15} />Duplicar</button>}
              </span>
            : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>{podeEditar ? 'Cancelar' : 'Fechar'}</button>
            {podeEditar && <button className="btn-primary" disabled={salvando || invertido || pessoas.length === 0}>{salvando ? 'Salvando…' : 'Salvar'}</button>}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
