import { describe, expect, test } from 'bun:test'
import { makeRoomCode, parseViewerMessage } from '../src/shared/room'
import { toUrl } from '../src/shared/url'

describe('toUrl', () => {
  test.each([
    ['https://example.com/a', 'https://example.com/a'],
    ['netflix.com', 'https://netflix.com'],
    ['example.com:8080/x?y=1', 'https://example.com:8080/x?y=1'],
    ['localhost:3000', 'http://localhost:3000'],
    ['  youtube.com ', 'https://youtube.com'],
    ['cat videos', 'https://duckduckgo.com/?q=cat%20videos'],
    ['what is example.com', 'https://duckduckgo.com/?q=what%20is%20example.com'],
    ['javascript:alert(1)', 'https://duckduckgo.com/?q=javascript%3Aalert(1)'],
    ['file:///etc/passwd', 'https://duckduckgo.com/?q=file%3A%2F%2F%2Fetc%2Fpasswd']
  ])('%s', (input, expected) => expect(toUrl(input)).toBe(expected))

  test('ignores blank input', () => expect(toUrl('   ')).toBeNull())
})

test('room codes are unambiguous and do not repeat', () => {
  const codes = Array.from({ length: 500 }, makeRoomCode)
  for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/)
  expect(new Set(codes).size).toBe(codes.length)
})

test('viewers can only say hello and control playback', () => {
  expect(parseViewerMessage({ t: 'hello', extra: 1 })).toEqual({ t: 'hello' })
  expect(parseViewerMessage({ t: 'control', action: 'pause' })).toEqual({ t: 'control', action: 'pause' })
  for (const bad of [null, 'hello', {}, { t: 'control', action: 'seek' }, { t: 'stats' }]) {
    expect(parseViewerMessage(bad)).toBeNull()
  }
})
