import { QUIET_ZONE } from './qr/index.ts'
import { ArtError, encodeArt } from './qr/art.ts'
import { renderSvg } from './render.ts'
import { download, svgBlob, toPng } from './export.ts'

const input = document.querySelector<HTMLTextAreaElement>('#text')!
const preview = document.querySelector<HTMLImageElement>('#preview')!
const artboard = document.querySelector<HTMLElement>('#artboard')!
const error = document.querySelector<HTMLElement>('#error')!
const notice = document.querySelector<HTMLElement>('#notice')!
const paste = document.querySelector<HTMLButtonElement>('#paste')!
const clear = document.querySelector<HTMLButtonElement>('#clear')!
const buttons = document.querySelectorAll<HTMLButtonElement>('button[data-format]')

let current: { size: number; file: Blob } | undefined
let timer: number | undefined
let revision = 0
let composing = false

// Snap to whole device pixels where possible, without making a dense code
// much smaller than the space available on a narrow screen.
function sizePreview() {
  if (!current) return
  const available = artboard.getBoundingClientRect().width
  const grid = current.size + 2 * QUIET_ZONE
  const ratio = window.devicePixelRatio
  const fit = (Math.floor((available * ratio) / grid) * grid) / ratio
  preview.style.width = fit >= available * 0.8 ? `${fit}px` : '100%'
}
new ResizeObserver(sizePreview).observe(artboard)
window.addEventListener('resize', sizePreview)

function setDownloads(enabled: boolean) {
  for (const button of buttons) button.disabled = !enabled
}

function showError(message: string) {
  current = undefined
  preview.hidden = true
  if (preview.src) URL.revokeObjectURL(preview.src)
  preview.removeAttribute('src')
  setDownloads(false)
  error.textContent = message
}

function update() {
  window.clearTimeout(timer)
  if (composing) return
  try {
    const qr = encodeArt(input.value || input.placeholder)
    const file = svgBlob(renderSvg(qr))
    current = { size: qr.size, file }
    const previous = preview.src
    preview.src = URL.createObjectURL(file)
    if (previous) URL.revokeObjectURL(previous)
    preview.hidden = false
    error.textContent = ''
    input.removeAttribute('aria-invalid')
    sizePreview()
    setDownloads(true)
  } catch (e) {
    if (e instanceof ArtError) {
      showError(e.message)
      input.setAttribute('aria-invalid', 'true')
    } else {
      showError('画像を生成できませんでした。ページを再読み込みしてください。')
    }
  }
}

function syncActions() {
  paste.hidden = !!input.value
  clear.hidden = !input.value
}

function onEdit() {
  revision++
  notice.textContent = ''
  error.textContent = ''
  preview.hidden = true
  syncActions()
  window.clearTimeout(timer)
  setDownloads(false)
  if (!composing) timer = window.setTimeout(update, 90)
}
input.addEventListener('compositionstart', () => {
  composing = true
  onEdit()
})
input.addEventListener('input', onEdit)
input.addEventListener('compositionend', () => {
  composing = false
  onEdit()
})
clear.addEventListener('click', () => {
  input.value = ''
  onEdit()
  input.focus()
})
paste.addEventListener('click', async () => {
  const before = revision
  try {
    const value = await navigator.clipboard.readText()
    if (revision !== before) return
    if (!value) {
      notice.textContent = 'コピーしたテキストがありません。'
    } else {
      input.value = value
      onEdit()
    }
  } catch {
    notice.textContent = '入力欄に直接貼り付けてください。'
  }
  input.focus()
})

for (const button of buttons) {
  button.addEventListener('click', async () => {
    if (!current) return
    const format = button.dataset.format!
    notice.textContent = ''
    try {
      const blob = format === 'png' ? await toPng(current.file) : current.file
      download(blob, `biang.${format}`)
    } catch {
      notice.textContent = '保存できませんでした。別の形式をお試しください。'
    }
  })
}

syncActions()
update()
