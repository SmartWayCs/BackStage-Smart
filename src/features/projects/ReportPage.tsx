import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { PRIORITY_LABEL, ETAPA_STATUS_LABEL, RISCO_LABEL } from '@/lib/constants'
import { formatDate, formatHours, isProjectDone, projectOverdue, todayISO } from '@/lib/utils'
import { useProfileMap } from '@/hooks/useProfileMap'
import { useAllStages, useProjects, useStageOwners } from './api'
import type { Stage } from '@/types/database.types'

const q = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Período em que a etapa teve trabalho: do início (ou criação) até o fim.
 *  Fim: concluída → prazo (ou data de conclusão, se não tiver prazo); aberta → prazo, ou hoje se não tiver. */
function periodo(s: Stage): [string, string] {
  const ini = s.data_inicio ?? s.created_at.slice(0, 10)
  const fim = s.status === 'concluido' ? (s.prazo ?? s.concluida_em?.slice(0, 10) ?? ini) : (s.prazo ?? todayISO())
  return [ini, fim < ini ? ini : fim]
}

/** Atalhos de período: [rótulo, de, até] */
function atalhos(): [string, string, string][] {
  const h = new Date()
  const y = h.getFullYear(), m = h.getMonth()
  return [
    ['Este mês', iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))],
    ['Mês passado', iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))],
    ['Últimos 30 dias', iso(new Date(y, m, h.getDate() - 29)), iso(h)],
    ['Este ano', `${y}-01-01`, `${y}-12-31`],
  ]
}

/** Relatório para a supervisão: imprime/salva em PDF ou baixa em planilha (CSV que o Excel abre direto). */
export function ReportPage() {
  const [params, setParams] = useSearchParams()
  const projects = useProjects()
  const stages = useAllStages()
  const profiles = useProfileMap()
  const { owners: stageOwners } = useStageOwners()
  const [withDone, setWithDone] = useState(true)
  const [withText, setWithText] = useState(true)
  const only = params.get('projeto') ?? ''
  const de = params.get('de') ?? ''
  const ate = params.get('ate') ?? ''
  const comPeriodo = Boolean(de || ate)
  // muda um filtro da URL sem perder os outros
  const setParam = (pairs: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(pairs)) { if (v) next.set(k, v); else next.delete(k) }
    setParams(next, { replace: true })
  }

  // etapas que tiveram trabalho dentro do período (sem período: todas)
  const noPeriodo = (s: Stage) => {
    if (!comPeriodo) return true
    const [ini, fim] = periodo(s)
    return (!ate || ini <= ate) && (!de || fim >= de)
  }
  const stagesOf = (id: string) => (stages.data ?? []).filter((s) => s.project_id === id && noPeriodo(s))

  const list = useMemo(
    () => (projects.data ?? []).filter((p) => (only ? p.id === only : withDone || !isProjectDone(p)) && (!comPeriodo || stagesOf(p.id).length > 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects.data, stages.data, only, withDone, de, ate],
  )
  const stageNames = (id: string) => names(stageOwners.get(id) ?? [])
  const names = (ids: string[]) => ids.map((i) => profiles.get(i)?.nome ?? '?').join(', ') || '—'

  const totals = useMemo(() => {
    const st = list.flatMap((p) => stagesOf(p.id))
    return {
      projetos: list.length,
      etapas: st.length,
      concluidas: st.filter((s) => s.status === 'concluido').length,
      bloqueadas: st.filter((s) => s.bloqueada && s.status !== 'concluido').length,
      atrasados: list.filter((p) => projectOverdue(p)).length,
      previstas: st.reduce((n, s) => n + (s.horas_previstas ?? 0), 0),
      realizadas: st.reduce((n, s) => n + (s.horas_realizadas ?? 0), 0),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, stages.data, de, ate])
  const textoPeriodo = comPeriodo ? `${de ? formatDate(de) : 'início'} a ${ate ? formatDate(ate) : 'hoje'}` : ''

  function downloadCsv() {
    const head = ['Projeto', 'Prioridade', 'Responsáveis do projeto', 'Prazo do projeto', 'Progresso do projeto (%)', 'Etapa', 'Status', 'Responsável da etapa',
      'Início', 'Prazo', 'Horas previstas', 'Horas realizadas', 'Bloqueada', 'Motivo do bloqueio', 'Risco', 'Explicação']
    const rows: string[][] = []
    for (const p of list) {
      const st = stagesOf(p.id)
      const base = [p.nome, PRIORITY_LABEL[p.prioridade], names(p.responsaveis_ids), p.modo === 'manutencao' ? '' : formatDate(p.prazo), p.modo === 'manutencao' ? 'Em manutenção' : String(p.progresso)]
      if (!st.length) rows.push([...base, '', '', '', '', '', '', '', '', '', '', ''])
      for (const s of st) {
        rows.push([...base, s.nome, ETAPA_STATUS_LABEL[s.status], (stageOwners.get(s.id) ?? []).map((u) => profiles.get(u)?.nome ?? '').join(', '),
          formatDate(s.data_inicio), formatDate(s.prazo), String(s.horas_previstas ?? ''), String(s.horas_realizadas ?? ''),
          s.bloqueada ? 'Sim' : 'Não', s.bloqueio_motivo ?? '', s.risco ? RISCO_LABEL[s.risco] : '', s.descricao ?? ''])
      }
    }
    // ";" e BOM: o Excel em português abre com acentos e colunas certas
    const csv = '﻿' + [head, ...rows].map((r) => r.map(q).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-ti-${comPeriodo ? `${de || 'inicio'}_a_${ate || todayISO()}` : todayISO()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const th = 'border-b border-slate-300 px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'
  const td = 'border-b border-slate-100 px-2 py-1.5 align-top text-xs'

  return (
    <section className="space-y-5">
      <header className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">Para a supervisão</p>
          <h1 className="text-3xl font-bold tracking-tight">Relatório</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost rounded-xl border border-slate-200 dark:border-slate-700" onClick={downloadCsv} disabled={!list.length}><Download size={15} />Baixar Excel (CSV)</button>
          <button className="btn-primary rounded-xl px-4" onClick={() => window.print()} disabled={!list.length}><Printer size={15} />Imprimir / Salvar PDF</button>
        </div>
      </header>

      <div className="no-print card flex flex-wrap items-center gap-4 p-3 text-sm">
        <label className="flex items-center gap-2">Projeto
          <select className="input w-auto" value={only} onChange={(e) => setParam({ projeto: e.target.value })}>
            <option value="">Todos os projetos</option>
            {(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        {!only && <label className="flex items-center gap-2"><input type="checkbox" checked={withDone} onChange={(e) => setWithDone(e.target.checked)} />Incluir concluídos</label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={withText} onChange={(e) => setWithText(e.target.checked)} />Incluir a explicação de cada etapa</label>
        <span className="ml-auto text-xs text-slate-500">Dica: na tela de impressão, escolha “Salvar como PDF”.</span>
        <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span>Período</span>
          <label className="flex items-center gap-1.5 text-slate-500">De
            <input type="date" className="input w-auto" value={de} max={ate || undefined} onChange={(e) => setParam({ de: e.target.value })} /></label>
          <label className="flex items-center gap-1.5 text-slate-500">Até
            <input type="date" className="input w-auto" value={ate} min={de || undefined} onChange={(e) => setParam({ ate: e.target.value })} /></label>
          {atalhos().map(([label, d, a]) => (
            <button key={label} type="button" onClick={() => setParam({ de: d, ate: a })} aria-pressed={de === d && ate === a}
              className={`btn rounded-full border px-3 py-1 text-xs ${de === d && ate === a ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{label}</button>
          ))}
          {comPeriodo && <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setParam({ de: '', ate: '' })}>Limpar período</button>}
          {comPeriodo && <span className="w-full text-xs text-slate-500">Mostra as etapas que tiveram trabalho no período. As horas são as da etapa inteira.</span>}
        </div>
      </div>

      {(projects.isLoading || stages.isLoading) && <div className="skeleton h-64" />}

      {projects.data && (
        <article className="print-sheet rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-8">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <img src="/logo.png" alt="" width={40} height={40} />
              <div>
                <h2 className="text-xl font-bold leading-tight">Relatório de projetos da TI</h2>
                <p className="text-xs text-slate-500">BackStage Smart · gerado em {new Date().toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })}</p>
                {comPeriodo && <p className="text-xs font-semibold text-slate-700">Período: {textoPeriodo}</p>}
              </div>
            </div>
          </header>

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Projetos', String(totals.projetos)], ['Etapas concluídas', `${totals.concluidas} de ${totals.etapas}`],
              ['Atrasados', String(totals.atrasados)], ['Etapas bloqueadas', String(totals.bloqueadas)],
              ['Horas previstas', formatHours(totals.previstas)], ['Horas realizadas', formatHours(totals.realizadas)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-200 p-3">
                <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{k}</dt>
                <dd className="text-xl font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          {!list.length && <p className="mt-6 text-sm text-slate-500">{comPeriodo ? 'Nenhuma etapa com trabalho nesse período.' : 'Nenhum projeto para mostrar.'}</p>}

          {list.length > 1 && (
            <section className="mt-6">
              <h3 className="mb-2 text-sm font-bold">Resumo dos projetos</h3>
              <div className="overflow-x-auto print:overflow-visible"><table className="w-full min-w-[640px] border-collapse print:min-w-0">
                <thead><tr>{['Projeto', 'Prioridade', 'Responsáveis', 'Prazo', 'Etapas', 'Progresso', 'Horas (real./prev.)'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {list.map((p) => {
                    const st = stagesOf(p.id)
                    return (
                    <tr key={p.id}>
                      <td className={`${td} font-medium`}>{p.nome}</td>
                      <td className={td}>{PRIORITY_LABEL[p.prioridade]}</td>
                      <td className={td}>{names(p.responsaveis_ids)}</td>
                      <td className={`${td} ${projectOverdue(p) ? 'font-semibold text-red-600' : ''}`}>{p.modo === 'manutencao' ? '—' : formatDate(p.prazo)}</td>
                      <td className={`${td} tabular-nums`}>{comPeriodo ? `${st.filter((s) => s.status === 'concluido').length}/${st.length}` : `${p.etapas_feitas}/${p.etapas_total}`}</td>
                      <td className={`${td} tabular-nums`}>{p.modo === 'manutencao' ? 'Em manutenção' : `${p.progresso}%`}</td>
                      <td className={`${td} tabular-nums`}>{comPeriodo
                        ? `${formatHours(st.reduce((n, s) => n + (s.horas_realizadas ?? 0), 0))} / ${formatHours(st.reduce((n, s) => n + (s.horas_previstas ?? 0), 0))}`
                        : `${formatHours(p.horas_realizadas)} / ${formatHours(p.horas_etapas)}`}</td>
                    </tr>
                    )
                  })}
                </tbody>
              </table></div>
            </section>
          )}

          {list.map((p) => {
            const st = stagesOf(p.id)
            return (
              <section key={p.id} className="mt-8 break-inside-avoid-page">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-slate-900 pb-1">
                  <h3 className="text-base font-bold">{p.nome}</h3>
                  <span className="text-xs text-slate-500">{PRIORITY_LABEL[p.prioridade]} · {p.modo === 'manutencao' ? 'em manutenção' : `${p.progresso}% concluído · prazo ${formatDate(p.prazo)}`}</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">Responsáveis: {names(p.responsaveis_ids)} · Previsão do projeto: {formatHours(p.horas_previstas)}</p>
                {p.situacao_atual && <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900"><strong>Situação atual:</strong> {p.situacao_atual}</p>}
                {st.length ? (
                  <div className="mt-3 overflow-x-auto print:overflow-visible"><table className="w-full min-w-[640px] border-collapse print:min-w-0">
                    <thead><tr>{['Etapa', 'Status', 'Responsáveis', 'Início → Prazo', 'Horas (real./prev.)', 'Atenção'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
                    <tbody>
                      {st.map((s) => (
                        <tr key={s.id} className="break-inside-avoid">
                          <td className={td}>
                            <span className="font-medium">{s.nome}</span>
                            {withText && s.descricao && <p className="mt-1 whitespace-pre-wrap text-[11px] leading-snug text-slate-600">{s.descricao}</p>}
                          </td>
                          <td className={td}>{ETAPA_STATUS_LABEL[s.status]}</td>
                          <td className={td}>{stageNames(s.id)}</td>
                          <td className={`${td} whitespace-nowrap`}>{formatDate(s.data_inicio)} → {formatDate(s.prazo)}</td>
                          <td className={`${td} tabular-nums`}>{formatHours(s.horas_realizadas)} / {formatHours(s.horas_previstas)}</td>
                          <td className={`${td} text-red-700`}>{[s.bloqueada ? `Bloqueada${s.bloqueio_motivo ? `: ${s.bloqueio_motivo}` : ''}` : '', s.risco && s.status !== 'concluido' ? RISCO_LABEL[s.risco] : ''].filter(Boolean).join(' · ') || ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                ) : <p className="mt-2 text-xs text-slate-500">Sem etapas cadastradas.</p>}
              </section>
            )
          })}
        </article>
      )}
    </section>
  )
}
