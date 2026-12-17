import { useLayoutEffect, useRef, type ReactNode } from 'react'

export function confirmAdmin(action: string, detail: string, danger = false): Promise<boolean> {
  const dialog = document.createElement('dialog')
  dialog.className = 'admin-dialog'
  dialog.setAttribute('aria-labelledby', 'admin-question')
  dialog.setAttribute('aria-describedby', 'admin-consequence')
  const title = document.createElement('h2')
  title.id = 'admin-question'
  title.textContent = action + '?'
  const description = document.createElement('p')
  description.id = 'admin-consequence'
  description.textContent = detail
  const actions = document.createElement('div')
  actions.className = 'dialog-actions'
  const cancel = document.createElement('button')
  cancel.className = 'btn-secondary'
  cancel.textContent = 'Hủy'
  cancel.autofocus = true
  cancel.onclick = () => dialog.close()
  const accept = document.createElement('button')
  accept.className = danger ? 'btn-primary confirm-danger' : 'btn-primary'
  accept.textContent = action
  accept.onclick = () => dialog.close('confirmed')
  actions.append(cancel, accept)
  dialog.append(title, description, actions)
  document.body.append(dialog)
  return new Promise(resolve => {
    dialog.onclose = () => {
      dialog.remove()
      resolve(dialog.returnValue === 'confirmed')
    }
    dialog.showModal()
  })
}

export function RefundDialog({ children, busy, cancel }: {
  children: ReactNode; busy: boolean; cancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.querySelector('button[type="button"]')?.setAttribute('autofocus', '')
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="admin-dialog refund-dialog" aria-labelledby="refund-title"
    onCancel={event => { event.preventDefault(); if (!busy) cancel() }}>
    <h2 id="refund-title">Hoàn tiền đơn hàng</h2>
    {children}
  </dialog>
}
