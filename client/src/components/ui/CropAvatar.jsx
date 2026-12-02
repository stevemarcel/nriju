import { ConfirmModal } from "./ConfirmModal";
import { useEffect, useRef, useState } from "react";
import ReactCrop from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import usePageScrollLock from "../../hooks/usePageScrollLock";
import {
  createCroppedImageFile,
  makeMaxAspectCrop,
  percentCropToPixels,
} from "../../utils/imageCrop";
import {
  AlertTriangle,
  Check,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";

// * Avatar file validation limits.
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

// ? Read image bytes into a canvas-safe data URL.
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}

// ? Derive a fallback avatar from the account name.
function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "U"
  );
}

const CropAvatar = ({
  initialSrc,
  name,
  onLoadSource,
  onCropped,
  onDeleted,
  readOnly = false,
  isSaving = false,
  isDeleting = false,
  error = "",
  onClearError,
}) => {
  // * Editor and removal confirmation visibility.
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // * Source image and crop selection.
  const [src, setSrc] = useState(null);
  const [crop, setCrop] = useState();
  const [completedCrop, setCompletedCrop] = useState(null);
  // * Source readiness and processing state.
  const [imageLoaded, setImageLoaded] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const [processing, setProcessing] = useState(false);
  // * Editor and display error state.
  const [localError, setLocalError] = useState("");
  const [displayImageFailed, setDisplayImageFailed] = useState(false);
  // * Image, dialog, focus and file-input references.
  const imgRef = useRef(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const fileInputRef = useRef(null);
  // * Source request identity for ignoring stale responses.
  const sourceRequestRef = useRef(0);

  // * Combined request state and visible error.
  const busy = processing || isSaving || isDeleting;
  const visibleError = error || localError;

  // * Lock background scrolling during cropping.
  usePageScrollLock(editOpen);

  // * Retry the displayed image when the saved source changes.
  useEffect(() => {
    setDisplayImageFailed(false);
  }, [initialSrc]);

  // * Handle Escape and retain keyboard focus within the editor.
  useEffect(() => {
    if (!editOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !busy) closeEditor();
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]):not([type="hidden"]):not(.hidden), [tabindex="0"]',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0],
        last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || !dialogRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialogRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // closeEditor is intentionally a local state reset used only while the modal is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOpen, busy]);

  // * Capture and restore focus around the editor.
  useEffect(() => {
    if (!editOpen) return undefined;
    previousFocusRef.current = document.activeElement;
    dialogRef.current?.focus();
    return () => previousFocusRef.current?.focus?.();
  }, [editOpen]);

  // ---

  // ? Clear local and parent feedback.
  function clearMessages() {
    setLocalError("");
    onClearError?.();
  }

  // ? Close and reset the editor when no save is in progress.
  function closeEditor() {
    if (busy) return;
    // ! Ignore any source-image request that is still in flight.
    sourceRequestRef.current += 1;
    setEditOpen(false);
    setSrc(null);
    setCrop(undefined);
    setCompletedCrop(null);
    setImageLoaded(false);
    setLoadingSource(false);
    setProcessing(false);
    clearMessages();
  }

  // ? Load the saved photo or open an empty crop editor.
  async function handleOpenEditor() {
    const requestId = ++sourceRequestRef.current;
    clearMessages();
    setEditOpen(true);
    setSrc(null);
    setCrop(undefined);
    setCompletedCrop(null);
    setImageLoaded(false);

    // ! Fetch the saved image through the backend to avoid cross-origin canvas taint.
    if (!initialSrc) return;

    setLoadingSource(true);
    try {
      if (typeof onLoadSource !== "function") {
        throw new Error("Image editing is not configured. Please try again later.");
      }
      const blob = await onLoadSource();
      if (requestId !== sourceRequestRef.current) return;
      if (!(blob instanceof Blob) || !blob.type.startsWith("image/")) {
        throw new Error("The server did not return a valid image.");
      }
      const dataUrl = await blobToDataUrl(blob);
      if (requestId === sourceRequestRef.current) setSrc(dataUrl);
    } catch (err) {
      if (requestId === sourceRequestRef.current) {
        setLocalError(err?.message || "Could not load your current picture for editing.");
      }
    } finally {
      if (requestId === sourceRequestRef.current) setLoadingSource(false);
    }
  }

  // ? Validate and load the selected image.
  async function handleFileSelect(event) {
    const file = event.currentTarget.files?.[0];
    // ! Reset the input so selecting the same file twice still triggers onChange.
    event.currentTarget.value = "";
    if (!file) return;

    clearMessages();
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setLocalError("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setLocalError("The image must be 5 MB or smaller.");
      return;
    }

    try {
      setImageLoaded(false);
      setCrop(undefined);
      setCompletedCrop(null);
      setSrc(await blobToDataUrl(file));
    } catch (err) {
      setLocalError(err?.message || "Could not open that image.");
    }
  }

  // ? Generate and submit the cropped avatar.
  async function handleSaveCrop() {
    const image = imgRef.current;
    if (!image || !imageLoaded || !completedCrop?.width || !completedCrop?.height) {
      setLocalError("Adjust the crop area before saving.");
      return;
    }

    clearMessages();
    setProcessing(true);

    try {
      const file = await createCroppedImageFile(image, completedCrop, `avatar-${Date.now()}.webp`);
      const success = await onCropped(file);

      // ! Preserve the crop for retry when the parent reports an API failure.
      if (success !== false) {
        setEditOpen(false);
        setSrc(null);
        setCrop(undefined);
        setCompletedCrop(null);
        setImageLoaded(false);
      } else {
        setLocalError("Your picture was not saved. Review the error and try again.");
      }
    } catch (err) {
      setLocalError(err?.message || "Could not crop this image. Try another image.");
    } finally {
      setProcessing(false);
    }
  }

  // ? Remove the saved avatar after confirmation.
  async function handleConfirmDelete() {
    clearMessages();
    setDeleteOpen(false);
    try {
      const success = await onDeleted();
      if (success !== false) setDeleteOpen(false);
      else setLocalError("The picture was not deleted. Please try again.");
    } catch (err) {
      setLocalError(err?.message || "Could not delete the picture. Please try again.");
    }
  }

  // ? Initialize the crop to the largest square selection.
  function handleImageLoad(event) {
    const image = event.currentTarget;
    const initialCrop = makeMaxAspectCrop(image.width, image.height, 1);
    setCrop(initialCrop);
    setCompletedCrop(percentCropToPixels(initialCrop, image.width, image.height));
    setImageLoaded(true);
  }

  return (
    <>
      {/* Current avatar and profile photo actions */}
      <div className="flex flex-col items-center gap-4 rounded-card border border-border-soft bg-background-soft p-5 sm:p-7">
        <div className="h-40 w-40 md:h-60 md:w-60 overflow-hidden rounded-full border-4 border-background bg-accent-soft shadow-soft ring-2 ring-primary/20">
          {initialSrc && !displayImageFailed ? (
            <img
              src={initialSrc}
              alt={`${name || "User"}'s profile`}
              className="h-full w-full object-cover"
              onError={() => setDisplayImageFailed(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-heading text-3xl font-bold text-primary">
              {getInitials(name)}
            </div>
          )}
        </div>

        <div className="flex w-full flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleOpenEditor}
            disabled={readOnly || busy}
            className="btn-primary w-full min-w-0"
          >
            <Pencil className="h-4 w-4" />
            {initialSrc ? "Edit photo" : "Upload photo"}
          </button>
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setDeleteOpen(true);
            }}
            disabled={readOnly || !initialSrc || busy}
            className="btn-danger w-full min-w-0"
          >
            <Trash2 className="h-4 w-4" />
            {isDeleting ? "Removing…" : "Remove photo"}
          </button>
        </div>
        <p className="text-center text-xs text-text-secondary">JPG, PNG, or WebP · Maximum 5 MB</p>
        {!editOpen && visibleError && (
          <p role="alert" className="text-sm text-destructive">
            {visibleError}
          </p>
        )}
      </div>

      {/* Profile photo editor */}
      {editOpen && (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center overflow-y-auto overscroll-contain bg-text/50 backdrop-blur-sm p-4"
          role="presentation"
        >
          <section
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-avatar-title"
            className="my-auto w-full max-w-xl rounded-card border border-border-soft bg-background p-5 shadow-2xl sm:p-7"
          >
            {/* Editor heading and dismiss action */}
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-border-soft pb-4">
              <div>
                <h2 id="edit-avatar-title" className="font-heading text-xl font-bold text-text">
                  Edit profile photo
                </h2>
                <p className="mt-1 text-sm text-text-secondary">
                  Drag the image and adjust the handles to frame your photo.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                disabled={busy}
                aria-label="Close photo editor"
                className="rounded-lg p-2 text-text-muted transition-colors nr-hover-tint disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Image loading, crop preview and empty state */}
            <div className="flex min-h-62.5 flex-col items-center justify-center rounded-xl border border-border-soft bg-background-soft p-4">
              {loadingSource ? (
                <div className="flex flex-col items-center gap-3 py-12 text-sm text-text-secondary">
                  <LoaderCircle className="h-6 w-6 animate-spin text-primary" />
                  Loading your current photo…
                </div>
              ) : src ? (
                <div className="flex max-h-full items-center justify-center">
                  <ReactCrop
                    crop={crop}
                    onChange={(_, percentCrop) => setCrop(percentCrop)}
                    onComplete={(pixelCrop) => setCompletedCrop(pixelCrop)}
                    aspect={1}
                    circularCrop
                    className="max-w-full"
                  >
                    <img
                      ref={imgRef}
                      src={src}
                      alt="Profile photo crop preview"
                      onLoad={handleImageLoad}
                      className="max-h-80 max-w-full object-contain"
                    />
                  </ReactCrop>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <ImagePlus className="h-8 w-8" />
                  </div>
                  <p className="font-medium text-text">Choose a photo to get started</p>
                  <p className="text-sm text-text-secondary">
                    You can crop and preview it before saving.
                  </p>
                </div>
              )}
            </div>

            {visibleError && (
              <div
                className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{visibleError}</span>
              </div>
            )}

            {/* File selection, cancel and upload actions */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:justify-end">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFileSelect}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy || loadingSource}
                className="btn-outline"
              >
                <Upload className="h-4 w-4" />
                Choose photo
              </button>
              <button
                type="button"
                onClick={closeEditor}
                disabled={busy || loadingSource}
                className="btn-outline"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCrop}
                disabled={busy || loadingSource || !src || !imageLoaded || !completedCrop?.width}
                className="btn-primary"
              >
                {busy ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {processing || isSaving ? "Saving…" : "Apply & upload"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Remove photo confirmation */}
      <ConfirmModal
        open={deleteOpen}
        title="Remove profile photo?"
        description="Your profile will show your initials instead. You can upload a new photo anytime."
        confirmLabel="Remove photo"
        variant="destructive"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </>
  );
};

export default CropAvatar;
