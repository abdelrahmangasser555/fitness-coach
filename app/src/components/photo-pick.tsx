// Device photo picking: the phone's own camera or its photo gallery, never a cloud file browser.
// `capture` opens the camera straight away; a plain `accept="image/*"` opens the gallery / photo picker.
import { useRef, useState, type ReactNode } from 'react'
import { Camera, Images } from 'lucide-react'
import { Drawer } from '@/components/points-system'

/** Hidden camera + gallery inputs. `pick('camera' | 'gallery')` opens one; `onFiles` gets images only. */
export function usePhotoInputs({ multiple, onFiles }: { multiple?: boolean; onFiles: (files: File[]) => void }) {
  const cam = useRef<HTMLInputElement>(null); const lib = useRef<HTMLInputElement>(null)
  const take = (e: React.ChangeEvent<HTMLInputElement>) => { const fs = Array.from(e.target.files ?? []).filter((f) => !f.type || f.type.startsWith('image/')); e.target.value = ''; if (fs.length) onFiles(fs) }
  const inputs = (<>
    <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={take} data-photo-camera />
    <input ref={lib} type="file" accept="image/*" multiple={multiple} hidden onChange={take} data-photo-gallery />
  </>)
  return { inputs, pick: (src: 'camera' | 'gallery') => (src === 'camera' ? cam : lib).current?.click() }
}

/** A small "Take photo / Choose from gallery" drawer, for one picture (group, family, partner photos). */
export function usePhotoSource(onFile: (file: File) => void, title = 'Add a photo') {
  const [open, setOpen] = useState(false)
  const { inputs, pick } = usePhotoInputs({ onFiles: (fs) => onFile(fs[0]) })
  const choose = (src: 'camera' | 'gallery') => { setOpen(false); pick(src) }
  // portal events still bubble through the React tree: keep taps in the drawer away from parent buttons/cards
  const node = (<span className="contents" onClick={(e) => e.stopPropagation()}>
    {inputs}
    <Drawer open={open} onClose={() => setOpen(false)} title={title}>
      <div className="grid grid-cols-2 gap-2.5 pb-2" data-photo-source>
        <SourceButton icon={<Camera size={26} />} label="Take photo" sub="Camera" onClick={() => choose('camera')} data="camera" />
        <SourceButton icon={<Images size={26} />} label="Gallery" sub="Your photos" onClick={() => choose('gallery')} data="gallery" />
      </div>
    </Drawer>
  </span>)
  return { node, open: () => setOpen(true) }
}

export function SourceButton({ icon, label, sub, onClick, data, className }: { icon: ReactNode; label: string; sub?: string; onClick: () => void; data: string; className?: string }) {
  return (
    <button type="button" onClick={onClick} data-photo-src={data} className={'flex flex-col items-center justify-center gap-1.5 rounded-[22px] bg-secondary px-3 py-4 text-center ring-1 ring-border active:scale-[0.98] transition ' + (className ?? '')}>
      <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] text-white shadow-[0_6px_18px_-6px_var(--move)]">{icon}</span>
      <span className="text-[14.5px] font-bold leading-tight">{label}</span>
      {sub && <span className="text-[11.5px] leading-tight text-muted-foreground">{sub}</span>}
    </button>
  )
}
