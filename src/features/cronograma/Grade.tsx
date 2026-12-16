import { useEffect, useMemo, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import clsx from 'clsx'
import { formatHours } from '@/lib/utils'
import { SITUACAO_LABEL, corDoProjeto, diaDaSemana, diaMes, segundaDe, somaDias, textoPeriodo, textoSemana, type Coluna } from './semanas'
import type { CronogramaItem } from '@/types/database.types'

interface Props {
  cols: Coluna[]
  /** 'dia': uma coluna por dia útil; 'semana': uma coluna por semana (PDF de períodos longos). */
  modo: 'dia' | 'semana'
  itens: CronogramaItem[]
  devs: { id: string; nome: string }[]
  hoje: string
  nomeProjeto: Map<string, string>
  /** Largura mínima de cada coluna (px). 0 = divide a largura disponível. */
  largura: number
  /** Altura de cada faixa de itens (px). */
  altura: number
  /** Versão para o PDF: sem interação e sem cores de tema escuro. */
  impressao?: boolean
  podeEditarLinha?: (userId: string) => boolean
  /** Dias escolhidos arrastando na linha da pessoa (ou clicando no cabeçalho da semana). */
  onSelecionar?: (userId: string, ini: string, fim: string) => void
  onSemana?: (ini: string, fim: string) => void
  onAbrir?: (it: CronogramaItem) => void
}

interface Selecao { userId: string; a: number; b: number }

/** Grade do cronograma: uma linha por pessoa, colunas de dias (ou semanas), blocos por item. */
export function Grade({ cols, modo, itens, devs, hoje, nomeProjeto, largura, altura, impressao, podeEditarLinha, onSelecionar, onSemana, onAbrir }: Props) {
  const total = cols.length
  const inicio = cols[0]!.ini
  const fim = cols[total - 1]!.fim
  const colNome = impressao ? 110 : 180
  const gridCols = `${colNome}px repeat(${total}, minmax(${largura}px, 1fr))`
  const compacto = altura < 40

  // ---------- seleção arrastando ----------
  const [sel, setSel] = useState<Selecao | null>(null)
  const selRef = useRef<Selecao | null>(null)
  selRef.current = sel
  useEffect(() => {
    if (!sel) return
    const mover = (e: PointerEvent) => {
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-col]')
      const atual = selRef.current
      if (!el || !atual || el.dataset.user !== atual.userId) return
      const b = Number(el.dataset.col)
      if (b !== atual.b) setSel({ ...atual, b })
    }
    const soltar = () => {
      const s = selRef.current
      setSel(null)
      if (!s) return
      const a = Math.min(s.a, s.b), b = Math.max(s.a, s.b)
      onSelecionar?.(s.userId, cols[a]!.ini, cols[b]!.fim)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar, { once: true })
    return () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar) }
    // Os ouvintes valem do clique até soltar; só dependem de haver seleção.
  }, [sel !== null]) // eslint-disable-line

  // ---------- cabeçalho ----------
  const grupos = (chave: (c: Coluna) => string) => {
    const out: { k: string; n: number; c: Coluna; i: number }[] = []
    cols.forEach((c, i) => {
      const k = chave(c)
      const last = out[out.length - 1]
      if (last && last.k === k) last.n++
      else out.push({ k, n: 1, c, i })
    })
    return out
  }
  const meses = useMemo(() => grupos((c) => {
    const ref = modo === 'dia' ? c.ini : somaDias(c.ini, 3)
    return new Date(`${ref}T00:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  }), [cols, modo]) // eslint-disable-line
  const semanas = useMemo(() => (modo === 'dia' ? grupos((c) => segundaDe(c.ini)) : []), [cols, modo]) // eslint-disable-line

  const borda = impressao ? 'border-slate-300' : 'border-slate-200 dark:border-slate-700'
  const bordaLeve = impressao ? 'border-slate-200' : 'border-slate-100 dark:border-slate-800'
  // Linha mais forte no fim de cada semana (sexta), para separar as semanas.
  const fimSemana = (c: Coluna) => modo === 'dia' && diaDaSemana(c.ini) === 'sex'
  const contemHoje = (c: Coluna) => !impressao && hoje >= c.ini && hoje <= c.fim
  const borderCol = (c: Coluna) => clsx('border-r', fimSemana(c) ? (impressao ? 'border-r-slate-400' : 'border-r-slate-300 dark:border-r-slate-600') : bordaLeve)

  const indice = (it: CronogramaItem) => {
    let a = cols.findIndex((c) => c.fim >= it.data_inicio)
    let b = -1
    for (let i = total - 1; i >= 0; i--) if (cols[i]!.ini <= it.data_fim) { b = i; break }
    if (a < 0) a = total
    return { a, b }
  }

  const cabecalho = clsx('truncate border-r px-1.5 py-1', borda)
  return (
    <div style={impressao ? undefined : { minWidth: colNome + total * largura }} className="select-none">
      <div className={clsx('grid border-b', borda, impressao ? 'bg-slate-100' : 'bg-slate-50 dark:bg-slate-900/60')} style={{ gridTemplateColumns: gridCols }}>
        <div className={clsx('border-r', borda, impressao ? 'bg-slate-100' : 'sticky left-0 z-20 bg-slate-50 dark:bg-slate-900')} style={{ gridColumn: 1, gridRow: `1 / span ${modo === 'dia' ? 3 : 2}` }} />
        {meses.map((g) => (
          <div key={g.k} className={clsx(cabecalho, 'font-mono text-[11px] font-semibold uppercase tracking-wider', impressao ? 'text-slate-700' : 'text-slate-600 dark:text-slate-300')}
            style={{ gridColumn: `${g.i + 2} / span ${g.n}`, gridRow: 1 }}>{g.k}</div>
        ))}
        {semanas.map((g) => {
          const sexta = cols[g.i + g.n - 1]!.fim
          const Tag = onSemana && !impressao ? 'button' : 'div'
          return (
            <Tag key={g.k} {...(Tag === 'button' ? { type: 'button' as const, onClick: () => onSemana!(g.c.ini, sexta), title: `Novo item na semana de ${textoSemana(g.k)}` } : {})}
              className={clsx(cabecalho, 'border-t text-left text-[11px] text-slate-600 dark:text-slate-300', Tag === 'button' && 'transition hover:bg-brand/10 hover:text-brand')}
              style={{ gridColumn: `${g.i + 2} / span ${g.n}`, gridRow: 2 }}>Semana {diaMes(g.k)}</Tag>
          )
        })}
        {cols.map((c, i) => (
          <div key={c.ini} title={modo === 'dia' ? `${diaDaSemana(c.ini)} ${diaMes(c.ini)}` : `Semana de ${textoSemana(c.ini)}`}
            className={clsx(borderCol(c), 'border-t py-1 text-center leading-tight tabular-nums', borda,
              contemHoje(c) ? 'bg-brand font-bold text-white' : 'text-slate-500')}
            style={{ gridColumn: i + 2, gridRow: modo === 'dia' ? 3 : 2 }}>
            {modo === 'dia'
              ? <><span className="block text-[10px] uppercase">{largura >= 50 || impressao ? diaDaSemana(c.ini) : diaDaSemana(c.ini)[0]}</span><span className={impressao ? 'text-[9px]' : 'text-xs'}>{c.ini.slice(8)}</span></>
              : <span className="text-[9px]">{diaMes(c.ini)}</span>}
          </div>
        ))}
      </div>

      {devs.map((d) => {
        const meus = itens.filter((i) => i.user_id === d.id)
          .map((it) => ({ it, ...indice(it) })).filter((m) => m.a <= m.b)
          .sort((x, y) => x.a - y.a || y.b - x.b)
        // Itens que se cruzam vão para faixas diferentes.
        const fimFaixa: number[] = []
        const postos = meus.map((m) => {
          let f = fimFaixa.findIndex((e) => e < m.a)
          if (f < 0) { f = fimFaixa.length; fimFaixa.push(m.b) } else fimFaixa[f] = m.b
          return { ...m, faixa: f }
        })
        const editavel = !impressao && Boolean(podeEditarLinha?.(d.id))
        const nFaixas = Math.max(impressao ? 1 : 2, fimFaixa.length + (editavel ? 1 : 0))
        const minhaSel = sel && sel.userId === d.id ? { a: Math.min(sel.a, sel.b), b: Math.max(sel.a, sel.b) } : null
        return (
          <div key={d.id} className={clsx('grid border-b', borda, impressao && 'break-inside-avoid')}
            style={{ gridTemplateColumns: gridCols, gridTemplateRows: `repeat(${nFaixas}, ${altura}px)`, rowGap: 4, paddingBlock: 6 }}>
            <div className={clsx('flex flex-col justify-center border-r px-3', borda, impressao ? 'bg-white' : 'sticky left-0 z-20 bg-white dark:bg-slate-900')}
              style={{ gridColumn: 1, gridRow: `1 / span ${nFaixas}`, marginBlock: -6 }}>
              <span className={clsx('truncate font-semibold', impressao ? 'text-[11px] text-slate-900' : 'text-sm')}>{d.nome}</span>
              <span className="text-[11px] text-slate-500">{meus.length} {meus.length === 1 ? 'item' : 'itens'}</span>
            </div>
            {cols.map((c, i) => (
              <div key={c.ini} data-col={i} data-user={d.id}
                onPointerDown={editavel ? (e) => { if (e.button === 0) { e.preventDefault(); setSel({ userId: d.id, a: i, b: i }) } } : undefined}
                className={clsx(borderCol(c), contemHoje(c) && 'bg-brand/5 dark:bg-brand/10', editavel && 'cursor-cell hover:bg-brand/10')}
                style={{ gridColumn: i + 2, gridRow: `1 / span ${nFaixas}`, marginBlock: -6 }} />
            ))}
            {minhaSel && (
              <div className="pointer-events-none z-10 rounded-md border-2 border-dashed border-brand bg-brand/20"
                style={{ gridColumn: `${minhaSel.a + 2} / ${minhaSel.b + 3}`, gridRow: `1 / span ${nFaixas}` }} />
            )}
            {postos.map(({ it, a, b, faixa }) => {
              const cor = corDoProjeto(it.project_id)
              const proj = it.project_id ? nomeProjeto.get(it.project_id) : null
              const Tag = impressao ? 'div' : 'button'
              return (
                <Tag key={it.id} {...(impressao ? {} : { type: 'button' as const, onClick: () => onAbrir?.(it), onPointerDown: (e: React.PointerEvent) => e.stopPropagation() })}
                  title={`${it.titulo}${proj ? ` · ${proj}` : ''} · ${SITUACAO_LABEL[it.situacao]} · ${textoPeriodo(it.data_inicio, it.data_fim)}${it.horas_previstas ? ` · ${formatHours(it.horas_previstas)}` : ''}`}
                  className={clsx('z-10 mx-0.5 flex min-w-0 flex-col justify-center overflow-hidden rounded-md px-2 text-left text-white shadow-sm',
                    impressao ? 'text-[9px]' : 'transition hover:brightness-110',
                    it.situacao === 'feito' && 'opacity-60', it.situacao === 'adiado' && 'opacity-50 line-through',
                    it.situacao === 'em_andamento' && 'ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900',
                    it.data_inicio < inicio && 'rounded-l-none', it.data_fim > fim && 'rounded-r-none')}
                  style={{ gridColumn: `${a + 2} / ${b + 3}`, gridRow: faixa + 1, background: cor, ['--tw-ring-color' as string]: cor }}>
                  <span className={clsx('flex min-w-0 items-center gap-1 font-semibold', !impressao && 'text-xs')}>
                    {it.situacao === 'feito' && <Check size={impressao ? 9 : 12} className="shrink-0" />}
                    <span className="truncate">{it.titulo}</span>
                  </span>
                  {!compacto && !impressao && proj && <span className="truncate text-[11px] text-white/85">{proj}</span>}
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
