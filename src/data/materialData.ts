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
  /** Ready-to-use URL of the inline counterpart of `fileUrl`. */
  previewUrl?: string
  /** File name of the inline counterpart, e.g. a PDF beside a .pptx. */
  preview?: string
  size?: string
}

export type MaterialAction = 'view' | 'download'

/** How a `view` request is satisfied for one material. */
export type MaterialViewer =
  | { kind: 'embed'; format: PreviewFormat; url: string }
  | { kind: 'external'; url: string }
  | { kind: 'unavailable' }

export type PreviewFormat = 'pdf' | 'image' | 'video' | 'audio'

/** Extensions each inline viewer can handle. Adding a format is one entry here. */
const previewFormats: Record<PreviewFormat, string[]> = {
  pdf: ['pdf'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg'],
  video: ['mp4', 'webm', 'ogv'],
  audio: ['mp3', 'wav', 'ogg', 'm4a'],
}

const formatByExtension = new Map<string, PreviewFormat>(
  Object.entries(previewFormats).flatMap(([format, extensions]) => extensions.map((extension) => [extension, format as PreviewFormat])),
)

/** Lower-case file extension of a URL or path, ignoring any query string. */
export const fileExtension = (target?: string) => {
  if (!target) return ''
  const withoutQuery = target.split(/[?#]/)[0]
  const name = withoutQuery.split('/').pop() ?? ''
  return name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
}

/** File name of a URL or path, ignoring any query string. */
export const fileName = (target?: string) => {
  if (!target) return ''
  const withoutQuery = target.split(/[?#]/)[0]
  return withoutQuery.split('/').pop() ?? ''
}

/** Inline viewer capable of showing a file, or null when the browser cannot. */
export const previewFormat = (target?: string): PreviewFormat | null =>
  formatByExtension.get(fileExtension(target)) ?? null

/** True when the material has a file the visitor can download or open. */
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
  slides: { label: 'Presentation', icon: 'slides', actions: ['view', 'download'] },
  recording: { label: 'Recording', icon: 'play', actions: ['view', 'download'] },
  document: { label: 'Document', icon: 'document', actions: ['view', 'download'] },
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
 * How a `view` request is satisfied. Deliberately intent-driven rather than
 * per-material: an explicit preview wins, then an explicit external URL, then
 * a downloadable file the browser can render itself.
 */
export const materialViewer = (material: Material): MaterialViewer => {
  const previewKind = previewFormat(material.previewUrl)
  if (material.previewUrl && previewKind) return { kind: 'embed', format: previewKind, url: material.previewUrl }

  if (material.url) return { kind: 'external', url: material.url }

  const fileKind = previewFormat(material.fileUrl)
  if (material.fileUrl && fileKind) return { kind: 'embed', format: fileKind, url: material.fileUrl }

  return { kind: 'unavailable' }
}

export const materialActionMeta: Record<MaterialAction, { label: string; icon: IconName; primary?: boolean }> = {
  view: { label: 'View', icon: 'eye', primary: true },
  download: { label: 'Download', icon: 'download' },
}

const actionAvailable: Record<MaterialAction, (material: Material) => boolean> = {
  view: (material) => materialViewer(material).kind !== 'unavailable' || isDownloadable(material),
  download: isDownloadable,
}

const openInNewTab = (url: string) => window.open(url, '_blank', 'noopener,noreferrer')

/** What a page provides so `view` can render inside the app instead of navigating away. */
export type MaterialPreviewHandler = (material: Material) => void
export type MaterialActionHandlers = { preview: MaterialPreviewHandler }

const openMaterial = (material: Material, preview: MaterialPreviewHandler) => {
  const viewer = materialViewer(material)
  if (viewer.kind === 'embed') preview(material)
  else if (viewer.kind === 'external') openInNewTab(viewer.url)
}

const isCrossOrigin = (url: string) => {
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

const actionHandlers: Record<MaterialAction, (material: Material, handlers: MaterialActionHandlers) => void> = {
  view: (material, handlers) => openMaterial(material, handlers.preview),
  download: downloadMaterial,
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

/**
 * Destination for an action that leaves the app, so it can be a real link. A
 * link survives popup blockers and gives the address bar the target URL, which
 * `window.open` cannot do once a browser decides to block it.
 */
export const materialActionHref = (action: MaterialAction, material: Material): string | null => {
  if (action === 'download') return downloadHref(material)
  if (!actionAvailable[action](material)) return null
  const viewer = materialViewer(material)
  return viewer.kind === 'external' ? viewer.url : null
}

/**
 * Where a link opens. Same-site destinations stay in the tab so the visit can
 * never be swallowed by a popup blocker; other sites open in a new tab so the
 * guide is not navigated away from.
 */
export const materialActionTarget = (href: string): '_blank' | undefined => (isCrossOrigin(href) ? '_blank' : undefined)

export const runMaterialAction = (action: MaterialAction, material: Material, handlers: MaterialActionHandlers) => {
  if (actionAvailable[action](material)) actionHandlers[action](material, handlers)
}
