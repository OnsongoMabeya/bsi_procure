import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchProtectedFile } from '../utils/protectedFiles';

export function ProtectedFileLink({ filePath, children, download, ...props }) {
  const { token } = useAuth();
  const [error, setError] = useState('');

  const openFile = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const blob = await fetchProtectedFile(filePath, token);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      if (download) {
        link.download = typeof download === 'string' ? download : '';
      } else {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (fetchError) {
      setError(fetchError.message);
    }
  };

  return (
    <>
      <a href="#" {...props} onClick={openFile}>{children}</a>
      {error && <span role="alert" style={{ color: 'var(--red)', marginLeft: 8 }}>{error}</span>}
    </>
  );
}

export function ProtectedImage({ filePath, alt, ...props }) {
  const { token } = useAuth();
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    fetchProtectedFile(filePath, token)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch((fetchError) => {
        if (!cancelled) setError(fetchError.message);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filePath, token]);

  if (error) return <span role="alert" style={{ color: 'var(--red)' }}>{error}</span>;
  return src ? <img src={src} alt={alt} {...props} /> : <span aria-label={`Loading ${alt}`} />;
}
