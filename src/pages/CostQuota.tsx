import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { CostQuotaView } from './cost/CostQuotaView'

/** 成本与配额页（#354）：月份切面 + 仓库 / Bot / 工作流步骤三维展示。 */
export default function CostQuota() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const { data, loading, errorText, refresh } = useApi(() => api.usageCost(month), {
    refreshDeps: [month],
    errorFallback: '成本与配额加载失败',
  })
  return (
    <CostQuotaView
      data={data}
      loading={loading}
      errorText={errorText}
      month={month}
      onMonthChange={setMonth}
      onRefresh={() => void refresh()}
    />
  )
}
