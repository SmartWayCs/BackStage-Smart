import { parseDate } from '@/lib/utils'
import type { CronogramaSituacao } from '@/types/database.types'

const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Segunda-feira da semana da data. */
export function segundaDe(s: string) {
  const d = parseDate(s)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return iso(d)
}

export function somaDias(s: string, n: number) {
  const d = parseDate(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}

export const somaSemanas = (s: string, n: number) => somaDias(s, 7 * n)

/** Quantas semanas de a até b (as duas segundas-feiras). */
export const difSemanas = (a: string, b: string) => Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / (7 * 86_400_000))

export const diaMes = (s: string) => parseDate(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** "14/12 a 18/12" (segunda a sexta). */
export const textoSemana = (seg: string) => `${diaMes(seg)} a ${diaMes(somaDias(seg, 4))}`

/** "14/12 a 23/01" para um período de várias semanas. */
export const textoPeriodo = (ini: string, fim: string) => ini === fim ? textoSemana(ini) : `${diaMes(ini)} a ${diaMes(somaDias(fim, 4))}`

export const SITUACAO_ORDER: CronogramaSituacao[] = ['planejado', 'em_andamento', 'feito', 'adiado']
export const SITUACAO_LABEL: Record<CronogramaSituacao, string> = {
  planejado: 'Planejado', em_andamento: 'Em andamento', feito: 'Feito', adiado: 'Adiado',
}
export const SITUACAO_CLASS: Record<CronogramaSituacao, string> = {
  planejado: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  em_andamento: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  feito: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  adiado: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
}

const CORES = ['#2563eb', '#059669', '#ea580c', '#7c3aed', '#db2777', '#0d9488', '#ca8a04', '#dc2626', '#4f46e5', '#65a30d', '#0891b2', '#9333ea']
export const SEM_PROJETO = '#64748b'

/** Cor fixa por projeto (a mesma em qualquer tela e para qualquer pessoa). */
export function corDoProjeto(id: string | null) {
  if (!id) return SEM_PROJETO
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return CORES[h % CORES.length]!
}
