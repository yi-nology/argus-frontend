/**
 * 治理页共用的权限提示：无裁定权限说明 + 403 拒绝说明。
 * 三条横幅（修复审批 / 合并资格门 / 受控推送）此前各抄一份，文案与语义一致。
 */
import { Alert } from 'antd'
import { useAuth } from '../auth/AuthContext'

export function PermissionBanners({
  canDecide,
  forbidden,
  /** 领域名词（如「推送」/「合并」/「审批」），让提示文案说人话而不是泛称。 */
  noun = '裁定',
}: {
  /** 是否具备业务裁定权限。为 false 时才提示「无权限」——不能无条件渲染。 */
  canDecide: boolean
  /** 服务端是否已拒绝过（403）。 */
  forbidden: boolean
  noun?: string
}) {
  const { user } = useAuth()
  return (
    <>
      {!canDecide && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title={`当前账号无${noun}权限，但可查看决策依据`}
          description={`${noun}属于 maintainer 角色；当前角色为 ${user?.role || '—'}。你仍可阅读审查意见、人工处置与合并门禁（辅助决策）；执行合并/推送/审批需 maintainer 或部署超管。`}
        />
      )}
      {forbidden && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`${noun}请求被拒绝（403）`}
          description={`该操作需要业务裁定权（maintainer 角色或部署超管 token）。平台 admin 刻意无${noun}权，防止平台管理员越权改码。`}
        />
      )}
    </>
  )
}

/**
 * 无裁定权限时的统一判定。
 * 静态超管 token 无 permissions 投影时按可裁定处理（与侧栏可见性一致），
 * 服务端仍二次判定；不一致以服务端为准。
 */
export function useCanDecide(): boolean {
  const { user, can } = useAuth()
  if (!user?.permissions) return true
  return can('decide_review')
}
