import type { UserRole } from '@/types/database.types'

export const ROLES: { value: UserRole; label: string }[] = [
  { value: 'ti', label: 'TI (administra o app da TI)' },
  { value: 'comercial', label: 'Comercial (trabalha no app do Comercial)' },
  { value: 'supervisao', label: 'Supervisão (vê os apps marcados)' },
]

/** Perfis que quem está logado pode dar: a TI dá todos; a supervisão só cria e edita o Comercial. */
export const rolesPara = (souTi: boolean) => (souTi ? ROLES : ROLES.filter((r) => r.value === 'comercial'))
