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

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const diaDaSemana = (s: string) => DIAS[parseDate(s).getDay()]!
export const ehFimDeSemana = (s: string) => { const d = parseDate(s).getDay(); return d === 0 || d === 6 }

/** "14/12 a 18/12" (segunda a sexta). */
export const textoSemana = (seg: string) => `${diaMes(seg)} a ${diaMes(somaDias(seg, 4))}`

/** "seg 14/12 a qua 16/12", ou só "seg 14/12" se for um dia. */
export const textoPeriodo = (ini: string, fim: string) =>
  ini === fim ? `${diaDaSemana(ini)} ${diaMes(ini)}` : `${diaDaSemana(ini)} ${diaMes(ini)} a ${diaDaSemana(fim)} ${diaMes(fim)}`

/** Dias úteis (seg a sex) entre duas datas, contando as duas. */
export function diasUteis(ini: string, fim: string) {
  let n = 0
  for (let d = ini; d <= fim; d = somaDias(d, 1)) if (!ehFimDeSemana(d)) n++
  return n
}

/** Coluna da grade: um dia útil, ou uma semana inteira (seg a sex) na impressão de períodos longos. */
export interface Coluna { ini: string; fim: string }

export function colunasDeDias(segunda: string, semanas: number): Coluna[] {
  const out: Coluna[] = []
  for (let w = 0; w < semanas; w++) for (let i = 0; i < 5; i++) { const d = somaDias(segunda, 7 * w + i); out.push({ ini: d, fim: d }) }
  return out
}

export function colunasDeSemanas(segunda: string, semanas: number): Coluna[] {
  return Array.from({ length: semanas }, (_, w) => { const s = somaSemanas(segunda, w); return { ini: s, fim: somaDias(s, 4) } })
}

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

// Cores bem diferentes entre si, na ordem em que os projetos foram criados.
const CORES = ['#2563eb', '#db2777', '#059669', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626', '#4f46e5', '#65a30d', '#0d9488', '#9333ea']
export const SEM_PROJETO = '#64748b'
const ordem = new Map<string, number>()

/** Fixa a cor de cada projeto pela ordem de criação (o mais antigo pega a primeira cor). */
export function definirCoresDosProjetos(idsDoMaisAntigo: string[]) {
  ordem.clear()
  idsDoMaisAntigo.forEach((id, i) => ordem.set(id, i))
}

/** Cor do projeto (a mesma em qualquer tela e para qualquer pessoa). */
export function corDoProjeto(id: string | null) {
  if (!id) return SEM_PROJETO
  const i = ordem.get(id)
  if (i !== undefined) return CORES[i % CORES.length]!
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return CORES[h % CORES.length]!
}

/** Todas as pessoas da tarefa: a principal e as que dividem com ela. */
export const pessoasDo = (it: { user_id: string; outros?: string[] | null }) => [it.user_id, ...(it.outros ?? []).filter((o) => o !== it.user_id)]

/** Anda n dias úteis a partir da data (n negativo volta). */
export function somaUteis(s: string, n: number) {
  let d = s
  const passo = n < 0 ? -1 : 1
  for (let k = 0; k < Math.abs(n);) { d = somaDias(d, passo); if (!ehFimDeSemana(d)) k++ }
  return d
}

/** Estado que define a cor do bloco: a situação, e "atrasada" quando passou do fim sem ser feita. */
export type Estado = 'feito' | 'em_andamento' | 'planejado' | 'adiado' | 'atrasado'
export function estadoDo(it: { situacao: CronogramaSituacao; data_fim: string }, hoje = iso(new Date())): Estado {
  if (it.situacao === 'feito') return 'feito'
  if (it.data_fim < hoje) return 'atrasado'
  return it.situacao
}
export const ESTADO_COR: Record<Estado, string> = {
  feito: '#16a34a', em_andamento: '#2563eb', planejado: '#ea580c', adiado: '#ea580c', atrasado: '#dc2626',
}
export const ESTADO_LABEL: Record<Estado, string> = {
  feito: 'Feito', em_andamento: 'Em andamento', planejado: 'A fazer', adiado: 'Adiado', atrasado: 'Atrasado',
}
export const ESTADO_CLASS: Record<Estado, string> = {
  feito: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  em_andamento: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  planejado: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  adiado: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  atrasado: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
}
