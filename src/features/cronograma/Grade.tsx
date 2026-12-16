import { useMemo } from 'react'
import { Check } from 'lucide-react'
import clsx from 'clsx'
import { formatHours } from '@/lib/utils'
import { SITUACAO_LABEL, corDoProjeto, diaMes, difSemanas, somaDias, textoPeriodo, textoSemana } from './semanas'
import type { CronogramaItem } from '@/types/database.types'

const LINHA = 30

interface Props {
  semanas: string[]
  itens: CronogramaItem[]
  devs: { id: string; nome: string }[]
  hoje: string
  nomeProjeto: Map<string, string>
  /** Versão para o PDF: cabe na largura da folha, sem botões e sem cores de tema escuro. */
  impressao?: boolean
  podeEditarLinha?: (userId: string) => boolean
  onNovo?: (userId: string, semana: string) => void
  onAbrir?: (it: CronogramaItem) => void
}

/** Grade do cronograma: uma linha por pessoa, uma coluna por semana, blocos por item. */
export function Grade({ semanas, itens, devs, hoje, nomeProjeto, impressao, podeEditarLinha, onNovo, onAbrir }: Props) {
  const total = semanas.length
  const inicio = semanas[0]!
  const fim = semanas[total - 1]!
  const colNome = impressao ? 110 : 176
  const colSemana = impressao ? 0 : 58
  const cols = `${colNome}px repeat(${total}, minmax(${colSemana}px, 1fr))`

  // O mês da semana é o da quinta-feira (onde cai a maior parte dos dias úteis).
  const grupos = useMemo(() => {
    const out: { mes: string; n: number }[] = []
    for (const s of semanas) {
      const mes = new Date(`${somaDias(s, 3)}T00:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '')
      const last = out[out.length - 1]
      if (last && last.mes === mes) last.n++
      else out.push({ mes, n: 1 })
    }
    return out
  }, [semanas])

  const borda = impressao ? 'border-slate-300' : 'border-slate-200 dark:border-slate-700'
  const bordaLeve = impressao ? 'border-slate-200' : 'border-slate-100 dark:border-slate-800'
  const fundoNome = impressao ? 'bg-white' : 'sticky left-0 z-20 bg-white dark:bg-slate-900'

  return (
    <div style={impressao ? undefined : { minWidth: colNome + total * colSemana }}>
      <div className={clsx('grid border-b', borda, impressao ? 'bg-slate-100' : 'bg-slate-50 dark:bg-slate-900/60')} style={{ gridTemplateColumns: cols }}>
        <div className={clsx('row-span-2 border-r', borda, impressao ? 'bg-slate-100' : 'sticky left-0 z-20 bg-slate-50 dark:bg-slate-900')} />
        {grupos.map((g, i) => (
          <div key={i} className={clsx('truncate border-r px-1.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider', borda, impressao ? 'text-slate-700' : 'text-slate-600 dark:text-slate-300')} style={{ gridColumn: `span ${g.n}` }}>{g.mes}</div>
        ))}
        {semanas.map((s) => (
          <div key={s} title={`Semana de ${textoSemana(s)}`}
            className={clsx('truncate border-r border-t py-1 text-center tabular-nums', borda, impressao ? 'text-[9px]' : 'text-[11px]', s === hoje && !impressao ? 'bg-brand font-bold text-white' : 'text-slate-500')}>{diaMes(s)}</div>
        ))}
      </div>

      {devs.map((d) => {
        const meus = itens.filter((i) => i.user_id === d.id)
          .map((it) => ({ it, a: Math.max(0, difSemanas(inicio, it.semana_inicio)), b: Math.min(total - 1, difSemanas(inicio, it.semana_fim)) }))
          .sort((x, y) => x.a - y.a || y.b - x.b)
        // Itens que se cruzam vão para faixas diferentes.
        const fimFaixa: number[] = []
        const postos = meus.map((m) => {
          let f = fimFaixa.findIndex((e) => e < m.a)
          if (f < 0) { f = fimFaixa.length; fimFaixa.push(m.b) } else fimFaixa[f] = m.b
          return { ...m, faixa: f }
        })
        const editavel = !impressao && Boolean(podeEditarLinha?.(d.id))
        const nFaixas = Math.max(1, fimFaixa.length + (editavel ? 1 : 0))
        return (
          <div key={d.id} className={clsx('grid border-b', bordaLeve, impressao && 'break-inside-avoid')}
            style={{ gridTemplateColumns: cols, gridTemplateRows: `repeat(${nFaixas}, ${impressao ? 24 : LINHA}px)`, rowGap: 4, paddingBlock: 4 }}>
            <div className={clsx('flex flex-col justify-center border-r px-2', borda, fundoNome)} style={{ gridColumn: 1, gridRow: `1 / span ${nFaixas}`, marginBlock: -4 }}>
              <span className={clsx('truncate font-medium', impressao ? 'text-[11px] text-slate-900' : 'text-sm')}>{d.nome}</span>
              <span className="text-[10px] text-slate-500">{meus.length} {meus.length === 1 ? 'item' : 'itens'}</span>
            </div>
            {semanas.map((s, i) => impressao
              ? <div key={s} className={clsx('border-r', bordaLeve)} style={{ gridColumn: i + 2, gridRow: `1 / span ${nFaixas}`, marginBlock: -4 }} />
              : (
                <button key={s} type="button" disabled={!editavel} tabIndex={-1}
                  aria-label={editavel ? `Novo item para ${d.nome} na semana de ${textoSemana(s)}` : undefined}
                  onClick={() => onNovo?.(d.id, s)}
                  className={clsx('border-r', bordaLeve, s === hoje && 'bg-brand/5 dark:bg-brand/10', editavel && 'cursor-cell hover:bg-brand/10')}
                  style={{ gridColumn: i + 2, gridRow: `1 / span ${nFaixas}`, marginBlock: -4 }} />
              ))}
            {postos.map(({ it, a, b, faixa }) => {
              const cor = corDoProjeto(it.project_id)
              const proj = it.project_id ? nomeProjeto.get(it.project_id) : null
              const Tag = impressao ? 'div' : 'button'
              return (
                <Tag key={it.id} {...(impressao ? {} : { type: 'button' as const, onClick: () => onAbrir?.(it) })}
                  title={`${it.titulo}${proj ? ` · ${proj}` : ''} · ${SITUACAO_LABEL[it.situacao]} · ${textoPeriodo(it.semana_inicio, it.semana_fim)}${it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}`}
                  className={clsx('z-10 mx-0.5 flex min-w-0 items-center gap-1 overflow-hidden rounded-md px-1.5 text-left font-medium text-white shadow-sm',
                    impressao ? 'text-[9px]' : 'text-[11px] transition hover:brightness-110',
                    it.situacao === 'feito' && 'opacity-60', it.situacao === 'adiado' && 'opacity-50 line-through',
                    it.situacao === 'em_andamento' && 'ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900',
                    it.semana_inicio < inicio && 'rounded-l-none', it.semana_fim > fim && 'rounded-r-none')}
                  style={{ gridColumn: `${a + 2} / ${b + 3}`, gridRow: faixa + 1, background: cor, ['--tw-ring-color' as string]: cor }}>
                  {it.situacao === 'feito' && <Check size={impressao ? 9 : 12} className="shrink-0" />}
                  <span className="truncate">{it.titulo}</span>
                </Tag>
              )
            })}
          </div>
        )
      })}
      {devs.length === 0 && <p className="p-6 text-sm text-slate-500">Nenhum usuário com perfil TI ou Admin.</p>}
    </div>
  )
}
