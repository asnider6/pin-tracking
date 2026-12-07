import { useEffect, useState } from "react";

/** A small round picture of a pin's photo, or an empty badge when there isn't one. */
export const Thumb = ({ photo, owned, large = false }: { photo: Blob | null; owned: boolean; large?: boolean }) => {
  const className = ["thumb", owned ? "" : "is-want", large ? "large" : ""].filter((name) => name !== "").join(" ");
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (photo === null || typeof URL.createObjectURL !== "function") return undefined;
    const created = URL.createObjectURL(photo);
    setUrl(created);
    return () => {
      URL.revokeObjectURL(created);
      setUrl(null);
    };
  }, [photo]);
  return url === null ? <span className={className} aria-hidden="true" /> : <img className={className} src={url} alt="" />;
};
