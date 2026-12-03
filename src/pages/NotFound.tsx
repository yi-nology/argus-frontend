import { Button, Result, Space } from 'antd'
import { useNavigate } from '@umijs/max'

export default function NotFound() {
  const nav = useNavigate()
  return (
    <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Result
        status="404"
        title="页面不存在"
        subTitle="当前访问的地址无效或已被移动，请核对链接或返回工作台总览。"
        extra={
          <Space>
            <Button onClick={() => nav(-1)}>返回上一页</Button>
            <Button type="primary" onClick={() => nav('/dashboard')}>
              返回总览
            </Button>
          </Space>
        }
      />
    </div>
  )
}
