const pictures = new Map<string, Promise<ImageBitmap>>();

/** Trae una lámina una sola vez. Con `Image.decode()` una pestaña en segundo plano se quedaba esperando para siempre. */
export function picture(url: string): Promise<ImageBitmap> {
  let found = pictures.get(url);
  if (!found) {
    found = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`No se pudo traer ${url}: ${response.status}`);
      return response.blob();
    }).then((blob) => createImageBitmap(blob));
    // Si falló, la próxima vez se intenta de nuevo.
    found.catch(() => pictures.delete(url));
    pictures.set(url, found);
  }
  return found;
}
