import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Grade, type Alteracao } from './Grade'
import type { Coluna } from './semanas'
import type { CronogramaItem } from '@/types/database.types'

const COL_NOME = 180

interface Props {
  cols: Coluna[]
  itens: CronogramaItem[]
  devs: { id: string; nome: string }[]
  hoje: string
  nomeProjeto: Map<string, string>
  /** Quantos dias úteis cabem na largura da tela (zoom). */
  diasVisiveis: number
  altura: number
  /** Primeiro dia visível; muda quando a pessoa rola. */
  ancora: string
  onAncora: (dia: string) => void
  /** Muda a cada "Hoje"/setas: rola até a âncora. */
  pulo: number
  /** Chegou perto da ponta: o pai acrescenta semanas. */
  onBorda: (lado: 'antes' | 'depois') => void
  cheia?: boolean
  podeEditarLinha: (userId: string) => boolean
  podeEditarItem: (it: CronogramaItem) => boolean
  onSelecionar: (userId: string, ini: string, fim: string) => void
  onSemana?: (ini: string, fim: string) => void
  onAbrir: (it: CronogramaItem) => void
  onAlterar: (it: CronogramaItem, patch: Alteracao) => void
}

/** Grade que rola de lado sem fim: as semanas e os meses vão aparecendo conforme se arrasta. */
export function LinhaDoTempo({ cols, diasVisiveis, ancora, onAncora, pulo, onBorda, cheia, podeEditarLinha, ...grade }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [largTela, setLargTela] = useState(1200)
  const largura = Math.max(22, Math.floor((largTela - COL_NOME) / diasVisiveis))
  const indiceDe = (dia: string) => Math.max(0, cols.findIndex((c) => c.ini >= dia))
  // O que está na tela, com uma tela de folga para cada lado (a altura das linhas segue isso).
  const iAncora = indiceDe(ancora)
  const janela = { a: iAncora - diasVisiveis, b: iAncora + diasVisiveis * 2 }

  // Largura disponível -> largura de cada dia.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setLargTela(el.clientWidth))
    ro.observe(el)
    setLargTela(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // Semanas acrescentadas à esquerda empurram tudo: compensa para a tela não pular.
  const primeiro = useRef(cols[0]?.ini)
  useLayoutEffect(() => {
    const antes = primeiro.current
    const agora = cols[0]?.ini
    primeiro.current = agora
    if (ref.current && antes && agora && agora < antes) ref.current.scrollLeft += cols.findIndex((c) => c.ini === antes) * largura
  }, [cols[0]?.ini]) // eslint-disable-line

  // "Hoje", setas, troca de zoom e abertura da tela cheia: vai até a âncora.
  // (Depois da compensação acima: aqui a posição é absoluta.)
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollLeft = indiceDe(ancora) * largura
  }, [pulo, largura]) // eslint-disable-line

  const pedido = useRef(0)
  const quadro = useRef(0)
  function rolou() {
    cancelAnimationFrame(quadro.current)
    quadro.current = requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      const i = Math.min(cols.length - 1, Math.floor(el.scrollLeft / largura))
      if (cols[i] && cols[i]!.ini !== ancora) onAncora(cols[i]!.ini)
      // Pede mais semanas uma vez por tamanho de grade (evita pedir de novo enquanto chega).
      if (pedido.current === cols.length) return
      const margem = largura * 15
      if (el.scrollLeft < margem) { pedido.current = cols.length; onBorda('antes') }
      else if (el.scrollLeft + el.clientWidth > el.scrollWidth - margem) { pedido.current = cols.length; onBorda('depois') }
    })
  }

  // Arrastar o fundo (cabeçalho, nomes ou linha de outra pessoa) rola a grade, como num mapa.
  const pan = useRef<{ x0: number; s0: number; moveu: boolean } | null>(null)
  function agarrar(e: React.PointerEvent) {
    if (e.button !== 0 || !ref.current) return
    const alvo = e.target as HTMLElement
    const celula = alvo.closest<HTMLElement>('[data-col]')
    const fundo = alvo.closest('[data-cabecalho]') || alvo.closest('[data-nome]') || (celula && !podeEditarLinha(celula.dataset.user ?? ''))
    if (!fundo) return
    pan.current = { x0: e.clientX, s0: ref.current.scrollLeft, moveu: false }
  }
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      const p = pan.current
      if (!p || !ref.current) return
      const dx = e.clientX - p.x0
      if (!p.moveu && Math.abs(dx) < 5) return
      p.moveu = true
      ref.current.scrollLeft = p.s0 - dx
      ref.current.style.cursor = 'grabbing'
    }
    const soltar = () => {
      const p = pan.current
      pan.current = null
      if (ref.current) ref.current.style.cursor = ''
      // Depois de arrastar, o clique que vem junto não abre a semana.
      if (p?.moveu) {
        const engole = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault() }
        window.addEventListener('click', engole, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', engole, { capture: true }), 50)
      }
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    return () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar) }
  }, [])

  return (
    <div ref={ref} onScroll={rolou} onPointerDown={agarrar}
      className={cheia ? 'card min-h-0 flex-1 overflow-auto' : 'card overflow-x-auto'}>
      <Grade cols={cols} modo="dia" largura={largura} podeEditarLinha={podeEditarLinha} janela={janela} {...grade} />
    </div>
  )
}
