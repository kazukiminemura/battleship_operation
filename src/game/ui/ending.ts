import './ending.css'

export function showEnding(onClose?: () => void): void {
  const dialog = document.querySelector<HTMLDialogElement>('#ending')!
  const story = dialog.querySelector<HTMLElement>('.epilogue')!
  const credits = dialog.querySelector<HTMLElement>('.credits')!
  const button = dialog.querySelector('button')!

  function setCredits(visible: boolean) {
    story.hidden = visible
    credits.hidden = !visible
    button.textContent = visible ? '戦果を見る' : 'クレジットへ'
    dialog.scrollTop = 0
  }

  setCredits(false)
  if (onClose) dialog.addEventListener('close', onClose, { once: true })
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (event.repeat && (event.code === 'Enter' || event.code === 'Space')) event.preventDefault()
  }
  button.onclick = () => {
    if (credits.hidden) setCredits(true)
    else dialog.close()
  }
  dialog.showModal()
}
