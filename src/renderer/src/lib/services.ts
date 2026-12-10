export interface Service {
  name: string
  url: string
  color: string
}

export const SHAREABLE: Service[] = [
  { name: 'YouTube', url: 'https://www.youtube.com', color: '#b3001b' },
  { name: 'Twitch', url: 'https://www.twitch.tv', color: '#6a34d1' },
  { name: 'Vimeo', url: 'https://vimeo.com', color: '#14706a' }
]

/** DRM services: they play here, but their video must not be re-streamed. */
export const PROTECTED: Service[] = [
  { name: 'Netflix', url: 'https://www.netflix.com', color: '#8f0710' },
  { name: 'Crunchyroll', url: 'https://www.crunchyroll.com', color: '#a84505' },
  { name: 'Prime Video', url: 'https://www.primevideo.com', color: '#075a7d' },
  { name: 'Disney+', url: 'https://www.disneyplus.com', color: '#16307c' },
  { name: 'HBO Max', url: 'https://www.hbomax.com', color: '#41207f' }
]
