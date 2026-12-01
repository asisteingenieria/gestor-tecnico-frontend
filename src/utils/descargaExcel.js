// Descargas en Excel que arma el servidor (respuesta axios con responseType 'blob').

/** Guarda el archivo de la respuesta con el nombre que manda el servidor (o `porDefecto`). */
export function guardarRespuesta(response, porDefecto) {
    const disposicion = response.headers?.['content-disposition'] || '';
    const nombre = disposicion.match(/filename="?([^"]+)"?/)?.[1] || porDefecto;
    const url = URL.createObjectURL(response.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(url);
    return nombre;
}

/** El servidor responde los errores como JSON, pero la petición pide un blob. */
export async function mensajeDeErrorBlob(err, porDefecto = 'No se pudo descargar el Excel') {
    const data = err?.response?.data;
    if (data instanceof Blob) {
        try { return JSON.parse(await data.text()).message || porDefecto; } catch { /* no era JSON */ }
    }
    return data?.message || porDefecto;
}
