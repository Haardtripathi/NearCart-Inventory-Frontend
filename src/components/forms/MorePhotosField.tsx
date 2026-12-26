import { useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { toast } from 'react-hot-toast'

import { uploadImage } from '@/features/uploads/uploads.api'
import { parseApiError } from '@/lib/utils'

const MOST = 5

/** Other sides of the pack: customers can swipe through them. */
export function MorePhotosField({ value, onChange }: { value: string[]; onChange: (urls: string[]) => void }) {
  const input = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)

  const add = async (files: File[]) => {
    setUploading(true)
    let urls = value
    try {
      for (const file of files.slice(0, MOST - value.length)) {
        urls = [...urls, (await uploadImage(file, 'product')).url]
        onChange(urls)
      }
    } catch (error) {
      toast.error(parseApiError(error).message || 'That photo could not be added')
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {value.map((url, index) => (
        <div key={url} className="relative h-20 w-20">
          <img src={url} alt={`Photo ${index + 2}`} className="h-full w-full rounded-xl border border-slate-200 object-cover" />
          <button
            type="button"
            aria-label={`Remove photo ${index + 2}`}
            className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-900 p-1 text-white"
            onClick={() => onChange(value.filter((other) => other !== url))}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      {value.length < MOST ? (
        <button
          type="button"
          disabled={uploading}
          className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:border-slate-500"
          onClick={() => input.current?.click()}
        >
          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          Add photos
        </button>
      ) : null}
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(event) => void add(Array.from(event.target.files ?? []))} />
    </div>
  )
}
