import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useAllStages } from '@/features/projects/api'
import { Check, Circle, Users } from 'lucide-react'
import clsx from 'clsx'
import { formatHours } from '@/lib/utils'
import { ESTADO_CLASS, ESTADO_COR, ESTADO_LABEL, corDoProjeto, diasUteis, estadoDo, diaDaSemana, diaMes, pessoasDo, segundaDe, somaDias, somaUteis, textoPeriodo, textoSemana, type Coluna } from './semanas'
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
  /** Quem pode mexer no item (dono, quem divide com ele ou admin). */
  podeEditarItem?: (it: CronogramaItem) => boolean
  /** Dias escolhidos arrastando na linha da pessoa (ou clicando no cabeçalho da semana). */
  onSelecionar?: (userId: string, ini: string, fim: string) => void
  onSemana?: (ini: string, fim: string) => void
  onAbrir?: (it: CronogramaItem) => void
  /** Mudança feita direto na grade: mover, esticar ou concluir. */
  onAlterar?: (it: CronogramaItem, patch: Alteracao) => void
  /** Colunas que estão na tela (com folga): só elas contam para a altura das linhas. */
  janela?: { a: number; b: number }
}

export type Alteracao = Partial<Pick<CronogramaItem, 'user_id' | 'outros' | 'data_inicio' | 'data_fim' | 'situacao'>>

interface Selecao { userId: string; a: number; b: number }

/** Bloco sendo arrastado: mover (dias e/ou pessoa) ou esticar uma das pontas. */
interface Arraste { it: CronogramaItem; tipo: 'mover' | 'ini' | 'fim'; col0: number; user0: string; x0: number; y0: number; col: number; user: string; moveu: boolean }

/** Coluna e pessoa debaixo do ponteiro (olha por baixo dos blocos). */
function alvo(x: number, y: number) {
  for (const el of document.elementsFromPoint(x, y)) {
    const h = el as HTMLElement
    if (h.dataset?.col !== undefined && h.dataset.user) return { col: Number(h.dataset.col), user: h.dataset.user }
  }
  return null
}

/** Para onde o bloco vai, pelo arraste atual. */
function destino(a: Arraste) {
  const delta = a.col - a.col0
  const { it } = a
  // "para": em qual linha (pessoa) o bloco cai. Esticar não troca de pessoa.
  if (a.tipo === 'mover') return { para: a.user, data_inicio: somaUteis(it.data_inicio, delta), data_fim: somaUteis(it.data_fim, delta) }
  if (a.tipo === 'ini') { const ini = somaUteis(it.data_inicio, delta); return { para: a.user0, data_inicio: ini > it.data_fim ? it.data_fim : ini, data_fim: it.data_fim } }
  const fim = somaUteis(it.data_fim, delta)
  return { para: a.user0, data_inicio: it.data_inicio, data_fim: fim < it.data_inicio ? it.data_inicio : fim }
}

/** Grade do cronograma: uma linha por pessoa, colunas de dias (ou semanas), blocos por item. */
/** Tela estreita (celular), acompanhando quando gira o aparelho. */
const mqCelular = '(max-width: 639px)'
function useCelular() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(mqCelular); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
    () => window.matchMedia(mqCelular).matches,
  )
}

export function Grade({ cols, modo, itens, devs, hoje, nomeProjeto, largura, altura, impressao, podeEditarLinha, podeEditarItem, onSelecionar, onSemana, onAbrir, onAlterar, janela }: Props) {
  const etapas = useAllStages().data
  const nomeEtapa = useMemo(() => new Map((etapas ?? []).map((e) => [e.id, e.nome])), [etapas])
  const nomeDe = (id: string) => devs.find((x) => x.id === id)?.nome ?? 'Usuário removido'

  // ---------- cartão ao passar o mouse ----------
  const [cartao, setCartao] = useState<{ it: CronogramaItem; r: DOMRect } | null>(null)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  const mostrar = (it: CronogramaItem, el: HTMLElement) => { clearTimeout(espera.current); espera.current = setTimeout(() => setCartao({ it, r: el.getBoundingClientRect() }), 150) }
  const esconder = () => { clearTimeout(espera.current); setCartao(null); setFoco(null) }
  // Tarefa sob o mouse: os dias dela acendem no cabeçalho e nas colunas.
  const [foco, setFoco] = useState<CronogramaItem | null>(null)
  useEffect(() => () => clearTimeout(espera.current), [])
  const total = cols.length
  const inicio = cols[0]!.ini
  const fim = cols[total - 1]!.fim
  const celular = useCelular()
  // No celular a coluna dos nomes fica estreita para sobrar espaço para os dias.
  const colNome = impressao ? 110 : celular ? 96 : 180
  // Na tela cada dia tem largura fixa (a grade rola de lado); no PDF as colunas dividem a folha.
  const gridCols = largura ? `${colNome}px repeat(${total}, ${largura}px)` : `${colNome}px repeat(${total}, minmax(0, 1fr))`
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

  // ---------- arrastar e esticar blocos ----------
  const [arr, setArr] = useState<Arraste | null>(null)
  const arrRef = useRef<Arraste | null>(null)
  arrRef.current = arr
  /** linha = pessoa da linha onde o bloco foi pego (numa tarefa dividida, só ela troca). */
  function comecarArraste(e: React.PointerEvent, it: CronogramaItem, tipo: Arraste['tipo'], linha: string) {
    // No toque o dedo rola a grade; arrastar fica para o mouse. O toque só abre o item.
    if (e.button !== 0 || e.pointerType === 'touch') return
    esconder()
    e.stopPropagation()
    e.preventDefault()
    const t = alvo(e.clientX, e.clientY)
    if (!t) return
    setArr({ it, tipo, col0: t.col, user0: linha, x0: e.clientX, y0: e.clientY, col: t.col, user: linha, moveu: false })
  }
  useEffect(() => {
    if (!arr) return
    const mover = (e: PointerEvent) => {
      const a = arrRef.current
      if (!a) return
      const t = alvo(e.clientX, e.clientY)
      const col = t ? t.col : a.col
      const user = a.tipo === 'mover' && t && podeEditarLinha?.(t.user) ? t.user : a.user
      const moveu = a.moveu || Math.abs(e.clientX - a.x0) + Math.abs(e.clientY - a.y0) > 5
      if (col !== a.col || user !== a.user || moveu !== a.moveu) setArr({ ...a, col, user, moveu })
    }
    const soltar = () => {
      const a = arrRef.current
      setArr(null)
      if (!a) return
      if (!a.moveu) { if (a.tipo === 'mover') onAbrir?.(a.it); return }
      const d = destino(a)
      const patch: Alteracao = {}
      if (d.para !== a.user0) {
        const pessoas = [...new Set(pessoasDo(a.it).map((p) => (p === a.user0 ? d.para : p)))]
        if (pessoas[0] !== a.it.user_id) patch.user_id = pessoas[0]
        patch.outros = pessoas.slice(1)
      }
      if (d.data_inicio !== a.it.data_inicio) patch.data_inicio = d.data_inicio
      if (d.data_fim !== a.it.data_fim) patch.data_fim = d.data_fim
      if (Object.keys(patch).length) onAlterar?.(a.it, patch)
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar, { once: true })
    return () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar) }
  }, [arr !== null]) // eslint-disable-line
  const previa = arr?.moveu ? { ...arr.it, ...destino(arr) } : null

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
  const borderCol = (c: Coluna) => fimSemana(c)
    ? clsx('border-r-2', impressao ? 'border-r-slate-400' : 'border-r-slate-300 dark:border-r-slate-600')
    : clsx('border-r', bordaLeve)
  // Semanas alternam um fundo levemente mais escuro, para o olho achar a semana de cada bloco.
  const semanaPar = (c: Coluna) => modo === 'dia' && Math.round(new Date(`${segundaDe(c.ini)}T12:00:00Z`).getTime() / 604800000) % 2 === 0
  const listra = impressao ? 'bg-slate-50' : 'bg-slate-100/70 dark:bg-slate-800/40'
  const naFoco = (c: Coluna) => Boolean(foco) && !impressao && c.fim >= foco!.data_inicio && c.ini <= foco!.data_fim

  const indice = (it: CronogramaItem) => {
    let a = cols.findIndex((c) => c.fim >= it.data_inicio)
    let b = -1
    for (let i = total - 1; i >= 0; i--) if (cols[i]!.ini <= it.data_fim) { b = i; break }
    if (a < 0) a = total
    return { a, b }
  }

  // overflow-clip (e não hidden) para o rótulo poder grudar na esquerda enquanto a grade rola.
  const cabecalho = clsx('overflow-clip whitespace-nowrap border-r px-1.5 py-1', borda)
  const rotulo = (t: string) => impressao ? t : <span className="sticky" style={{ left: colNome + 8 }}>{t}</span>
  return (
    <div style={impressao ? undefined : { minWidth: colNome + total * largura }} className={clsx('select-none', arr?.moveu && (arr.tipo === 'mover' ? 'cursor-grabbing' : 'cursor-ew-resize'))}>
      <div className={clsx('grid border-b', borda, impressao ? 'bg-slate-100' : 'sticky top-0 z-30 bg-slate-50 dark:bg-slate-900')} style={{ gridTemplateColumns: gridCols }} data-cabecalho>
        <div className={clsx('border-r', borda, impressao ? 'bg-slate-100' : 'sticky left-0 z-20 bg-slate-50 dark:bg-slate-900')} style={{ gridColumn: 1, gridRow: `1 / span ${modo === 'dia' ? 3 : 2}` }} />
        {meses.map((g) => (
          <div key={g.k} className={clsx(cabecalho, 'font-mono text-[11px] font-semibold uppercase tracking-wider', impressao ? 'text-slate-700' : 'text-slate-600 dark:text-slate-300')}
            style={{ gridColumn: `${g.i + 2} / span ${g.n}`, gridRow: 1 }}>{rotulo(g.k)}</div>
        ))}
        {semanas.map((g) => {
          const sexta = cols[g.i + g.n - 1]!.fim
          const Tag = onSemana && !impressao ? 'button' : 'div'
          return (
            <Tag key={g.k} {...(Tag === 'button' ? { type: 'button' as const, onClick: () => onSemana!(g.c.ini, sexta), title: `Novo item na semana de ${textoSemana(g.k)}` } : {})}
              className={clsx(cabecalho, 'border-t text-left text-[11px] text-slate-600 dark:text-slate-300', Tag === 'button' && 'transition hover:bg-brand/10 hover:text-brand')}
              style={{ gridColumn: `${g.i + 2} / span ${g.n}`, gridRow: 2 }}>{rotulo(`Semana ${textoSemana(g.k)}`)}</Tag>
          )
        })}
        {cols.map((c, i) => (
          <div key={c.ini} title={modo === 'dia' ? `${diaDaSemana(c.ini)} ${diaMes(c.ini)}` : `Semana de ${textoSemana(c.ini)}`}
            className={clsx(borderCol(c), 'border-t py-1 text-center leading-tight tabular-nums', borda,
              contemHoje(c) ? 'bg-brand font-bold text-white' : naFoco(c) ? 'bg-brand/15 font-semibold text-brand' : clsx('text-slate-600 dark:text-slate-300', semanaPar(c) && listra))}
            style={{ gridColumn: i + 2, gridRow: modo === 'dia' ? 3 : 2 }}>
            {modo === 'dia'
              ? <><span className="block text-[10px] uppercase">{largura >= 50 || impressao ? diaDaSemana(c.ini) : diaDaSemana(c.ini)[0]}</span><span className={impressao ? 'text-[9px]' : 'text-sm font-semibold'}>{c.ini.slice(8)}</span></>
              : <span className="text-[9px]">{diaMes(c.ini)}</span>}
          </div>
        ))}
      </div>

      {devs.map((d) => {
        const meus = itens.filter((i) => pessoasDo(i).includes(d.id))
          .map((it) => ({ it, ...indice(it) }))
          // Só o que aparece na tela (com folga) ocupa faixa: a linha não fica alta por causa de outros meses.
          .filter((m) => m.a <= m.b && (!janela || (m.b >= janela.a && m.a <= janela.b)))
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
            <div data-nome className={clsx('flex flex-col justify-center border-r px-3', borda, impressao ? 'bg-white' : 'sticky left-0 z-20 bg-white dark:bg-slate-900')}
              style={{ gridColumn: 1, gridRow: `1 / span ${nFaixas}`, marginBlock: -6 }}>
              <span className={clsx('truncate font-semibold', impressao ? 'text-[11px] text-slate-900' : 'text-sm')}>{d.nome}</span>
              <span className="text-[11px] text-slate-500">{meus.length} {meus.length === 1 ? 'item' : 'itens'}{janela ? ' na tela' : ''}</span>
            </div>
            {cols.map((c, i) => (
              <div key={c.ini} data-col={i} data-user={d.id}
                onPointerDown={editavel ? (e) => { if (e.button === 0 && e.pointerType !== 'touch') { e.preventDefault(); setSel({ userId: d.id, a: i, b: i }) } } : undefined}
                className={clsx(borderCol(c), contemHoje(c) ? 'bg-brand/5 dark:bg-brand/10' : naFoco(c) ? 'bg-brand/[0.07]' : semanaPar(c) && listra, editavel && 'cursor-cell hover:bg-brand/10')}
                style={{ gridColumn: i + 2, gridRow: `1 / span ${nFaixas}`, marginBlock: -6 }} />
            ))}
            {minhaSel && (
              <div className="pointer-events-none z-10 rounded-md border-2 border-dashed border-brand bg-brand/20"
                style={{ gridColumn: `${minhaSel.a + 2} / ${minhaSel.b + 3}`, gridRow: `1 / span ${nFaixas}` }} />
            )}
            {previa && previa.para === d.id && (() => {
              const { a, b } = indice(previa)
              if (a > b) return null
              return (
                <div className="pointer-events-none z-20 flex items-center overflow-hidden rounded-md border-2 border-dashed border-brand bg-brand/15 px-2 text-xs font-semibold text-brand"
                  style={{ gridColumn: `${a + 2} / ${b + 3}`, gridRow: `1 / span ${nFaixas}` }}>
                  <span className="truncate">{textoPeriodo(previa.data_inicio, previa.data_fim)}</span>
                </div>
              )
            })()}
            {postos.map(({ it, a, b, faixa }) => {
              // Cor do bloco = situação (verde feito, azul em andamento, laranja a fazer, vermelho atrasado); faixa à esquerda = projeto.
              const estado = estadoDo(it)
              const cor = ESTADO_COR[estado]
              const corProj = corDoProjeto(it.project_id)
              const proj = it.project_id ? nomeProjeto.get(it.project_id) : null
              const Tag = impressao ? 'div' : 'button'
              const mexe = !impressao && Boolean(onAlterar) && Boolean(podeEditarItem?.(it))
              const feito = it.situacao === 'concluido'
              const com = pessoasDo(it).filter((p) => p !== d.id).map((p) => (devs.find((x) => x.id === p)?.nome ?? '').split(' ')[0]).filter(Boolean)
              const comTexto = com.length ? `com ${com.join(' e ')}` : ''
              return (
                <Tag key={it.id} {...(impressao ? {} : {
                  type: 'button' as const,
                  // Clique pelo teclado (detail 0) abre; com o mouse quem decide é o soltar do arraste.
                  onClick: (e: React.MouseEvent) => { if (e.detail === 0) onAbrir?.(it) },
                  onPointerDown: (e: React.PointerEvent) => mexe ? comecarArraste(e, it, 'mover', d.id) : e.stopPropagation(),
                  onPointerUp: (e: React.PointerEvent) => { if (!mexe || e.pointerType === 'touch') onAbrir?.(it) },
                  onMouseEnter: (e: React.MouseEvent<HTMLElement>) => { if (!arr) { setFoco(it); mostrar(it, e.currentTarget) } },
                  onMouseLeave: esconder,
                  'aria-label': `${it.titulo} · ${ESTADO_LABEL[estado]} · ${textoPeriodo(it.data_inicio, it.data_fim)}`,
                })}
                  title={impressao ? `${it.titulo}${proj ? ` · ${proj}` : ''}` : undefined}
                  className={clsx('group relative z-10 mx-0.5 flex min-w-0 flex-col justify-center overflow-hidden rounded-md px-2 text-left text-white shadow-sm',
                    impressao ? 'text-[9px]' : 'transition hover:brightness-110', mexe && 'cursor-grab', arr?.moveu && arr.it.id === it.id && arr.user0 === d.id && 'opacity-30',
                    it.situacao === 'em_pausa' && 'line-through',
                    it.data_inicio < inicio && 'rounded-l-none', it.data_fim > fim && 'rounded-r-none')}
                  style={{ gridColumn: `${a + 2} / ${b + 3}`, gridRow: faixa + 1, background: cor, boxShadow: it.project_id ? `inset 5px 0 0 ${corProj}` : undefined, paddingLeft: it.project_id ? 12 : undefined }}>
                  <span className={clsx('flex min-w-0 items-center gap-1 font-semibold', !impressao && 'text-xs')}>
                    {it.situacao === 'concluido' && <Check size={impressao ? 9 : 12} className="shrink-0" />}
                    {com.length > 0 && <Users size={impressao ? 9 : 12} className="shrink-0" aria-label={comTexto} />}
                    <span className="truncate">{it.titulo}</span>
                  </span>
                  {!compacto && !impressao && <span className="truncate text-[11px] text-white/85">{[textoPeriodo(it.data_inicio, it.data_fim), it.horas_previstas ? formatHours(it.horas_previstas) : '', comTexto].filter(Boolean).join(' · ')}</span>}
                  {mexe && (
                    <>
                      <span aria-hidden className="absolute inset-y-0 left-0 w-2 cursor-ew-resize opacity-0 transition group-hover:bg-white/40 group-hover:opacity-100"
                        onPointerDown={(e) => comecarArraste(e, it, 'ini', d.id)} />
                      <span aria-hidden className="absolute inset-y-0 right-0 w-2 cursor-ew-resize opacity-0 transition group-hover:bg-white/40 group-hover:opacity-100"
                        onPointerDown={(e) => comecarArraste(e, it, 'fim', d.id)} />
                      <span role="checkbox" aria-checked={feito} aria-label={feito ? 'Desmarcar como concluído' : 'Marcar como concluído'} title={feito ? 'Desmarcar como concluído' : 'Marcar como concluído'}
                        className={clsx('absolute right-2.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-black/25 transition hover:bg-black/40',
                          'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100')}
                        onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); onAlterar?.(it, { situacao: feito ? 'a_fazer' : 'concluido' }) }}>
                        {feito ? <Check size={12} /> : <Circle size={11} />}
                      </span>
                    </>
                  )}
                </Tag>
              )
            })}
          </div>
        )
      })}
      {devs.length === 0 && <p className="p-6 text-sm text-slate-500">Nenhum usuário com perfil TI ou Admin.</p>}
      {cartao && !impressao && createPortal(<Cartao it={cartao.it} r={cartao.r} projeto={cartao.it.project_id ? nomeProjeto.get(cartao.it.project_id) : undefined}
        etapa={cartao.it.stage_id ? nomeEtapa.get(cartao.it.stage_id) : undefined} pessoas={pessoasDo(cartao.it).map(nomeDe)} />, document.body)}
    </div>
  )
}

/** Cartão com tudo da tarefa, perto do bloco (embaixo, ou em cima se não couber). */
function Cartao({ it, r, projeto, etapa, pessoas }: { it: CronogramaItem; r: DOMRect; projeto?: string; etapa?: string; pessoas: string[] }) {
  const estado = estadoDo(it)
  const larg = 320
  const left = Math.max(8, Math.min(r.left, window.innerWidth - larg - 8))
  const embaixo = r.bottom + 220 < window.innerHeight
  const uteis = diasUteis(it.data_inicio, it.data_fim)
  return (
    <div role="tooltip" className="pointer-events-none fixed z-50 animate-fade-in rounded-xl border border-slate-200 bg-white p-3.5 text-sm text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      style={{ left, width: larg, ...(embaixo ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) }}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className={clsx('font-semibold leading-snug', it.situacao === 'em_pausa' && 'line-through')}>{it.titulo}</p>
        <span className={clsx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', ESTADO_CLASS[estado])}>{ESTADO_LABEL[estado]}</span>
      </div>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1 text-xs">
        <dt className="text-slate-500">Projeto</dt>
        <dd className="flex min-w-0 items-center gap-1.5"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: corDoProjeto(it.project_id) }} /><span className="truncate">{projeto ?? 'Sem projeto'}</span></dd>
        {etapa && <><dt className="text-slate-500">Etapa</dt><dd className="truncate">{etapa}</dd></>}
        <dt className="text-slate-500">Período</dt>
        <dd>{textoPeriodo(it.data_inicio, it.data_fim)} · {uteis} {uteis === 1 ? 'dia útil' : 'dias úteis'}</dd>
        <dt className="text-slate-500">{pessoas.length > 1 ? 'Pessoas' : 'Pessoa'}</dt>
        <dd>{pessoas.join(', ')}</dd>
        {it.horas_previstas !== null && <><dt className="text-slate-500">Horas</dt><dd>{formatHours(it.horas_previstas)}</dd></>}
      </dl>
      {it.descricao && <p className="mt-2 line-clamp-3 border-t border-slate-100 pt-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">{it.descricao}</p>}
    </div>
  )
}
