import './ending.css'
import { localMusic } from '../audio/local-music'

export function showEnding(): void {
  const dialog = document.querySelector<HTMLDialogElement>('#ending')!
  const story = dialog.querySelector<HTMLElement>('.epilogue')!
  const credits = dialog.querySelector<HTMLElement>('.credits')!
  if (localMusic) {
    credits.querySelector('#music-credit')!.textContent = 'Warship Gunner ／ Naval Ops: Commander ／ OpenAI Sound'
  }
  const button = dialog.querySelector('button')!

  function setCredits(visible: boolean) {
    story.hidden = visible
    credits.hidden = !visible
    button.textContent = visible ? '戦果を見る' : 'クレジットへ'
    dialog.scrollTop = 0
  }

  setCredits(false)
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
