import { useAuth } from '@/features/auth/AuthProvider'
import { useMeusAcessos, usePodeEditarProjeto } from '@/features/acessos/api'

/**
 * A TI administra o app inteiro. As outras pessoas editam o que foi liberado para elas em Acessos:
 * passe o projeto para saber se ela edita aquele projeto. Sem projeto, `canEdit` é só da TI
 * (Cronograma, pedidos, quadro geral).
 */
export function usePermissions(projectId?: string) {
  const { profile } = useAuth()
  const role = profile?.role
  const isTi = role === 'ti'
  const meus = useMeusAcessos()
  const podeEditar = usePodeEditarProjeto(projectId)
  const areasEditaveis = isTi ? null : (meus.data ?? []).filter((a) => a.pode_editar && a.area_id).map((a) => a.area_id as string)
  return {
    role,
    canEdit: isTi || (!!projectId && podeEditar.data === true),
    isAdmin: isTi,
    /** Áreas em que a pessoa cria projetos; `null` quer dizer todas (TI). */
    areasEditaveis,
    canCreateProject: isTi || (areasEditaveis?.length ?? 0) > 0,
  }
}
