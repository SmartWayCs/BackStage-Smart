import { useAuth } from '@/features/auth/AuthProvider'
import { useMeusCargos, usePodeEditarProjeto } from '@/features/acessos/api'
import { useAppAtual } from '@/features/acessos/app-atual'

/**
 * Cargos: TI, Supervisor TI, Comercial, Supervisor Comercial (área + nível). O cargo "membro" edita
 * o app da área; o supervisor só vê. Administrador é à parte (usuários, integrações, projetos avulsos).
 * Passe o projeto para saber se a pessoa edita aquele projeto (inclui projetos avulsos).
 */
export function usePermissions(projectId?: string) {
  const { profile } = useAuth()
  const role = profile?.role
  const cargos = useMeusCargos()
  const podeEditar = usePodeEditarProjeto(projectId)
  const app = useAppAtual()
  const areasEditaveis = cargos.filter((c) => c.nivel === 'membro').map((c) => c.area_id)
  const editaApp = areasEditaveis.includes(app)
  const isAdmin = profile?.administrador === true
  const supervisorComercial = cargos.some((c) => c.area_id === 'comercial' && c.nivel === 'supervisor')
  return {
    role,
    app,
    cargos,
    /** Com projeto: edita aquele projeto. Sem projeto: edita o app atual (cronograma, quadro). */
    canEdit: projectId ? podeEditar.data === true : editaApp,
    /** Equipe da TI: analisa e decide os pedidos. */
    ehTi: areasEditaveis.includes('ti'),
    /** Administrador: todos os usuários, cargos, integrações e projetos avulsos. */
    isAdmin,
    areasEditaveis,
    canCreateProject: editaApp,
    supervisorComercial,
    /** Administrador gerencia todos os usuários; o Supervisor Comercial, os do Comercial. */
    gerenciaUsuarios: isAdmin || supervisorComercial,
  }
}
