import { useSyncExternalStore } from 'react'

export const ROUTES = ['studio', 'library', 'director', 'editor', 'archive', 'settings'] as const
export type Route = (typeof ROUTES)[number]

function current(): Route {
  const h = location.hash.replace(/^#\/?/, '') as Route
  return ROUTES.includes(h) ? h : 'studio'
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('hashchange', cb)
      return () => window.removeEventListener('hashchange', cb)
    },
    current,
  )
}

export function navigate(r: Route) {
  location.hash = `/${r}`
}
