import { useEffect, useState } from "react";

// A blob: URL for an <img>, revoked when the blob changes or the component unmounts. The URL is set
// from a microtask so the effect does not set state synchronously.
export function useObjectUrl(blob: Blob | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const objectUrl = URL.createObjectURL(blob);
    let live = true;
    queueMicrotask(() => live && setUrl(objectUrl));
    return () => {
      live = false;
      URL.revokeObjectURL(objectUrl);
      setUrl(undefined);
    };
  }, [blob]);
  return blob ? url : undefined;
}
