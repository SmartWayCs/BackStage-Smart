import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCheck, Volume2, VolumeX, X } from 'lucide-react'
import clsx from 'clsx'
import { timeAgo } from '@/lib/utils'
import { useProfileMap } from '@/hooks/useProfileMap'
import { supabase } from '@/lib/supabase'
import { useNotificationMutations, useNotifications } from './api'
import { apitar, salvarSom, somLigado } from './som'
import type { Notificacao } from '@/types/database.types'

/** Pedido novo apita a cada 10 s até ser visto. */
const INTERVALO_APITO = 10_000
const ehPedidoNovo = (n: Notificacao) => n.tipo === 'pedido_novo'

const suportaNavegador = typeof window !== 'undefined' && 'Notification' in window

/** Aviso do sistema operacional (só com permissão e com a aba fora de foco). */
function avisoNavegador(n: Notificacao, onClick: () => void) {
  if (!suportaNavegador || Notification.permission !== 'granted' || !document.hidden) return
  const aviso = new Notification(n.titulo, { body: n.texto ?? undefined, icon: '/logo.png', tag: n.id })
  aviso.onclick = () => { window.focus(); onClick(); aviso.close() }
}

/** Sino do topo: contador de não lidas, lista, aviso na tela e do navegador quando chega algo novo. */
export function NotificationBell({ iconClass }: { iconClass: string }) {
  const navigate = useNavigate()
  const profiles = useProfileMap()
  const q = useNotifications(true)
  const { read, readAll } = useNotificationMutations()
  const [open, setOpen] = useState(false)
  const [popup, setPopup] = useState<Notificacao | null>(null)
  const [perm, setPerm] = useState(suportaNavegador ? Notification.permission : 'denied')
  const [som, setSom] = useState(somLigado)
  const vistos = useRef<Set<string> | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const list = q.data ?? []
  const naoLidas = list.filter((n) => !n.lida_em)

  // Situação atual dos pedidos novos ainda não lidos: só apita o que segue "Novo",
  // ou seja, que ninguém da TI pegou. Quando alguém pega, para para todo mundo.
  const idsPedidosNovos = naoLidas.filter(ehPedidoNovo).map((n) => n.request_id).filter((id): id is string => !!id).sort()
  const aguardando = useQuery({
    queryKey: ['requests', 'aguardando-ti', idsPedidosNovos.join(',')],
    enabled: idsPedidosNovos.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('requests').select('id').in('id', idsPedidosNovos).eq('status', 'novo')
      if (error) throw error
      return new Set(data.map((r) => r.id))
    },
  })
  const apitando = som && idsPedidosNovos.some((id) => aguardando.data?.has(id))

  function abrir(n: Notificacao) {
    if (!n.lida_em) read.mutate(n.id)
    setOpen(false)
    setPopup(null)
    if (n.link) navigate(n.link)
    else if (n.request_id) navigate(`/pedidos/${n.request_id}`)
  }

  // Lembretes de prazo: uma vez por dia neste navegador (o pg_cron também gera; a chave única evita repetir).
  useEffect(() => {
    const hoje = new Date().toDateString()
    try { if (localStorage.getItem('lembretes-prazo') === hoje) return; localStorage.setItem('lembretes-prazo', hoje) } catch { /* ignore */ }
    void supabase.rpc('gerar_lembretes_prazo')
  }, [])

  // Chegou notificação nova (depois da primeira carga): aviso na tela e no navegador.
  useEffect(() => {
    if (!q.data) return
    if (!vistos.current) { vistos.current = new Set(q.data.map((n) => n.id)); return }
    const novas = q.data.filter((n) => !vistos.current!.has(n.id) && !n.lida_em)
    q.data.forEach((n) => vistos.current!.add(n.id))
    if (!novas.length) return
    setPopup(novas[0]!)
    novas.forEach((n) => avisoNavegador(n, () => abrir(n)))
  }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pedido novo não lido e ainda em "Novo": apita agora e a cada 10 s, até abrir, marcar como lido ou alguém da TI pegar.
  useEffect(() => {
    if (!apitando) return
    apitar()
    const t = setInterval(apitar, INTERVALO_APITO)
    return () => clearInterval(t)
  }, [apitando])

  // O aviso de pedido novo fica na tela até ser visto; os outros somem em 8 s.
  useEffect(() => {
    if (!popup || ehPedidoNovo(popup)) return
    const t = setTimeout(() => setPopup(null), 8000)
    return () => clearTimeout(t)
  }, [popup])

  useEffect(() => {
    if (!open) return
    const fora = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [open])

  function fecharPopup() {
    // Fechar o aviso de pedido novo conta como visto: para o apito.
    if (popup && ehPedidoNovo(popup) && !popup.lida_em) read.mutate(popup.id)
    setPopup(null)
  }

  function alternarSom() {
    setSom((v) => { salvarSom(!v); return !v })
  }

  async function ativarNavegador() {
    if (!suportaNavegador) return
    setPerm(await Notification.requestPermission())
  }

  return (
    <div ref={box} className="relative">
      <button className={clsx(iconClass, 'relative')} onClick={() => setOpen((v) => !v)} aria-expanded={open}
        aria-label={naoLidas.length ? `Notificações: ${naoLidas.length} não lidas` : 'Notificações'} title="Notificações">
        {naoLidas.length ? <BellRing size={16} className="animate-[wiggle_1s_ease-in-out_2]" /> : <Bell size={16} />}
        {naoLidas.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-[18px] text-white">
            {naoLidas.length > 9 ? '9+' : naoLidas.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="font-semibold">Notificações</p>
            <button className="ml-auto mr-3 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-brand"
              onClick={alternarSom} title={som ? 'Desligar o apito de pedido novo neste computador' : 'Ligar o apito de pedido novo neste computador'}>
              {som ? <Volume2 size={13} /> : <VolumeX size={13} />}{som ? 'Som ligado' : 'Som desligado'}
            </button>
            {naoLidas.length > 0 && (
              <button className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline" onClick={() => readAll.mutate(naoLidas.map((n) => n.id))}>
                <CheckCheck size={13} />Marcar todas como lidas
              </button>
            )}
          </div>
          {suportaNavegador && perm === 'default' && (
            <button onClick={ativarNavegador} className="flex w-full items-center gap-2 bg-brand/5 px-4 py-2.5 text-left text-xs text-brand hover:bg-brand/10">
              <BellRing size={14} />Ativar avisos do navegador, mesmo com a aba em segundo plano
            </button>
          )}
          <ul className="max-h-[60vh] overflow-y-auto">
            {!list.length && <li className="px-4 py-8 text-center text-sm text-slate-500">Nenhuma notificação ainda.</li>}
            {list.map((n) => (
              <li key={n.id}>
                <button onClick={() => abrir(n)}
                  className={clsx('flex w-full gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800', !n.lida_em && 'bg-brand/5')}>
                  <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.lida_em ? 'bg-transparent' : 'bg-brand')} />
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block text-sm', !n.lida_em && 'font-semibold')}>{n.titulo}</span>
                    {n.texto && <span className="line-clamp-2 block text-xs text-slate-500">{n.texto}</span>}
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {n.autor_id && profiles.get(n.autor_id)?.nome ? `${profiles.get(n.autor_id)!.nome} · ` : ''}{timeAgo(n.created_at)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {popup && createPortal(
        <div className="fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] animate-fade-up overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900" role="status" aria-live="polite">
          <div className="flex items-start gap-3 p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand/10 text-brand"><BellRing size={16} /></span>
            <button className="min-w-0 flex-1 text-left" onClick={() => abrir(popup)}>
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{popup.titulo}</span>
              {popup.texto && <span className="line-clamp-2 block text-xs text-slate-500">{popup.texto}</span>}
              <span className="mt-1 block text-xs font-medium text-brand">{popup.request_id ? 'Abrir pedido' : 'Abrir'}</span>
            </button>
            <button className="text-slate-400 hover:text-slate-600" onClick={fecharPopup} aria-label="Fechar aviso"><X size={14} /></button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
