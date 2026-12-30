export async function fetchProtectedFile(filePath, token) {
  const normalizedPath = String(filePath || '').replace(/^\/+/, '');
  const response = await fetch(`/api/files?path=${encodeURIComponent(normalizedPath)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = 'Unable to load requested file';
    try {
      const result = await response.json();
      message = result.error || message;
    } catch {
      // Keep the generic message when the server response is not JSON.
    }
    throw new Error(message);
  }
  return response.blob();
}

export async function fetchProtectedFileBytes(filePath, token) {
  return new Uint8Array(await (await fetchProtectedFile(filePath, token)).arrayBuffer());
}

export async function downloadProtectedFile(filePath, fileName, token) {
  const blob = await fetchProtectedFile(filePath, token);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'download';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}
