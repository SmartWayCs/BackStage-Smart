import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@/components/ui/Dialog'
import { adminUsers, generatePassword, toUsername } from './api'
import { CredentialsDialog } from './CredentialsDialog'
import { PasswordInput } from './PasswordInput'
import { rolesPara } from './roles'
import { usePermissions } from '@/hooks/usePermissions'
import { supabase } from '@/lib/supabase'
import { APP_LABEL, type App } from '@/features/acessos/app-atual'
import type { UserRole } from '@/types/database.types'

interface Input { nome: string; username: string; email: string; senha: string; role: UserRole }

export function NewUserDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [usernameTouched, setUsernameTouched] = useState(false)
  const [senha, setSenha] = useState(generatePassword)
  const { isAdmin } = usePermissions()
  const perfis = rolesPara(isAdmin)
  const [role, setRole] = useState<UserRole>(isAdmin ? 'supervisao' : 'comercial')
  // Supervisão: quais apps a pessoa vê (só ver). Dá para ajustar depois em Acessos.
  const [apps, setApps] = useState<App[]>(['ti'])
  const [created, setCreated] = useState<Input | null>(null)

  const create = useMutation({
    mutationFn: async (input: Input) => {
      const { id } = await adminUsers('create', { ...input })
      if (input.role === 'supervisao' && apps.length) {
        const { error } = await supabase.from('acessos').insert(apps.map((area_id) => ({ user_id: id, area_id, pode_editar: false })))
        if (error) throw new Error(`Usuário criado, mas os acessos não foram salvos: ${error.message}`)
      }
      return id
    },
    onSuccess: (_d, input) => { setCreated(input); qc.invalidateQueries({ queryKey: ['profiles'] }); qc.invalidateQueries({ queryKey: ['acessos'] }) },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate({ nome: nome.trim(), username, email: email.trim(), senha, role })
  }

  if (created) {
    return (
      <CredentialsDialog title="Usuário criado" onClose={onClose}
        intro={<><strong>{created.nome}</strong> já pode entrar no app. Passe estes dados a essa pessoa.</>}
        text={`Usuário: ${created.username}\nE-mail: ${created.email}\nSenha: ${created.senha}`} />
    )
  }

  const label = 'block space-y-1 text-sm'
  return (
    <Dialog title="Novo usuário" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className={label}><span>Nome *</span>
          <input className="input" required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className={label}><span>E-mail *</span>
          <input className="input" type="email" required autoComplete="off" value={email}
            onChange={(e) => { setEmail(e.target.value); if (!usernameTouched) setUsername(toUsername(e.target.value.split('@')[0] ?? '')) }} /></label>
        <label className={label}><span>Usuário * (minúsculas, números, . _ -)</span>
          <input className="input font-mono" required minLength={3} maxLength={30} pattern="[a-z0-9._\-]{3,30}" autoComplete="off" value={username}
            onChange={(e) => { setUsernameTouched(true); setUsername(toUsername(e.target.value)) }} /></label>
        <label className={label}><span>Senha provisória * (mínimo 8 caracteres)</span>
          <PasswordInput value={senha} onChange={setSenha} /></label>
        <label className={label}><span>Perfil</span>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
            {perfis.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
        {role === 'supervisao' && (
          <fieldset className="space-y-1 text-sm"><legend>Apps que essa pessoa vê</legend>
            <div className="flex gap-4">
              {(['ti', 'comercial'] as App[]).map((a) => (
                <label key={a} className="flex items-center gap-2">
                  <input type="checkbox" checked={apps.includes(a)} onChange={(e) => setApps(e.target.checked ? [...apps, a] : apps.filter((x) => x !== a))} />
                  {APP_LABEL[a]}
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">Só para ver. Para editar ou liberar projetos avulsos, use Acessos depois.</p>
          </fieldset>
        )}
        <p className="text-xs text-slate-500">No primeiro acesso a pessoa será obrigada a trocar essa senha.</p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={create.isPending || !nome.trim() || !email.trim() || username.length < 3 || senha.length < 8}>
            {create.isPending ? 'Criando…' : 'Criar usuário'}</button>
        </div>
      </form>
    </Dialog>
  )
}
