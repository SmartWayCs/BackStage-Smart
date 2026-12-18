import { useAuth } from '@/features/auth/AuthProvider'
import { useMeusAcessos, usePodeEditarProjeto } from '@/features/acessos/api'
import { useAppAtual } from '@/features/acessos/app-atual'

/**
 * Dois apps, TI e Comercial. Quem edita um app: a TI no app da TI, o Comercial no do Comercial,
 * e quem recebeu "Ver e editar" na área em Acessos. Passe o projeto para saber se a pessoa
 * edita aquele projeto (inclui projetos avulsos). `isAdmin` é a TI: pedidos, integrações.
 */
export function usePermissions(projectId?: string) {
  const { profile } = useAuth()
  const role = profile?.role
  const isTi = role === 'ti'
  const meus = useMeusAcessos()
  const podeEditar = usePodeEditarProjeto(projectId)
  const app = useAppAtual()
  const areasEditaveis = [
    ...(isTi ? ['ti'] : []),
    ...(role === 'comercial' ? ['comercial'] : []),
    ...(meus.data ?? []).filter((a) => a.pode_editar && a.area_id).map((a) => a.area_id as string),
  ]
  const editaApp = areasEditaveis.includes(app)
  return {
    role,
    app,
    /** Com projeto: edita aquele projeto. Sem projeto: edita o app atual (cronograma, quadro). */
    canEdit: projectId ? podeEditar.data === true : editaApp,
    isAdmin: isTi,
    /** Áreas em que a pessoa cria e edita projetos. */
    areasEditaveis,
    canCreateProject: editaApp,
    /** TI gerencia todos os usuários; a supervisão, os do Comercial. */
    gerenciaUsuarios: isTi || role === 'supervisao',
  }
}
