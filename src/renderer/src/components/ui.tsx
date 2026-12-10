import type { ComponentProps } from 'react'

const BUTTON =
  'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 font-semibold whitespace-nowrap transition-colors duration-150 disabled:opacity-50'

const VARIANTS = {
  primary: 'bg-ticket text-ticket-ink enabled:hover:bg-white',
  secondary: 'bg-raised text-ivory enabled:hover:bg-line',
  danger: 'bg-raised text-live-soft enabled:hover:bg-live enabled:hover:text-white'
}

export function Button({
  variant = 'secondary',
  className = '',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }) {
  return <button type="button" className={`${BUTTON} ${VARIANTS[variant]} ${className}`} {...props} />
}

export function IconButton({
  label,
  shortcut,
  active,
  className = '',
  ...props
}: ComponentProps<'button'> & { label: string; shortcut?: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`no-drag grid size-8 shrink-0 place-items-center rounded-lg transition-colors duration-150 disabled:opacity-30 ${
        active ? 'bg-raised text-ticket' : 'text-dim enabled:hover:bg-raised enabled:hover:text-ivory'
      } ${className}`}
      {...props}
    />
  )
}

export function Switch({
  label,
  hint,
  checked,
  onChange
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-6 py-3">
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-[13px] text-dim">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="relative mt-0.5 h-5.5 w-9.5 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition-colors duration-150 before:absolute before:top-0.75 before:left-0.75 before:size-4 before:rounded-full before:bg-dim before:transition-transform before:duration-150 checked:bg-ticket checked:before:translate-x-4 checked:before:bg-ticket-ink"
      />
    </label>
  )
}
