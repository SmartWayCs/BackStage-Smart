import { useAuth } from '@/features/auth/AuthProvider'

export function usePermissions() {
  const { profile } = useAuth()
  const role = profile?.role
  return {
    role,
    // A TI administra o app inteiro; a supervisão só olha e abre pedidos para a TI.
    canEdit: role === 'ti',
    isAdmin: role === 'ti',
  }
}
