import { describe, expect, test } from 'bun:test'
import { hifi, makeRoomCode, parseViewerMessage } from '../src/shared/room'
import { chooseSource, type FrameReport, pictureOf } from '../src/page/source'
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

test('viewers can only say what the room understands', () => {
  expect(parseViewerMessage({ t: 'hello', extra: 1 })).toEqual({ t: 'hello' })
  expect(parseViewerMessage({ t: 'control', action: 'pause' })).toEqual({ t: 'control', action: 'pause' })
  expect(parseViewerMessage({ t: 'answer', call: 'a', sdp: 'b' })).toEqual({ t: 'answer', call: 'a', sdp: 'b' })
  for (const bad of [{ t: 'answer', call: 'a' }, { t: 'answer', call: 'a', sdp: 'x'.repeat(70_000) }, null, 'hello', {}, { t: 'control', action: 'seek' }, { t: 'stats' }]) {
    expect(parseViewerMessage(bad)).toBeNull()
  }
})

test('asks for stereo film sound', () => {
  expect(hifi('a=fmtp:111 minptime=10;useinbandfec=1')).toBe(
    'a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;maxaveragebitrate=160000'
  )
})

describe('choosing what to share', () => {
  const frame = (id: string, patch: Partial<FrameReport> = {}): FrameReport => ({
    id,
    hasVideo: true,
    paused: false,
    protected: false,
    blocked: false,
    area: 100,
    ...patch
  })

  test('one copy-protected frame stops everything', () => {
    const frames = [frame('film'), frame('ad', { hasVideo: false, protected: true })]
    expect(pictureOf(frames)).toBe('protected')
    expect(chooseSource(frames, 'film')).toBeNull()
  })

  test('says why there is no picture', () => {
    expect(pictureOf([])).toBe('none')
    expect(pictureOf([frame('a', { blocked: true })])).toBe('blocked')
    expect(pictureOf([frame('a', { blocked: true }), frame('b')])).toBe('ok')
  })

  test('picks the biggest playing video and stays with it', () => {
    const big = frame('big', { area: 900 })
    expect(chooseSource([frame('small'), big], null)).toBe('big')
    expect(chooseSource([frame('small'), big], 'small')).toBe('small')
    expect(chooseSource([frame('small', { paused: true }), big], 'small')).toBe('big')
    expect(chooseSource([frame('small', { paused: true })], 'small')).toBe('small')
  })
})
