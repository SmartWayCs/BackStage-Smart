import type { UserRole } from '@/types/database.types'

export const ROLES: { value: UserRole; label: string }[] = [
  { value: 'ti', label: 'TI (administra o app)' },
  { value: 'supervisao', label: 'Supervisão (só olha e abre pedidos)' },
]
