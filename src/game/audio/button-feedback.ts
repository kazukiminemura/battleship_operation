/** Listen before React removes an activated button during a screen transition. */
export function bindButtonFeedback(root: Document, play: () => void) {
  root.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return
    const control = event.target.closest('button, summary, [role="button"]')
    if (!control || control.matches(':disabled, [aria-disabled="true"]')) return
    if (control.matches('.sd-hlg-cell:not(.sd-hlg-cell--valid)')) return
    play()
  }, true)
  root.addEventListener('change', event => {
    const target = event.target
    if (target instanceof Element && target.matches('select:enabled, .sd-root input[type="checkbox"]:enabled')) play()
  }, true)
  // Custom weapon-slot controls implement keyboard activation without a native click.
  root.addEventListener('keydown', event => {
    if (!event.repeat && (event.key === 'Enter' || event.key === ' ') &&
      event.target instanceof Element && event.target.matches('[role="button"]:not(button):not([aria-disabled="true"])')) play()
  }, true)
}
