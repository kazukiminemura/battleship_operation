import './reset-control.css'

export function createResetControl(onConfirm: () => void) {
  const button = document.querySelector<HTMLButtonElement>('#game-reset')!
  const dialog = document.querySelector<HTMLDialogElement>('#game-reset-dialog')!
  const error = dialog.querySelector<HTMLElement>('[role="alert"]')!

  button.addEventListener('click', () => {
    error.hidden = true
    dialog.showModal()
  })
  // Enter and Space must not also activate the start screen behind the dialog.
  for (const control of [button, dialog]) {
    control.addEventListener('keydown', event => event.stopPropagation())
  }
  dialog.querySelector('[data-confirm]')!.addEventListener('click', () => {
    try {
      onConfirm()
    } catch {
      error.hidden = false
    }
  })
  return {
    show() { button.hidden = false },
    hide() {
      dialog.close()
      button.hidden = true
    },
  }
}
