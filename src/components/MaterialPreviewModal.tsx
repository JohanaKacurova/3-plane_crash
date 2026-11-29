import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import {
  downloadMaterial,
  materialActionDisplay,
  materialKinds,
  materialViewer,
  type Material,
  type PreviewFormat,
} from '../data/materialData'

type MaterialPreviewModalProps = {
  material: Material | null
  onClose: () => void
}

/** Renders one material inline. Adding a format means adding a branch here. */
const PreviewBody = ({ format, url, title }: { format: PreviewFormat; url: string; title: string }) => {
  if (format === 'image') return <img className="preview-image" src={url} alt={title} />

  if (format === 'video') return <video className="preview-media" src={url} controls playsInline />

  if (format === 'audio') return <audio className="preview-audio" src={url} controls />

  return <iframe className="preview-frame" src={url} title={title} />
}

export function MaterialPreviewModal({ material, onClose }: MaterialPreviewModalProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [material?.id])

  useEffect(() => {
    if (!material) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [material, onClose])

  useEffect(() => {
    if (!material) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [material])

  if (!material) return null

  const viewer = materialViewer(material)
  const kind = materialKinds[material.kind]
  const embed = viewer.kind === 'embed' && !failed ? viewer : null
  const download = materialActionDisplay('download', material)

  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="preview-modal" role="dialog" aria-modal="true" aria-label={material.title}>
        <div className="preview-head">
          <div>
            <p className="eyebrow mb-1">
              <Icon name={kind.icon} /> {kind.label}
              {material.size && <span className="preview-size"> · {material.size}</span>}
            </p>
            <h2>{material.title}</h2>
          </div>
          <button className="modal-close dark position-static" onClick={onClose} aria-label="Close preview">
            <Icon name="close" />
          </button>
        </div>

        <div className="preview-stage">
          {embed ? (
            <PreviewBody format={embed.format} url={embed.url} title={material.title} />
          ) : (
            <div className="preview-fallback">
              <Icon name="slides" />
              <h3>{failed ? 'This preview could not be shown' : 'This file cannot be previewed in the browser'}</h3>
              <p>
                {material.file
                  ? `${material.file} has to be opened on your device. Download it to read it in full.`
                  : 'There is no inline copy of this material yet. Open the source to read it in full.'}
              </p>
              <div className="preview-fallback-actions">
                {material.file && (
                  <button className="material-btn primary" onClick={() => downloadMaterial(material)}>
                    <Icon name={download.icon} /> {download.label}
                  </button>
                )}
                {viewer.kind === 'external' && (
                  <a className="material-btn" href={viewer.url} target="_blank" rel="noopener noreferrer">
                    <Icon name="external" /> Open source
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="preview-foot">
          <p>{material.description}</p>
          <div className="preview-foot-actions">
            {viewer.kind === 'external' && (
              <a className="material-btn" href={viewer.url} target="_blank" rel="noopener noreferrer">
                <Icon name="external" /> Open source
              </a>
            )}
            {material.file && (
              <button className="material-btn primary" onClick={() => downloadMaterial(material)}>
                <Icon name={download.icon} /> {download.label}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
