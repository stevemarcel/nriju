import multer from "multer";

// * Buffer incoming image uploads for controller-managed storage.
const storage = multer.memoryStorage();

// ? Check both the MIME type and filename extension before accepting an image.
const fileFilter = (_req, file, cb) => {
  const allowed = /jpeg|jpg|png|webp/i;
  const ok =
    allowed.test(file.mimetype) && allowed.test(file.originalname.split(".").pop().toLowerCase());
  cb(ok ? null : new Error("Only JPEG, PNG, WebP images are allowed"), ok);
};

// * Avatar upload limits.
export const uploadAvatar = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
}).single("avatar");

// Parse product files from the same multipart request that saves the record.
// The controller removes newly uploaded assets if the database write fails.
export const uploadProductImageFiles = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
}).array("images", 10);

// * Category requests accept one image.
export const uploadCategoryImageFiles = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
}).array("images", 1);
