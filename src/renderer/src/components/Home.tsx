import { useState } from 'react'
import { PROTECTED, SHAREABLE, type Service } from '../lib/services'
import { Button } from './ui'

export function Home({ onOpen }: { onOpen: (input: string) => void }) {
  const [input, setInput] = useState('')

  return (
    <main className="absolute inset-0 overflow-y-auto bg-room">
      <div className="mx-auto flex min-h-full w-full max-w-[880px] flex-col justify-center px-8 py-12">
        <h1 className="text-[34px] leading-tight font-semibold tracking-[-0.025em]">What are we watching?</h1>

        <form
          className="mt-5 flex items-center gap-2 rounded-2xl bg-panel p-2 focus-within:bg-raised"
          onSubmit={(event) => {
            event.preventDefault()
            onOpen(input)
          }}
        >
          <input
            autoFocus
            aria-label="Address"
            value={input}
            spellCheck={false}
            placeholder="Paste a link or search"
            onChange={(event) => setInput(event.target.value)}
            className="h-12 min-w-0 flex-1 bg-transparent px-4 text-[17px] outline-none"
          />
          <Button type="submit" variant="primary" className="h-12 rounded-xl px-7 text-[15px]" disabled={!input.trim()}>
            Open
          </Button>
        </form>

        <div className="mt-12 grid gap-x-8 gap-y-10 md:grid-cols-[3fr_5fr]">
          <Shelf title="Watch with friends" note="These can be streamed to a room." services={SHAREABLE} onOpen={onOpen} />
          <Shelf
            title="Just on this screen"
            note="These play here, but block being shared."
            services={PROTECTED}
            onOpen={onOpen}
          />
        </div>
      </div>
    </main>
  )
}

function Shelf({
  title,
  note,
  services,
  onOpen
}: {
  title: string
  note: string
  services: Service[]
  onOpen: (input: string) => void
}) {
  return (
    <section>
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-0.5 text-[13px] text-dim">{note}</p>
      <ul className="mt-4 flex gap-2">
        {services.map((service) => (
          <li key={service.name} className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpen(service.url)}
              style={{ backgroundColor: service.color }}
              className="flex h-36 w-full items-end rounded-xl p-2.5 text-left text-[13px] leading-tight font-semibold text-white transition-[translate,filter] duration-200 ease-out hover:-translate-y-1 hover:brightness-120"
            >
              {service.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
