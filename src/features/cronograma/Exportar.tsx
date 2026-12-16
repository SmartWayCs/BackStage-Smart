import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { FileSpreadsheet, Printer } from 'lucide-react'
import clsx from 'clsx'
import { Dialog } from '@/components/ui/Dialog'
import { formatDate, formatHours, todayISO } from '@/lib/utils'
import { useAllStages } from '@/features/projects/api'
import { useCronograma } from './api'
import { Grade } from './Grade'
import { ESTADO_COR, ESTADO_LABEL, ESTADO_ORDER, colunasDeDias, estadoDo, colunasDeSemanas, corDoProjeto, difSemanas, diasUteis, iso, pessoasDo, segundaDe } from './semanas'
import type { CronogramaItem } from '@/types/database.types'

export type Formato = 'excel' | 'pdf'
export interface PedidoExport { de: string; ate: string; formato: Formato }

/** No papel o tema escuro não vale: cores fixas da situação. */
const PDF_SITUACAO: Record<ReturnType<typeof estadoDo>, string> = {
  ideia: 'bg-slate-100 text-slate-700', planejamento: 'bg-violet-100 text-violet-800', a_fazer: 'bg-orange-100 text-orange-800',
  em_andamento: 'bg-blue-100 text-blue-800', em_pausa: 'bg-amber-100 text-amber-800', concluido: 'bg-emerald-100 text-emerald-800',
  atrasado: 'bg-red-100 text-red-800',
}

/** Até 6 semanas a grade sai por dia; até 6 meses, por semana; mais que isso as barras ficam finas demais no papel. */
const MAX_SEMANAS_DIA = 6
const MAX_SEMANAS_GRADE = 27

function atalhos() {
  const h = new Date()
  const y = h.getFullYear(), m = h.getMonth()
  return [
    { label: 'Este mês', de: iso(new Date(y, m, 1)), ate: iso(new Date(y, m + 1, 0)) },
    { label: 'Próximo mês', de: iso(new Date(y, m + 1, 1)), ate: iso(new Date(y, m + 2, 0)) },
    { label: 'Próximos 3 meses', de: iso(new Date(y, m, 1)), ate: iso(new Date(y, m + 3, 0)) },
    { label: 'Este ano', de: iso(new Date(y, 0, 1)), ate: iso(new Date(y, 11, 31)) },
  ]
}

/** Janela para escolher o período e o formato. */
export function ExportDialog({ deInicial, ateInicial, filtros, onClose, onExport }: {
  deInicial: string; ateInicial: string; filtros: string; onClose: () => void; onExport: (p: PedidoExport) => void
}) {
  const [de, setDe] = useState(deInicial)
  const [ate, setAte] = useState(ateInicial)
  const [formato, setFormato] = useState<Formato>('excel')
  const invertido = Boolean(de && ate && ate < de)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!de || !ate || invertido) return
    onExport({ de, ate, formato })
  }

  const label = 'block space-y-1 text-sm'
  return (
    <Dialog title="Exportar cronograma" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}><span>De</span><input className="input" type="date" required value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className={label}><span>Até</span><input className="input" type="date" required value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {atalhos().map((a) => (
            <button key={a.label} type="button" onClick={() => { setDe(a.de); setAte(a.ate) }}
              className={clsx('rounded-full border px-3 py-1 text-xs transition', de === a.de && ate === a.ate ? 'border-brand bg-brand text-white' : 'border-slate-300 hover:border-brand dark:border-slate-600')}>{a.label}</button>
          ))}
        </div>
        {invertido && <p className="text-xs text-red-600">A data “Até” está antes da “De”.</p>}

        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Formato">
          {([['excel', FileSpreadsheet, 'Excel', 'Uma linha por item, abre no Excel.'], ['pdf', Printer, 'PDF', 'Grade com as barras e tabela por pessoa.']] as const).map(([f, Icon, nome, texto]) => (
            <label key={f} className={clsx('flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition', formato === f ? 'border-brand bg-brand/5' : 'border-slate-200 hover:border-brand/50 dark:border-slate-700')}>
              <input type="radio" name="formato" className="mt-1" checked={formato === f} onChange={() => setFormato(f)} />
              <span><span className="flex items-center gap-1.5 font-medium"><Icon size={15} />{nome}</span><span className="text-xs text-slate-500">{texto}</span></span>
            </label>
          ))}
        </div>

        <p className="text-xs text-slate-500">Entra todo item que toca o período, mesmo que comece antes ou termine depois. {filtros}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={invertido}>Exportar</button>
        </div>
      </form>
    </Dialog>
  )
}

interface ExecProps {
  pedido: PedidoExport
  filtra: (it: CronogramaItem) => boolean
  devs: { id: string; nome: string }[]
  /** Todas as pessoas (para dar nome a quem divide a tarefa, mesmo fora do filtro). */
  todos: { id: string; nome: string }[]
  nomeProjeto: Map<string, string>
  filtros: string
  onDone: () => void
}

/** Busca os itens do período e gera o arquivo (Excel) ou abre a impressão (PDF). */
export function Exportacao({ pedido, filtra, devs, todos, nomeProjeto, filtros, onDone }: ExecProps) {
  const { de, ate, formato } = pedido
  const q = useCronograma(de, ate)
  const stages = useAllStages()
  const nomeEtapa = useMemo(() => new Map((stages.data ?? []).map((s) => [s.id, s.nome])), [stages.data])
  const devIds = new Set(devs.map((d) => d.id))
  const ordem = new Map(devs.map((d, i) => [d.id, i]))
  // Entra se alguma das pessoas da tarefa está no filtro; ordena pela primeira delas que aparece na lista.
  const primeira = (i: CronogramaItem) => Math.min(...pessoasDo(i).map((p) => ordem.get(p) ?? 999))
  const itens = (q.data ?? []).filter(filtra).filter((i) => pessoasDo(i).some((p) => devIds.has(p)))
    .sort((a, b) => (primeira(a) - primeira(b)) || a.data_inicio.localeCompare(b.data_inicio))
  const pronto = q.isSuccess && stages.isSuccess
  const nomeArquivo = `cronograma-ti-${de}_a_${ate}`

  useEffect(() => {
    if (!pronto) return
    if (formato === 'excel') {
      const nomes = new Map(todos.map((d) => [d.id, d.nome]))
      const aspas = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const head = ['Pessoas', 'O que vai ser feito', 'Projeto', 'Etapa', 'Data de início', 'Data de fim', 'Dias úteis', 'Horas previstas', 'Situação', 'Detalhes']
      const rows = itens.map((it) => [
        pessoasDo(it).map((p) => nomes.get(p) ?? 'Usuário removido').join(', '), it.titulo, it.project_id ? nomeProjeto.get(it.project_id) : '', it.stage_id ? nomeEtapa.get(it.stage_id) : '',
        formatDate(it.data_inicio), formatDate(it.data_fim), diasUteis(it.data_inicio, it.data_fim),
        it.horas_previstas !== null ? String(it.horas_previstas).replace('.', ',') : '', ESTADO_LABEL[estadoDo(it)], it.descricao,
      ])
      const csv = '﻿' + [head, ...rows].map((r) => r.map(aspas).join(';')).join('\r\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url; a.download = `${nomeArquivo}.csv`; a.click()
      URL.revokeObjectURL(url)
      onDone()
      return
    }
    // PDF: espera a folha montar, abre a impressão do navegador e volta para a tela normal.
    const t = setTimeout(() => {
      const titulo = document.title
      document.title = nomeArquivo
      window.print()
      document.title = titulo
      onDone()
    }, 400)
    return () => clearTimeout(t)
    // Roda uma vez, quando os dados chegam.
  }, [pronto])

  if (formato !== 'pdf' || !pronto) return null
  return <FolhaPdf de={de} ate={ate} itens={itens} devs={devs} todos={todos} nomeProjeto={nomeProjeto} nomeEtapa={nomeEtapa} filtros={filtros} />
}

/** O que sai no PDF: cabeçalho, grade (se o período couber) e tabela por pessoa. */
function FolhaPdf({ de, ate, itens, devs, todos, nomeProjeto, nomeEtapa, filtros }: {
  de: string; ate: string; itens: CronogramaItem[]; devs: { id: string; nome: string }[]; todos: { id: string; nome: string }[]
  nomeProjeto: Map<string, string>; nomeEtapa: Map<string, string>; filtros: string
}) {
  const ini = segundaDe(de)
  const n = difSemanas(ini, segundaDe(ate)) + 1
  const porDia = n <= MAX_SEMANAS_DIA
  const cols = porDia ? colunasDeDias(ini, n) : colunasDeSemanas(ini, n)
  const comGrade = n <= MAX_SEMANAS_GRADE
  const projetos = [...new Set(itens.map((i) => i.project_id))]

  return (
    <div className="print-sheet hidden bg-white text-slate-900 print:block">
      <style>{'@media print { @page { size: A4 landscape; margin: 10mm; } }'}</style>
      <header className="mb-3 border-b border-slate-300 pb-2">
        <h1 className="text-xl font-bold">Cronograma da TI</h1>
        <p className="text-xs text-slate-600">Período: {formatDate(de)} a {formatDate(ate)}{filtros ? ` · ${filtros}` : ''} · Gerado em {formatDate(todayISO())}</p>
      </header>

      {comGrade
        ? (
          <div className="mb-2 overflow-hidden rounded border border-slate-300">
            <Grade cols={cols} modo={porDia ? 'dia' : 'semana'} itens={itens} devs={devs} hoje="" nomeProjeto={nomeProjeto} largura={0} altura={22} impressao />
          </div>
        )
        : <p className="mb-2 text-xs text-slate-600">A grade com as barras não foi incluída porque o período passa de 6 meses. Para vê-la, exporte períodos menores.</p>}
      {comGrade && projetos.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-600">
          {ESTADO_ORDER.map((e) => <span key={e} className="flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: ESTADO_COR[e] }} />{ESTADO_LABEL[e]}</span>)}
          <span>| Faixa à esquerda = projeto:</span>
          {projetos.map((id) => <span key={id ?? 'sem'} className="flex items-center gap-1"><span className="h-2.5 w-1 rounded-sm" style={{ background: corDoProjeto(id) }} />{id ? nomeProjeto.get(id) ?? 'Projeto' : 'Sem projeto'}</span>)}
        </div>
      )}

      <div className={clsx(comGrade && 'break-before-page')}>
        {devs.map((d) => {
          const meus = itens.filter((i) => pessoasDo(i).includes(d.id))
          const horas = meus.reduce((s, i) => s + (i.horas_previstas ?? 0), 0)
          return (
            <section key={d.id} className="mb-4 break-inside-avoid">
              <h2 className="mb-1 text-sm font-semibold">{d.nome} <span className="font-normal text-slate-500">· {meus.length} {meus.length === 1 ? 'item' : 'itens'}{horas ? ` · ${formatHours(horas)} previstas` : ''}</span></h2>
              {meus.length === 0
                ? <p className="text-xs text-slate-500">Nada planejado no período.</p>
                : (
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-100 text-left">
                        {['O que vai ser feito', 'Projeto / etapa', 'Período', 'Dias úteis', 'Horas', 'Situação'].map((h) => <th key={h} className="border border-slate-300 px-1.5 py-1 font-semibold">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {meus.map((it) => (
                        <tr key={it.id} className="break-inside-avoid align-top">
                          <td className="border border-slate-300 px-1.5 py-1">
                            <span className={clsx(it.situacao === 'em_pausa' && 'line-through')}>{it.titulo}</span>
                            {pessoasDo(it).length > 1 && <span className="block text-[10px] text-slate-500">com {pessoasDo(it).filter((p) => p !== d.id).map((p) => todos.find((x) => x.id === p)?.nome ?? 'outra pessoa').join(' e ')}</span>}
                            {it.descricao && <span className="block text-[10px] text-slate-500">{it.descricao}</span>}
                          </td>
                          <td className="border border-slate-300 px-1.5 py-1">
                            <span className="flex items-center gap-1"><span className="size-2 shrink-0 rounded-sm" style={{ background: corDoProjeto(it.project_id) }} />{it.project_id ? nomeProjeto.get(it.project_id) ?? 'Projeto' : 'Sem projeto'}</span>
                            {it.stage_id && <span className="block text-[10px] text-slate-500">{nomeEtapa.get(it.stage_id)}</span>}
                          </td>
                          <td className="whitespace-nowrap border border-slate-300 px-1.5 py-1 tabular-nums">{it.data_inicio === it.data_fim ? formatDate(it.data_inicio) : `${formatDate(it.data_inicio)} a ${formatDate(it.data_fim)}`}</td>
                          <td className="border border-slate-300 px-1.5 py-1 text-center tabular-nums">{diasUteis(it.data_inicio, it.data_fim)}</td>
                          <td className="whitespace-nowrap border border-slate-300 px-1.5 py-1 tabular-nums">{formatHours(it.horas_previstas)}</td>
                          <td className="border border-slate-300 px-1.5 py-1"><span className={clsx('rounded-full px-1.5 py-0.5 text-[10px] font-medium', PDF_SITUACAO[estadoDo(it)])}>{ESTADO_LABEL[estadoDo(it)]}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
