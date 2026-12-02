import { useEffect, useState } from "react";
import { ImagePlus, Trash2, X } from "lucide-react";
import ImageCropDialog from "./ImageCropDialog";

// * Product image file validation limits.
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const ImagePreview = ({ image, alt, aspect }) => {
  // * Current preview source.
  const [src, setSrc] = useState(() => (typeof image === "string" && image.trim() ? image : null));

  // * Resolve the preview source and release temporary object URLs.
  useEffect(() => {
    if (typeof image === "string") {
      setSrc(image.trim() ? image : null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(image);
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);

  return (
    <img
      src={src ?? undefined}
      alt={alt}
      style={{ aspectRatio: String(aspect) }}
      className="w-28 rounded-lg border border-border object-cover"
    />
  );
};

const ImageUpload = ({
  initialImages = [],
  onChange,
  maxImages = 10,
  disabled = false,
  onUpload,
  imageLabel = "Product image",
  cropAspect = 1,
}) => {
  // * Pending crop queue and validation feedback.
  const [cropQueue, setCropQueue] = useState([]);
  const [error, setError] = useState("");
  // * Next image to crop.
  const currentFile = cropQueue[0] || null;

  // ---

  // ? Report the revised image list to the parent form.
  const emit = (next) => onChange?.(next);

  // ? Advance the queue and clear upload state when it is empty.
  const finishCurrentCrop = () => {
    const hasAnotherCrop = cropQueue.length > 1;
    setCropQueue((current) => current.slice(1));
    if (!hasAnotherCrop) onUpload?.(false);
  };

  // ? Validate image types, sizes and remaining upload capacity.
  const handleFiles = (files) => {
    if (!files.length || disabled) return;
    setError("");

    const remaining = maxImages - initialImages.length;
    if (remaining <= 0) {
      setError(`You can add up to ${maxImages} images.`);
      return;
    }

    const selected = Array.from(files);
    const accepted = selected.filter((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase();
      return (
        ACCEPTED_TYPES.includes(file.type) &&
        ["jpeg", "jpg", "png", "webp"].includes(extension) &&
        file.size <= MAX_FILE_SIZE
      );
    });

    if (accepted.length < selected.length) {
      setError("Only JPG, PNG, or WebP images up to 10 MB are allowed.");
    }
    if (!accepted.length) return;

    const queued = accepted.slice(0, remaining);
    if (accepted.length > remaining) {
      setError(`Only ${remaining} more image${remaining === 1 ? "" : "s"} can be added.`);
    }
    setCropQueue(queued);
    onUpload?.(true);
  };

  // ? Append the cropped image and advance to the next file.
  const handleCropConfirm = (croppedFile) => {
    emit([...initialImages, croppedFile]);
    finishCurrentCrop();
  };

  // ? Remove the selected image from the draft.
  const handleRemove = (index) => {
    emit(initialImages.filter((_, imageIndex) => imageIndex !== index));
  };

  return (
    <div className="space-y-3">
      {/* Current images and add-image control */}
      <div className="flex flex-wrap gap-3">
        {initialImages.map((image, index) => (
          <div
            key={
              typeof image === "string"
                ? `${image}-${index}`
                : `${image.name}-${image.lastModified}-${index}`
            }
            className="relative"
          >
            <ImagePreview image={image} alt={`${imageLabel} ${index + 1}`} aspect={cropAspect} />
            <button
              type="button"
              onClick={() => handleRemove(index)}
              disabled={disabled || Boolean(currentFile)}
              className="absolute -right-2 -top-2 rounded-full bg-destructive p-1 text-on-accent transition-colors nr-hover-danger-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={`Remove ${imageLabel.toLowerCase()} ${index + 1}`}
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        ))}

        {initialImages.length < maxImages ? (
          <label className="relative flex h-24 w-28 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-border text-text-muted transition-colors nr-hover-border nr-hover-text focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 has-disabled:cursor-not-allowed has-disabled:opacity-60">
            <ImagePlus className="h-6 w-6" aria-hidden="true" />
            <span className="mt-1 text-xs">Add image</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple={maxImages > 1}
              disabled={disabled || Boolean(currentFile)}
              className="sr-only"
              onChange={(event) => {
                handleFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
        ) : null}
      </div>

      <p className="text-xs leading-5 text-text-secondary">
        New images stay on this device and upload only when the form is saved.
      </p>

      {/* File validation feedback */}
      {error ? (
        <p role="alert" className="flex items-center gap-1 text-xs text-error">
          <X className="h-3 w-3" aria-hidden="true" /> {error}
        </p>
      ) : null}

      {/* Sequential image cropping dialog */}
      <ImageCropDialog
        file={currentFile}
        aspect={cropAspect}
        title={`Crop ${imageLabel.toLowerCase()}`}
        positionLabel={
          cropQueue.length > 1
            ? `Image ${initialImages.length + 1} of ${initialImages.length + cropQueue.length}`
            : imageLabel
        }
        onCancel={finishCurrentCrop}
        onConfirm={handleCropConfirm}
      />
    </div>
  );
};

export default ImageUpload;
