// Not in TypeScript's DOM types: only some browsers have it (Chrome on Android and macOS).
interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>
}
type BarcodeDetectorClass = new (options: { formats: string[] }) => BarcodeDetectorLike

export function getBarcodeDetector() {
  return (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector
}

/** False on browsers without a built-in reader; there a USB scanner or typing works. */
export function canScanWithCamera() {
  return Boolean(getBarcodeDetector()) && typeof navigator.mediaDevices?.getUserMedia === 'function'
}
