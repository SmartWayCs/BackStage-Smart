import { ChevronLeft, ChevronRight } from 'lucide-react'
import clsx from 'clsx'

/** Números a mostrar: primeira, última e vizinhas da atual; "…" no lugar dos buracos. */
function pages(current: number, total: number): (number | '…')[] {
  const keep = new Set([1, total, current - 1, current, current + 1])
  const list = [...keep].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const out: (number | '…')[] = []
  list.forEach((n, i) => {
    if (i > 0 && n - list[i - 1] > 1) out.push('…')
    out.push(n)
  })
  return out
}

type Props = {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}

/** Rodapé de paginação. Não aparece quando tudo cabe em uma página. */
export function Pagination({ page, pageSize, total, onChange }: Props) {
  const last = Math.max(1, Math.ceil(total / pageSize))
  if (last <= 1) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  return (
    <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-slate-500">Mostrando {from}–{to} de {total}</p>
      <div className="flex items-center gap-1">
        <button className="btn-ghost h-9 rounded-lg" onClick={() => onChange(page - 1)} disabled={page <= 1}>
          <ChevronLeft size={15} />Anterior
        </button>
        {pages(page, last).map((n, i) => n === '…'
          ? <span key={`gap-${i}`} className="px-1 text-sm text-slate-400">…</span>
          : (
            <button key={n} onClick={() => onChange(n)} aria-current={n === page ? 'page' : undefined}
              className={clsx('btn h-9 min-w-9 rounded-lg px-2 tabular-nums',
                n === page ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800')}>
              {n}
            </button>
          ))}
        <button className="btn-ghost h-9 rounded-lg" onClick={() => onChange(page + 1)} disabled={page >= last}>
          Próxima<ChevronRight size={15} />
        </button>
      </div>
    </nav>
  )
}
