import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@/components/ui/Dialog'
import { adminUsers, toUsername } from './api'
import { CargosPicker } from './CargosPicker'
import { useCargos, type Cargo } from '@/features/acessos/api'
import type { Profile } from '@/types/database.types'

export function EditUserDialog({ user, isSelf, onClose }: { user: Profile; isSelf: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [nome, setNome] = useState(user.nome)
  const [email, setEmail] = useState(user.email)
  const [username, setUsername] = useState(user.username)
  const todos = useCargos()
  const atuais: Cargo[] = (todos.data ?? []).filter((c) => c.user_id === user.id).map(({ area_id, nivel }) => ({ area_id, nivel }))
  const [cargos, setCargos] = useState<Cargo[] | null>(null)
  const [admin, setAdmin] = useState(user.administrador)
  const valor = cargos ?? atuais

  const save = useMutation({
    mutationFn: () => adminUsers('update', { id: user.id, nome: nome.trim(), email: email.trim(), username, cargos: valor, administrador: admin }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['profiles'] }); qc.invalidateQueries({ queryKey: ['cargos'] }); onClose() },
  })

  function submit(e: FormEvent) { e.preventDefault(); save.mutate() }
  const label = 'block space-y-1 text-sm'
  const changedEmail = email.trim().toLowerCase() !== user.email.toLowerCase()

  return (
    <Dialog title={`Editar ${user.nome}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className={label}><span>Nome *</span>
          <input className="input" required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className={label}><span>E-mail *</span>
          <input className="input" type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {changedEmail && <p className="text-xs text-amber-700 dark:text-amber-300">O novo e-mail passa a valer no próximo login dessa pessoa.</p>}
        <label className={label}><span>Usuário * (minúsculas, números, . _ -)</span>
          <input className="input font-mono" required minLength={3} maxLength={30} pattern="[a-z0-9._\-]{3,30}" autoComplete="off" value={username}
            onChange={(e) => setUsername(toUsername(e.target.value))} /></label>
        <CargosPicker value={valor} onChange={setCargos} admin={admin} onAdmin={setAdmin} travarAdmin={isSelf && user.administrador} />
        {isSelf && <p className="text-xs text-slate-500">Você não pode alterar o seu próprio perfil de acesso.</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={save.isPending || !nome.trim() || !email.trim() || username.length < 3}>{save.isPending ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Dialog>
  )
}
