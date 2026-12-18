import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { stories } from './Editorial'
import { Icon } from './Novix'
import type { Product } from './catalog'

type Entry = { name: string; href: string; group: string }
const pageIcons: Record<string, ComponentProps<typeof Icon>['name']> = {
  '/tai-khoan?tab=licenses': 'library', '/tai-khoan?tab=orders': 'orders', '/tai-khoan?tab=wallet': 'wallet',
  '/tai-khoan?tab=affiliate': 'affiliate', '/ho-tro': 'support', '/tai-lieu': 'note', '/thong-bao': 'bell',
  '/tai-khoan': 'user', '/y-tuong': 'zap', '/bao-mat': 'shield', '/blog': 'library', '/quen-mat-khau': 'help',
}
const pages: Entry[] = [
  ['Phần mềm', '/'], ['Thư viện bản quyền', '/tai-khoan?tab=licenses'],
  ['Đơn hàng', '/tai-khoan?tab=orders'], ['Ví & nạp tiền', '/tai-khoan?tab=wallet'],
  ['Trung tâm hỗ trợ', '/ho-tro'], ['Hướng dẫn sử dụng', '/tai-lieu'],
  ['Thông báo', '/thong-bao'], ['Ý tưởng phần mềm', '/y-tuong'],
  ['Blog NOVIX', '/blog'], ['Giới thiệu NOVIX', '/gioi-thieu'], ['Đăng ký nhận tin', '/nhan-tin'],
  ['Tài khoản', '/tai-khoan'], ['Tiếp thị liên kết', '/tai-khoan?tab=affiliate'],
  ['Quên mật khẩu', '/quen-mat-khau'], ['Chính sách bảo mật', '/bao-mat'],
  ['Chính sách hoàn tiền', '/hoan-tien'], ['Điều khoản dịch vụ', '/dieu-khoan'],
].map(([name, href]) => ({ name, href, group: 'Trang' }))
const links = pages.concat(stories.map(story => ({ name: story.title, href: '/blog/' + story.slug, group: 'Bài viết' })))
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

export function QuickSearch({ closeMenu }: { closeMenu: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [products, setProducts] = useState<Entry[]>([])
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState('')
  const term = query.trim()
  const words = fold(term).split(/\s+/)
  const matches = term ? links.filter(link => words.every(word => fold(link.name).includes(word))) : pages.slice(0, 6)
  const results = [...matches, ...products]

  useEffect(() => {
    const modal = dialog.current!
    function open() {
      if (modal.open) { input.current?.focus(); return }
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
      document.querySelectorAll<HTMLDetailsElement>('details[name="header-menu"][open]').forEach(menu => { menu.open = false })
      closeMenu()
      modal.showModal()
      input.current?.focus()
    }
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey && !event.isComposing) {
        event.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('novix-search', open)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('novix-search', open)
    }
  }, [closeMenu])

  useEffect(() => {
    if (term.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/v1/products?' + new URLSearchParams({ q: term, limit: '5' }), { signal: controller.signal })
        if (!response.ok) throw Error()
        const items: Product[] = await response.json()
        if (!controller.signal.aborted) {
          setProducts(items.map(item => ({ name: item.name, href: '/san-pham/' + encodeURIComponent(item.slug), group: 'Phần mềm' })))
          setStatus('')
        }
      } catch {
        if (!controller.signal.aborted) setStatus('Chưa tải được danh sách phần mềm.')
      }
    }, 260)
    return () => { clearTimeout(timer); controller.abort() }
  }, [term])

  function change(value: string) {
    setQuery(value)
    setIndex(0)
    if (value.trim() !== term) {
      setProducts([])
      setStatus(value.trim().length >= 2 ? 'Đang tìm phần mềm…' : '')
    }
    dialog.current?.querySelector('#quick-results')?.scrollTo(0, 0)
  }

  return <dialog ref={dialog} className="quick-search" aria-label="Tìm kiếm nhanh"
    onClose={() => change('')} onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
    <div>
      <div className="quick-field">
        <Icon name="search" />
        <input ref={input} type="text" role="combobox" aria-autocomplete="list" autoComplete="off" maxLength={100}
          aria-label="Tìm trang, bài viết và phần mềm" aria-controls="quick-results" aria-expanded="true"
          aria-activedescendant={results.length ? 'quick-' + index : undefined} placeholder="Tìm kiếm nhanh…"
          value={query} onChange={event => change(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !results.length) return
            if (event.key === 'Enter') {
              event.preventDefault()
              dialog.current?.close()
              location.assign(results[index].href)
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              setIndex(next)
              document.getElementById('quick-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }} />
        <button type="button" aria-label="Đóng tìm kiếm" onClick={() => dialog.current?.close()}>×</button>
      </div>
      <div className="quick-caption">{term ? 'Kết quả tìm kiếm' : 'Truy cập nhanh'}</div>
      <div role="listbox" aria-label="Kết quả tìm kiếm" id="quick-results">
        {results.map((item, i) => <a key={item.href} id={'quick-' + i} href={item.href} role="option" tabIndex={-1}
          aria-selected={i === index} onClick={event => { if (!event.metaKey && !event.ctrlKey) dialog.current?.close() }} onMouseMove={() => setIndex(i)}>
          <Icon name={item.group === 'Trang' ? pageIcons[item.href] ?? 'grid' : item.group === 'Bài viết' ? 'note' : 'download'} />
          <span>{item.name}</span><small>{item.group}</small>
        </a>)}
      </div>
      {(status || !results.length) && <p role="status">{status || 'Không tìm thấy kết quả. Hãy thử từ khóa khác.'}</p>}
      <div className="quick-keys"><span>↑ ↓ Chọn</span><span>Enter Mở</span><span>Esc Đóng</span></div>
    </div>
  </dialog>
}
