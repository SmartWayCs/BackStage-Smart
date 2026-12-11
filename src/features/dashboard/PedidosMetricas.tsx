import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlarmClock, CheckCircle2, Inbox, MessageSquareReply, Timer } from 'lucide-react'
import clsx from 'clsx'
import { PEDIDO_STATUS_LABEL, PEDIDO_STATUS_ORDER, PEDIDO_TIPO_LABEL } from '@/lib/constants'
import { todayISO } from '@/lib/utils'
import { useProjects } from '@/features/projects/api'
import { useAllRequestEvents, useRequests } from '@/features/requests/api'
import { BarList, ChartCard, type Datum } from './Charts'

const HORA = 3_600_000
const PERIODOS = [[30, '30 dias'], [90, '90 dias'], [365, '12 meses']] as const

/** 5 h · 1,5 dia · 12 dias */
function duracao(ms: number | null) {
  if (ms === null) return '—'
  const h = ms / HORA
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`
  if (h < 24) return `${Math.round(h)} h`
  const d = h / 24
  return `${(d < 10 ? d.toFixed(1) : Math.round(d).toString()).replace('.', ',').replace(',0', '')} ${d < 1.05 ? 'dia' : 'dias'}`
}
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

function contar(rows: (string | null | undefined)[], vazio: string): Datum[] {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r || vazio, (m.get(r || vazio) ?? 0) + 1)
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 8)
}

function Numero({ icon: Icon, label, value, hint, alerta }: { icon: typeof Inbox; label: string; value: string; hint?: string; alerta?: boolean }) {
  return (
    <div className="card p-4">
      <span className={clsx('inline-grid size-9 place-items-center rounded-lg text-white', alerta ? 'bg-gradient-to-br from-red-500 to-orange-400' : 'bg-gradient-to-br from-brand to-accent')}><Icon size={18} /></span>
      <p className="mt-3 font-mono text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={clsx('text-3xl font-bold tabular-nums tracking-tight', alerta && 'text-red-600 dark:text-red-400')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

/** Atendimento dos pedidos: volume, tempo até a primeira resposta, tempo até resolver, prazo cumprido e de onde vêm. */
export function PedidosMetricas() {
  const requests = useRequests().data ?? []
  const events = useAllRequestEvents().data ?? []
  const projects = useProjects().data ?? []
  const [dias, setDias] = useState<number>(90)

  const m = useMemo(() => {
    const desde = Date.now() - dias * 24 * HORA
    const doPeriodo = requests.filter((r) => new Date(r.created_at).getTime() >= desde)
    const ids = new Set(doPeriodo.map((r) => r.id))
    const porPedido = new Map<string, typeof events>()
    for (const e of events) if (ids.has(e.request_id)) (porPedido.get(e.request_id) ?? porPedido.set(e.request_id, []).get(e.request_id)!).push(e)

    const primeira: number[] = []
    const resolver: number[] = []
    let comPrazo = 0
    let noPrazo = 0
    for (const r of doPeriodo) {
      const inicio = new Date(r.created_at).getTime()
      const evs = porPedido.get(r.id) ?? []
      const resp = evs.find((e) => e.acao === 'status')
      if (resp) primeira.push(new Date(resp.created_at).getTime() - inicio)
      const fim = evs.find((e) => e.acao === 'status' && ['resolvido', 'convertido'].includes(String((e.detalhes as Record<string, unknown>)?.para)))
      if (fim) {
        const t = new Date(fim.created_at)
        resolver.push(t.getTime() - inicio)
        if (r.prazo) {
          comPrazo++
          const dia = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
          if (dia <= r.prazo) noPrazo++
        }
      }
    }
    const nomes = new Map(projects.map((p) => [p.id, p.nome]))
    const hoje = todayISO()
    return {
      total: doPeriodo.length,
      abertos: requests.filter((r) => ['novo', 'em_analise', 'aguardando_info', 'aprovado'].includes(r.status)).length,
      atrasados: requests.filter((r) => r.status === 'aprovado' && r.prazo && r.prazo < hoje).length,
      primeira: media(primeira),
      resolver: media(resolver),
      resolvidos: resolver.length,
      noPrazo: comPrazo ? Math.round((noPrazo / comPrazo) * 100) : null,
      comPrazo,
      setor: contar(doPeriodo.map((r) => r.setor), 'Sem setor'),
      tipo: contar(doPeriodo.map((r) => (r.tipo ? PEDIDO_TIPO_LABEL[r.tipo] : null)), 'Sem tipo'),
      sistema: contar(doPeriodo.map((r) => (r.sistema_id ? nomes.get(r.sistema_id) : r.sistema_outro)), 'Não informado'),
      status: PEDIDO_STATUS_ORDER.map((s) => ({ label: PEDIDO_STATUS_LABEL[s], value: doPeriodo.filter((r) => r.status === s).length })).filter((d) => d.value),
    }
  }, [requests, events, projects, dias])

  return (
    <section className="space-y-4" aria-label="Atendimento de pedidos">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Atendimento de pedidos</h2>
          <p className="text-sm text-slate-500">Pedidos abertos no período: tempo até a TI responder, tempo até resolver e prazo cumprido. <Link to="/pedidos" className="text-brand hover:underline">Ver pedidos</Link></p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900" role="group" aria-label="Período">
          {PERIODOS.map(([d, l]) => (
            <button key={d} onClick={() => setDias(d)} aria-pressed={dias === d}
              className={clsx('btn rounded-lg px-3 py-1.5', dias === d ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500')}>{l}</button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Numero icon={Inbox} label="Pedidos no período" value={String(m.total)} hint={`${m.abertos} em aberto agora`} />
        <Numero icon={MessageSquareReply} label="1ª resposta (média)" value={duracao(m.primeira)} hint="Da abertura até a TI mexer" />
        <Numero icon={Timer} label="Tempo até resolver" value={duracao(m.resolver)} hint={`${m.resolvidos} resolvidos ou viraram projeto`} />
        <Numero icon={CheckCircle2} label="Dentro do prazo" value={m.noPrazo === null ? '—' : `${m.noPrazo}%`} hint={m.comPrazo ? `De ${m.comPrazo} com prazo definido` : 'Nenhum concluído com prazo'} />
        <Numero icon={AlarmClock} label="Atrasados agora" value={String(m.atrasados)} hint="Aprovados com prazo vencido" alerta={m.atrasados > 0} />
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <ChartCard title="Por setor" subtitle="Quem mais pede"><BarList data={m.setor} unit="ped." /></ChartCard>
        <ChartCard title="Por tipo"><BarList data={m.tipo} unit="ped." /></ChartCard>
        <ChartCard title="Por sistema"><BarList data={m.sistema} unit="ped." /></ChartCard>
        <ChartCard title="Situação"><BarList data={m.status} unit="ped." /></ChartCard>
      </div>
      {!m.total && <p className="text-sm text-slate-500">Nenhum pedido aberto nesse período.</p>}
    </section>
  )
}
