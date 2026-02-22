const DEFAULT_CLOUDINARY_FOLDER = "nfch-profile-pictures";

function getCloudinaryConfig() {
  if (typeof window === "undefined") {
    return {};
  }
  return window.NFCH_CLOUDINARY || {};
}

export function isJpgFile(file) {
  if (!file) return false;
  const mimeType = (file.type || "").toLowerCase();
  const fileName = (file.name || "").toLowerCase();
  const hasJpgMime = mimeType === "image/jpeg" || mimeType === "image/jpg";
  const hasJpgExtension = fileName.endsWith(".jpg") || fileName.endsWith(".jpeg");
  return hasJpgMime || hasJpgExtension;
}

export async function uploadImageToCloudinary(file) {
  if (!file) {
    throw new Error("Please select an image file.");
  }

  const mimeType = (file.type || "").toLowerCase();
  if (!mimeType.startsWith("image/")) {
    throw new Error("Only image files are allowed.");
  }

  const { cloudName, uploadPreset, folder } = getCloudinaryConfig();
  if (!cloudName || !uploadPreset) {
    throw new Error("Cloudinary is not configured. Add cloudName and uploadPreset first.");
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
  const payload = new FormData();
  payload.append("file", file);
  payload.append("upload_preset", uploadPreset);
  payload.append("folder", folder || DEFAULT_CLOUDINARY_FOLDER);

  const response = await fetch(endpoint, {
    method: "POST",
    body: payload
  });
  const responseData = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(responseData?.error?.message || "Cloudinary upload failed.");
  }

  const imageUrl = responseData?.secure_url;
  if (!imageUrl) {
    throw new Error("Cloudinary upload did not return an image URL.");
  }

  return imageUrl;
}

export async function uploadJpgToCloudinary(file) {
  if (!file) {
    throw new Error("Please select a JPG file.");
  }
  if (!isJpgFile(file)) {
    throw new Error("Only JPG files are allowed.");
  }
  return uploadImageToCloudinary(file);
}
