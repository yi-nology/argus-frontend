/** 触发浏览器下载（Blob → 临时 a[download]；不影响当前页面状态）。 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 延迟回收 object URL，避免 Firefox/Safari 刚触发下载就释放导致大文件中断。
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
