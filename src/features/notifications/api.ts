import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Notificacao } from '@/types/database.types'

/** As 50 notificações mais recentes de quem está logado (o RLS já filtra por usuário). */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: ['notifications'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)
      if (error) throw error
      return data
    },
  })
}

export function useNotificationMutations() {
  const qc = useQueryClient()
  const marcar = (ids: string[]) => {
    const agora = new Date().toISOString()
    qc.setQueryData<Notificacao[]>(['notifications'], (old) => old?.map((n) => (ids.includes(n.id) ? { ...n, lida_em: agora } : n)))
    return agora
  }
  const read = useMutation({
    mutationFn: async (id: string) => {
      const agora = marcar([id])
      const { error } = await supabase.from('notifications').update({ lida_em: agora }).eq('id', id).is('lida_em', null)
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
  const readAll = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!ids.length) return
      const agora = marcar(ids)
      const { error } = await supabase.from('notifications').update({ lida_em: agora }).in('id', ids)
      if (error) throw error
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
  return { read, readAll }
}
