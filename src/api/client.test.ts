import { describe, expect, it } from 'vitest'
import { ApiError, errMsg, tsText } from './client'
import { fmtTime } from '../constants/vocab'

describe('client timestamp & error translation', () => {
  it('tsText preserves UTC Z suffix so fmtTime matches dayjs.unix in local timezone', () => {
    const unixSec = 1764662400 // 2025-12-02T08:00:00Z
    const iso = tsText(unixSec)
    expect(iso).toBe('2025-12-02T08:00:00.000Z')
    // 任务字符串时间与审批/邀请 unix 数字时间必须完全一致（无 8 小时偏差）
    expect(fmtTime(iso)).toBe(fmtTime(unixSec))
  })

  it('errMsg translates Failed to fetch, 502, 401 and appends traceId', () => {
    expect(errMsg(new TypeError('Failed to fetch'), '加载失败')).toContain('网络连接异常')
    expect(errMsg(new ApiError(502, undefined, 'HTTP 502', 'tr-99'), '加载失败')).toContain(
      '追踪号 tr-99',
    )
    expect(errMsg(new ApiError(401, 401, 'unauthorized'), '加载失败')).toContain('登录状态已过期')
  })
})
