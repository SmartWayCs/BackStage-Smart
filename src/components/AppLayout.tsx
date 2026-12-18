import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, CalendarRange, ChevronDown, FileText, KeyRound, LogOut, Menu, Moon, Plug, Sun, Tv, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '@/features/auth/AuthProvider'
import { usePermissions } from '@/hooks/usePermissions'
import { nomeCargo } from '@/features/acessos/api'
import { APP_LABEL, escolherApp, useAppAtual, useMeusApps, usePrecisaEscolherApp, type App } from '@/features/acessos/app-atual'
import { EscolherApp } from '@/features/acessos/EscolherApp'
import { useTheme } from '@/hooks/useTheme'
import { useRealtimeSync } from '@/features/realtime/useRealtimeSync'
import { useRequests } from '@/features/requests/api'
import { NotificationBell } from '@/features/notifications/NotificationBell'


// Botões da barra superior: texto claro sobre o vidro escuro
const iconBtn = 'inline-flex items-center justify-center rounded-md px-2.5 py-2 text-white/80 transition duration-200 hover:bg-white/15 hover:text-white active:scale-95'

const MORE: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/planejamento', label: 'Planejamento', icon: CalendarRange },
  { to: '/calendario', label: 'Calendário', icon: CalendarDays },
  { to: '/relatorio', label: 'Relatório', icon: FileText },
  { to: '/tv', label: 'Modo TV', icon: Tv },
]

/** Menu "Mais": guarda as telas menos usadas para a barra não ficar lotada. */
function MoreMenu({ isAdmin }: { isAdmin: boolean }) {
  const items = isAdmin ? [...MORE, { to: '/admin/integracoes', label: 'Integrações', icon: Plug }] : MORE
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const active = items.some((m) => m.to !== '/tv' && pathname.startsWith(m.to))
  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        className={clsx('flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-200 hover:-translate-y-px',
          active || open ? 'bg-white/20 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white')}>
        Mais<ChevronDown size={14} className={clsx('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-2 w-52 animate-fade-in overflow-hidden rounded-xl border border-white/15 bg-[#0b1a3f]/95 p-1 shadow-2xl backdrop-blur-xl">
          {items.map((m) => (
            <NavLink key={m.to} to={m.to} role="menuitem" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-white/80 transition hover:bg-white/10 hover:text-white">
              <m.icon size={15} />{m.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  )
}

/** Menu do celular: abre por baixo da barra com todas as telas, inclusive as do "Mais". */
function MobileMenu({ open, onClose, isAdmin, gerencia, appTi, novos, children }: { open: boolean; onClose: () => void; isAdmin: boolean; gerencia: boolean; appTi: boolean; novos: number; children: ReactNode }) {
  const { pathname } = useLocation()
  useEffect(() => { onClose() }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  if (!open) return null
  const item = ({ isActive }: { isActive: boolean }) =>
    clsx('flex items-center gap-2.5 rounded-lg px-3 py-3 text-base font-medium', isActive ? 'bg-white/20 text-white' : 'text-white/80 active:bg-white/10')
  const extra = isAdmin ? [...MORE, { to: '/admin/integracoes', label: 'Integrações', icon: Plug }] : MORE
  // Portal: o header tem backdrop-blur, que prenderia o position:fixed dentro dele.
  return createPortal(
    <div className="no-print fixed inset-x-0 bottom-0 top-[calc(3.5rem+env(safe-area-inset-top))] z-30 animate-fade-in overflow-y-auto bg-[#071235]/95 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <nav className="grid gap-0.5">
        <NavLink to="/" end className={item}>Projetos</NavLink>
        <NavLink to="/cronograma" className={item}>Cronograma</NavLink>
        <NavLink to="/quadro" className={item}>Quadro</NavLink>
        <NavLink to="/pedidos" className={item}>{appTi ? 'Pedidos' : 'Pedidos à TI'}{novos > 0 && <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-navy-950">{novos}</span>}</NavLink>
        <NavLink to="/minhas-etapas" className={item}>Minhas etapas</NavLink>
        <NavLink to="/dashboard" className={item}>Dashboard</NavLink>
        {appTi && <NavLink to="/novidades" className={item}>Novidades</NavLink>}
        {gerencia && <NavLink to="/admin/usuarios" className={item}>Usuários</NavLink>}
        <div className="my-2 border-t border-white/10" />
        {extra.map((m) => <NavLink key={m.to} to={m.to} className={item}><m.icon size={17} />{m.label}</NavLink>)}
      </nav>
      <div className="mt-4 border-t border-white/10 pt-4">{children}</div>
    </div>,
    document.body,
  )
}

export function AppLayout() {
  const { profile, signOut } = useAuth()
  const { isAdmin, ehTi, gerenciaUsuarios, cargos } = usePermissions()
  const app = useAppAtual()
  const { apps } = useMeusApps()
  const appTi = app === 'ti'
  const navigate = useNavigate()
  const escolha = usePrecisaEscolherApp()
  const trocarApp = (a: App) => { escolherApp(a, escolha.login); navigate('/') }
  const requests = useRequests()
  // TI: pedidos novos. Quem pediu: pedidos seus esperando resposta ou confirmação.
  const canEdit = ehTi
  const novos = (requests.data ?? []).filter((r) => canEdit
    ? r.status === 'novo'
    : r.solicitante_id === profile?.id && (r.status === 'aguardando_info' || (r.status === 'resolvido' && !r.confirmado_em))).length
  const { dark, toggle } = useTheme()
  const { pathname } = useLocation()
  useRealtimeSync(true)
  const [menu, setMenu] = useState(false)
  const fecharMenu = useCallback(() => setMenu(false), [])

  const link = ({ isActive }: { isActive: boolean }) =>
    clsx('rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-200 hover:-translate-y-px',
      isActive ? 'bg-white/20 text-white shadow-inner shadow-white/10' : 'text-white/70 hover:bg-white/10 hover:text-white')

  return (
    <div className="min-h-screen">
      <header className="no-print sticky top-0 z-40 border-b border-white/10 bg-[#071235]/40 pt-[env(safe-area-inset-top)] text-white backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-1 px-3 sm:gap-2 sm:px-6 lg:h-auto lg:min-h-14 lg:flex-wrap lg:py-2">
          <button className={clsx(iconBtn, 'relative -ml-1 lg:hidden')} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={menu ? 'Fechar menu' : 'Abrir menu'}>
            {menu ? <X size={20} /> : <Menu size={20} />}
            {!menu && novos > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent" aria-hidden />}
          </button>
          <NavLink to="/" className="group mr-auto flex min-w-0 items-center gap-2 font-semibold tracking-tight lg:mr-3">
            <img src="/logo.png" alt="" width={34} height={34} className="size-8 shrink-0 drop-shadow transition-transform duration-500 group-hover:rotate-[360deg] group-hover:scale-110 lg:size-[34px]" /><span className="truncate">BackStage Smart</span>
          </NavLink>
          {apps.length > 1 && (
            <div className="mr-2 flex rounded-lg bg-white/10 p-0.5" role="group" aria-label="App">
              {apps.map((a) => (
                <button key={a} onClick={() => trocarApp(a)} aria-pressed={app === a}
                  className={clsx('rounded-md px-2.5 py-1 text-xs font-semibold transition', app === a ? 'bg-white text-navy-950 shadow' : 'text-white/70 hover:text-white')}>
                  {APP_LABEL[a]}
                </button>
              ))}
            </div>
          )}
          {apps.length === 1 && !appTi && <span className="mr-2 rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold">{APP_LABEL[app]}</span>}
          <nav className="hidden flex-1 flex-wrap gap-1 lg:flex">
            <NavLink to="/" end className={link}>Projetos</NavLink>
            <NavLink to="/cronograma" className={link}>Cronograma</NavLink>
            <NavLink to="/quadro" className={link}>Quadro</NavLink>
            <NavLink to="/pedidos" className={link}>{appTi ? 'Pedidos' : 'Pedidos à TI'}{novos > 0 && <span className="ml-1.5 rounded-full bg-accent px-1.5 text-[11px] font-bold text-navy-950" aria-label={canEdit ? `${novos} novos` : `${novos} esperando você`}>{novos}</span>}</NavLink>
            <NavLink to="/minhas-etapas" className={link}>Minhas etapas</NavLink>
            <NavLink to="/dashboard" className={link}>Dashboard</NavLink>
            {appTi && <NavLink to="/novidades" className={link}>Novidades</NavLink>}
            <MoreMenu isAdmin={isAdmin && appTi} />
            {gerenciaUsuarios && <NavLink to="/admin/usuarios" className={link}>Usuários</NavLink>}
          </nav>
          <span className="hidden font-mono text-[11px] uppercase tracking-wider text-white/60 xl:inline">
            {profile?.nome} · {cargos.map(nomeCargo).join(', ') || 'Sem cargo'}
          </span>
          <NotificationBell iconClass={iconBtn} />
          <MobileMenu open={menu} onClose={fecharMenu} isAdmin={isAdmin && appTi} gerencia={gerenciaUsuarios} appTi={appTi} novos={novos}>
            <p className="px-3 pb-3 font-mono text-[11px] uppercase tracking-wider text-white/60">{profile?.nome} · {cargos.map(nomeCargo).join(', ') || 'Sem cargo'}</p>
            <div className="grid gap-0.5">
              <NavLink to="/trocar-senha" className="flex items-center gap-2.5 rounded-lg px-3 py-3 text-base text-white/80 active:bg-white/10"><KeyRound size={17} />Minha senha</NavLink>
              <button className="flex items-center gap-2.5 rounded-lg px-3 py-3 text-left text-base text-white/80 active:bg-white/10" onClick={signOut}><LogOut size={17} />Sair</button>
            </div>
          </MobileMenu>
          <button className={clsx(iconBtn, 'group')} onClick={toggle} aria-label="Alternar tema">
            <span className="inline-block transition-transform duration-500 group-hover:rotate-180">{dark ? <Sun size={16} /> : <Moon size={16} />}</span>
          </button>
          <NavLink to="/trocar-senha" className={clsx(iconBtn, 'hidden gap-1.5 text-xs lg:inline-flex')} aria-label="Alterar minha senha" title="Alterar minha senha"><KeyRound size={16} /><span className="hidden lg:inline">Minha senha</span></NavLink>
          <button className={clsx(iconBtn, 'group hidden lg:inline-flex')} onClick={signOut} aria-label="Sair"><LogOut size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" /></button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-2 pb-[max(2rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pt-5 print:max-w-none print:p-0">
        {/* O conteúdo vive num painel claro por cima do fundo em degradê */}
        <div key={pathname} className="min-h-[calc(100dvh-6rem)] animate-fade-up rounded-2xl sm:rounded-3xl border border-white/30 print:min-h-0 print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none bg-[#f7f5f1] p-3 shadow-2xl shadow-black/50 sm:p-8 dark:border-white/10 dark:bg-slate-950/95">
          {escolha.precisa ? <EscolherApp login={escolha.login} /> : <Outlet />}
        </div>
      </main>
    </div>
  )
}
