import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { InlineNotice } from '@/components/common'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui'
import { normalizeBarcode } from '@/features/catalog-cart/catalog-cart.logic'
import { getBarcodeDetector } from './barcode-detector'
import { ScanLog, type ScanEntry } from './ScanLog'

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf', 'code_128']
/** The same code counts again only after it has been out of view this long. */
const REPEAT_AFTER_MS = 2000

export function ScanDialog({
  open,
  onClose,
  onCode,
  entries,
  canAdd,
  onUndo,
  onDismiss,
}: {
  open: boolean
  onClose: () => void
  onCode: (code: string) => void
  entries: ScanEntry[]
  canAdd: boolean
  onUndo: (entry: ScanEntry) => void
  onDismiss: () => void
}) {
  const { t } = useTranslation('masterCatalog')

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-10">
          <DialogTitle>{t('shop.scanTitle')}</DialogTitle>
          <DialogDescription>{t('shop.scanDescription')}</DialogDescription>
        </DialogHeader>
        <Camera onCode={onCode} />
        <div className="mt-3">
          <ScanLog entries={entries.slice(0, 2)} canAdd={canAdd} onUndo={onUndo} onDismiss={onDismiss} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Camera({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useTranslation('masterCatalog')
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    onCodeRef.current = onCode
  }, [onCode])

  useEffect(() => {
    const Detector = getBarcodeDetector()
    const video = videoRef.current

    if (!Detector || !video) {
      return
    }

    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    let last = { code: '', seenAt: 0 }

    const start = async () => {
      try {
        const detector = new Detector({ formats: FORMATS })
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })

        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        video.srcObject = stream
        await video.play()

        const look = async () => {
          const codes = await detector.detect(video).catch(() => [])
          const code = codes.map((entry) => normalizeBarcode(entry.rawValue)).find(Boolean)

          if (code && !stopped) {
            const now = Date.now()
            const isNew = code !== last.code || now - last.seenAt > REPEAT_AFTER_MS
            last = { code, seenAt: now }

            if (isNew) {
              navigator.vibrate?.(60)
              onCodeRef.current(code)
            }
          }

          if (!stopped) {
            timer = window.setTimeout(() => void look(), 200)
          }
        }

        void look()
      } catch {
        if (!stopped) {
          setBlocked(true)
        }
      }
    }

    void start()

    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  return blocked ? (
    <InlineNotice tone="warning">{t('shop.cameraBlocked')}</InlineNotice>
  ) : (
    <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full rounded-md bg-slate-900 object-cover" />
  )
}
