import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { toast } from '@/lib/toast'
import { adminUsers } from './api'
import type { Profile } from '@/types/database.types'

/** Exclui um usuário de vez. Pede para digitar o nome de usuário antes de liberar o botão. */
export function DeleteUserDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const qc = useQueryClient()
  const [digitado, setDigitado] = useState('')
  const confere = digitado.trim().toLowerCase() === user.username.toLowerCase()

  const excluir = useMutation({
    mutationFn: () => adminUsers('delete', { id: user.id }),
    onSuccess: () => {
      qc.invalidateQueries()
      toast(`${user.nome} foi excluído.`)
      onClose()
    },
  })

  function submit(e: FormEvent) { e.preventDefault(); if (confere) excluir.mutate() }

  return (
    <Dialog title={`Excluir ${user.nome}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div className="space-y-2">
            <p><strong>Não dá para desfazer.</strong> A pessoa perde o acesso na hora.</p>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Somem junto: as tarefas dela no Cronograma, as notificações e as marcações de responsável.</li>
              <li>Ficam, sem o nome dela: pedidos, comentários, anexos e histórico.</li>
            </ul>
          </div>
        </div>
        <label className="block space-y-1 text-sm">
          <span>Para confirmar, digite o usuário <strong className="font-mono">{user.username}</strong></span>
          <input className="input font-mono" autoFocus autoComplete="off" value={digitado} onChange={(e) => setDigitado(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn inline-flex bg-red-600 text-white hover:bg-red-700" disabled={!confere || excluir.isPending}>
            <Trash2 size={15} />{excluir.isPending ? 'Excluindo…' : 'Excluir usuário'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
