import { useEffect, useState } from 'react'

export type Plan = {
  id: string
  name: string
  price_vnd: number
  duration_days: number | null
  max_devices: number
}

export type Product = {
  category?: string | null
  operating_systems?: string[]
  id: string
  slug: string
  name: string
  short_description: string
  is_free: boolean
  created_at: string
  plans: Plan[]
}

export type Installer = { platform: string; version: string; file_size_bytes: number }

export function platformName(code: string) {
  const [system, ...arch] = code.split('-')
  const names: Record<string, string> = { windows: 'Windows', darwin: 'macOS', macos: 'macOS', linux: 'Linux' }
  const cpu = arch.join('-')
  const label = cpu === 'x86_64' ? 'x64' : cpu === 'aarch64' ? 'ARM64' : cpu
  return [names[system] || system, label].filter(Boolean).join(' · ')
}

export type ProductDetail = Product & {
  installers: Installer[]
  content_md: string
  releases: { version: string; published_at: string | null; changelog_md: string }[]
}

export type PublicConfig = {
  support_email: string | null
  support_contact_url: string | null
  min_deposit_vnd?: number
  deposit_promo_enabled?: boolean
  deposit_promo_percent?: number
  deposit_promo_min_vnd?: number
  deposit_promo_title?: string
  affiliate_enabled?: boolean
  affiliate_commission_percent?: number
}

type Result<T> = { state: 'loading' } | { state: 'error'; code: number } | { state: 'ready'; value: T }

/** Abort old requests so a slower filter cannot replace a newer result. */
export function useApi<T>(path: string) {
  const [result, setResult] = useState<Result<T>>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setResult({ state: 'loading' })
    async function load() {
      try {
        const response = await fetch('/api/v1/' + path, { signal: controller.signal })
        if (!response.ok) {
          setResult({ state: 'error', code: response.status })
          return
        }
        const value: T = await response.json()
        if (!controller.signal.aborted) setResult({ state: 'ready', value })
      } catch {
        if (!controller.signal.aborted) setResult({ state: 'error', code: 0 })
      }
    }
    void load()
    return () => controller.abort()
  }, [path, attempt])
  return { result, retry: () => setAttempt(current => current + 1) }
}

export const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
