const MAX_SOURCE_BYTES = 10 * 1024 * 1024
const MAX_UPLOAD_BYTES = 1024 * 1024
const PHOTO_SIZE = 256

export async function prepareProfilePhoto(file: File): Promise<Blob> {
	if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
	if (file.size > MAX_SOURCE_BYTES) throw new Error('Choose an image smaller than 10 MB.')

	const sourceUrl = URL.createObjectURL(file)
	try {
		const image = new Image()
		image.src = sourceUrl
		await image.decode()
		const canvas = document.createElement('canvas')
		canvas.width = PHOTO_SIZE
		canvas.height = PHOTO_SIZE
		const context = canvas.getContext('2d')
		if (!context) throw new Error('Could not prepare this photo.')
		const side = Math.min(image.naturalWidth, image.naturalHeight)
		context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
		const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
		if (!photo || photo.size > MAX_UPLOAD_BYTES) throw new Error('Could not prepare this photo. Try another image.')
		return photo
	} catch (error) {
		if (error instanceof DOMException) throw new Error('Could not open this image. Try another file.')
		throw error
	} finally {
		URL.revokeObjectURL(sourceUrl)
	}
}

export function photoToDataUrl(photo: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result))
		reader.onerror = () => reject(new Error('Could not save this photo.'))
		reader.readAsDataURL(photo)
	})
}
