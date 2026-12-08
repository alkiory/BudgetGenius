import { BrandDots } from "@presentation/components/loader";
import { resolveMediaUrl } from "@infrastructure/media-url";
import { Camera } from "@presentation/components/ui/animated-icons";
import type React from "react";
import { useEffect, useState } from "react";

/** The two letters a family or a person shows when there is no photo. */
export const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

interface FamilyPhotoProps {
  imageUrl?: string | null;
  name: string;
  /** Only the owner sees the camera; the API refuses anybody else anyway. */
  onImageChange?: (file: File) => Promise<void>;
  /** Accessible name for the picker button and the image. */
  label: string;
}

/**
 * The family's photo: the uploaded picture when there is one, the initials of
 * the name otherwise. A member's row uses the same fallback at a smaller size.
 */
export function FamilyPhoto({
  imageUrl,
  name,
  onImageChange,
  label,
}: FamilyPhotoProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(
    imageUrl ?? undefined,
  );

  // The saved photo arrives with the refreshed family, after the upload
  // resolves; adopt it so the preview does not stay on the local data URL.
  useEffect(() => {
    setPreviewUrl(imageUrl ?? undefined);
  }, [imageUrl]);

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !onImageChange) return;

    try {
      setIsUploading(true);
      setPreviewUrl(URL.createObjectURL(file));
      await onImageChange(file);
    } catch {
      setPreviewUrl(imageUrl ?? undefined);
    } finally {
      setIsUploading(false);
      // Let the same file be picked again after a failed upload.
      event.target.value = "";
    }
  };

  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl ring-1 ring-slate-200 dark:ring-white/10">
      {previewUrl ? (
        <img
          src={resolveMediaUrl(previewUrl)}
          alt={label}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-teal-500/15 text-lg font-semibold text-teal-700 dark:bg-teal-400/10 dark:text-teal-300">
          {initialsOf(name)}
        </div>
      )}

      {onImageChange && (
        <label
          htmlFor="family-photo-upload"
          title={label}
          className={`absolute inset-0 flex cursor-pointer items-center justify-center bg-black/50 transition-opacity ${
            isUploading ? "opacity-100" : "opacity-0 hover:opacity-100"
          }`}
        >
          {isUploading ? (
            <BrandDots size="md" className="text-white" />
          ) : (
            <Camera className="h-5 w-5 text-white" />
          )}
          <input
            id="family-photo-upload"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={handleFileChange}
            disabled={isUploading}
          />
        </label>
      )}
    </div>
  );
}
