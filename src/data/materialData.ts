import type { IconName } from '../components/Icon'

export type MaterialKind = 'slides' | 'recording' | 'document' | 'link'

export type Material = {
  /** `materials.id` from the database, or a stable demo id. */
  id: string
  /** The session this material belongs to. */
  lectureId: string
  title: string
  kind: MaterialKind
  description: string
  /** Ready-to-use URL of the downloadable file (Storage or a public asset). */
  fileUrl?: string
  /** File name shown to the visitor and suggested on download. */
  file?: string
  /** Destination opened for `link` materials. */
  url?: string
  size?: string
}

export type MaterialAction = 'view' | 'download'

/** File name of a URL or path, ignoring any query string. */
export const fileName = (target?: string) => {
  if (!target) return ''
  const withoutQuery = target.split(/[?#]/)[0]
  return withoutQuery.split('/').pop() ?? ''
}

/**
 * Seeded demo rows store only a bare file name ("opening-keynote.pdf"), meaning
 * the file ships with the app in `public/materials`. Anything with a slash is a
 * real Storage object path and needs `storageUrl()` instead.
 *
 * A few seeded names sit in the `previews/` subfolder rather than the root, so
 * the folder is looked up rather than assumed.
 */
const bundledInPreviews = new Set([
  'ai-that-works-for-everyone.pdf',
  'co-create-tomorrow.png',
  'designing-trust.pdf',
  'opening-keynote.pdf',
  'signals-from-the-future.pdf',
  'the-sustainable-network.pdf',
])

export const localMaterialUrl = (path?: string | null): string | null => {
  if (!path) return null
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('/')) return path
  if (path.includes('/')) return null
  return bundledInPreviews.has(path) ? `/materials/previews/${path}` : `/materials/${path}`
}

/** True when the material has a file the visitor can download. */
export const isDownloadable = (material: Material) => Boolean(material.fileUrl)

export type MaterialKindMeta = {
  label: string
  icon: IconName
  /** Actions a material of this kind offers, in display order. */
  actions: MaterialAction[]
  /** Per-kind wording for an action, when the default does not fit the medium. */
  actionLabels?: Partial<Record<MaterialAction, string>>
  /** Per-kind icon for an action, when the medium reads better with another symbol. */
  actionIcons?: Partial<Record<MaterialAction, IconName>>
}

export const materialKinds: Record<MaterialKind, MaterialKindMeta> = {
  slides: { label: 'Presentation', icon: 'slides', actions: ['download'] },
  recording: { label: 'Recording', icon: 'play', actions: ['download'] },
  document: { label: 'Document', icon: 'document', actions: ['download'] },
  link: {
    label: 'Link',
    icon: 'link',
    actions: ['view'],
    actionLabels: { view: 'Visit' },
    actionIcons: { view: 'external' },
  },
}

/** Kinds the admin form offers, in the order they are listed. */
export const materialKindOrder: MaterialKind[] = ['slides', 'recording', 'document', 'link']

/**
 * Where a `link` material points. Files are downloaded rather than previewed, so
 * this is the only destination the app ever navigates to.
 */
export const externalUrl = (material: Material): string | null => material.url || null

export const materialActionMeta: Record<MaterialAction, { label: string; icon: IconName; primary?: boolean }> = {
  view: { label: 'View', icon: 'eye', primary: true },
  download: { label: 'Download', icon: 'download', primary: true },
}

const actionAvailable: Record<MaterialAction, (material: Material) => boolean> = {
  view: (material) => Boolean(material.url),
  download: isDownloadable,
}

/**
 * Only an absolute URL can point at another origin. A site-relative one
 * ("/materials/x.pdf") is same-origin by definition, which also keeps this
 * usable outside a browser.
 */
const isCrossOrigin = (url: string) => {
  if (!/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url)) return false
  if (typeof window === 'undefined') return true
  try {
    return new URL(url, window.location.href).origin !== window.location.origin
  } catch {
    return true
  }
}

/**
 * Storage files live on another origin, where browsers ignore the `download`
 * attribute and open the file instead. The storage API accepts `?download=`
 * to send it as an attachment, so downloads work without a server of our own.
 */
const downloadHref = (material: Material) => {
  const { fileUrl } = material
  if (!fileUrl) return null
  if (!isCrossOrigin(fileUrl)) return fileUrl
  const url = new URL(fileUrl)
  url.searchParams.set('download', material.file || fileName(fileUrl) || 'download')
  return url.href
}

export const downloadMaterial = (material: Material) => {
  const href = downloadHref(material)
  if (!href) return
  const link = document.createElement('a')
  link.href = href
  if (material.file) link.download = material.file
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Actions offered by a material: its kind's actions narrowed to the data it actually has. */
export const materialActions = (material: Material): MaterialAction[] =>
  materialKinds[material.kind].actions.filter((action) => actionAvailable[action](material))

/** Label/icon for an action on a given material, honouring its kind's wording. */
export const materialActionDisplay = (action: MaterialAction, material: Material) => {
  const { label, icon, primary } = materialActionMeta[action]
  const kind = materialKinds[material.kind]
  return { label: kind.actionLabels?.[action] ?? label, icon: kind.actionIcons?.[action] ?? icon, primary }
}

/** Destination for an action, so it can always be a real link and never a dead button. */
export const materialActionHref = (action: MaterialAction, material: Material): string | null => {
  if (!actionAvailable[action](material)) return null
  return action === 'download' ? downloadHref(material) : externalUrl(material)
}

/**
 * Where a link opens. Same-site destinations stay in the tab so the visit can
 * never be swallowed by a popup blocker; other sites open in a new tab so the
 * guide is not navigated away from.
 */
export const materialActionTarget = (href: string): '_blank' | undefined => (isCrossOrigin(href) ? '_blank' : undefined)
