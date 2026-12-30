const SIZE = 256

/** Abre la foto y la redibuja. Al redibujarla se pierden los datos ocultos, como la ubicación. */
async function withImage<T>(file: File, use: (img: HTMLImageElement) => T | Promise<T>): Promise<T> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return await use(img)
  } finally { URL.revokeObjectURL(url) }
}

/** El cuadrado del centro, de `size` px de lado. */
function square(img: HTMLImageElement, size: number) {
  const side = Math.min(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
  return canvas
}

/** Selfie: el cuadrado del centro, achicado. */
export const squarePhoto = (file: File) => withImage(file, img => square(img, SIZE).toDataURL('image/jpeg', 0.82))

const jpeg = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('Sin imagen')), 'image/jpeg', quality))

/** Lo que puede pesar una foto de la galería. Storage rechaza a partir de 512.000 bytes. */
export const MAX_BYTES = 480_000

/** Foto de la galería: entera, liviana, y una miniatura cuadrada para la grilla. */
export const shrink = (file: File) => withImage(file, async img => {
  const long = Math.max(img.naturalWidth, img.naturalHeight)
  let full: Blob | undefined
  // Con mucho detalle puede no alcanzar con bajar la calidad: ahí también se achica.
  for (const [side, quality] of [[1600, .8], [1600, .65], [1280, .65], [1024, .55], [800, .45]]) {
    const scale = Math.min(1, side / long), canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    full = await jpeg(canvas, quality)
    if (full.size <= MAX_BYTES) break
  }
  return { full: full!, thumb: await jpeg(square(img, 360), .7) }
})
