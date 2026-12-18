import clsx from 'clsx'
import { ShieldCheck } from 'lucide-react'
import { CARGOS, mesmoCargo, type Cargo } from '@/features/acessos/api'
import { usePermissions } from '@/hooks/usePermissions'

/**
 * Caixas de cargo do formulário de usuário. O administrador marca qualquer cargo e o "Administrador";
 * o Supervisor Comercial só marca os cargos do Comercial.
 */
export function CargosPicker({ value, onChange, admin, onAdmin, travarAdmin }: {
  value: Cargo[]; onChange: (v: Cargo[]) => void
  admin: boolean; onAdmin: (v: boolean) => void; travarAdmin?: boolean
}) {
  const { isAdmin } = usePermissions()
  const opcoes = CARGOS.filter((c) => isAdmin || c.area_id === 'comercial')
  const marcado = (c: Cargo) => value.some((v) => mesmoCargo(v, c))
  const alternar = (c: Cargo) => onChange(marcado(c) ? value.filter((v) => !mesmoCargo(v, c)) : [...value, { area_id: c.area_id, nivel: c.nivel }])

  return (
    <fieldset className="space-y-2 text-sm">
      <legend className="mb-1">Cargos * <span className="text-xs text-slate-500">(pode marcar mais de um)</span></legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {opcoes.map((c) => (
          <label key={`${c.area_id}-${c.nivel}`} className={clsx('flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition',
            marcado(c) ? 'border-brand bg-brand/5' : 'border-slate-200 dark:border-slate-700')}>
            <input type="checkbox" className="mt-0.5" checked={marcado(c)} onChange={() => alternar(c)} />
            <span><span className="font-medium">{c.label}</span><span className="block text-xs text-slate-500">{c.ajuda}</span></span>
          </label>
        ))}
      </div>
      {isAdmin && (
        <label className={clsx('flex items-start gap-2 rounded-lg border p-2.5', admin ? 'border-violet-400 bg-violet-50 dark:bg-violet-950/30' : 'border-slate-200 dark:border-slate-700', travarAdmin && 'opacity-60')}>
          <input type="checkbox" className="mt-0.5" checked={admin} disabled={travarAdmin} onChange={(e) => onAdmin(e.target.checked)} />
          <span><span className="inline-flex items-center gap-1 font-medium"><ShieldCheck size={14} />Administrador</span>
            <span className="block text-xs text-slate-500">Gerencia todos os usuários e cargos, projetos avulsos e integrações{travarAdmin ? ' (você não pode tirar de si mesmo)' : ''}</span></span>
        </label>
      )}
    </fieldset>
  )
}
