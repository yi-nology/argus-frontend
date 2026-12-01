import { Select, Typography } from 'antd'
import { Panel } from '../Widgets'
import { t } from '../../theme/tokens'
import { REPORT_MODES, type FormState } from './types'

interface Props {
  state: FormState
  patch: (p: Partial<FormState>) => void
}

/** 报告模式选择卡（#137）：控制评审产出形态——简报（决策面）/深度（作者面）/
 * 双报告高低搭配。后端裁决链：本设置 > ARGUS_REPORT_MODE > detailed。 */
export default function ReportModeCard({ state, patch }: Props) {
  return (
    <Panel title="报告模式" style={{ marginBottom: t.space.lg }}>
      <Select
        value={state.reportMode}
        onChange={(v) => patch({ reportMode: v })}
        options={REPORT_MODES}
        style={{ width: 320 }}
      />
      <Typography.Text type="secondary" style={{ marginLeft: t.space.md }}>
        simple=仅合入决策简报；both=简报+深度报告两条评论
      </Typography.Text>
    </Panel>
  )
}
