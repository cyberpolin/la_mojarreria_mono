import { v2 as cloudinary } from "cloudinary";
import { config } from "../config.js";
import { ApiError } from "../http.js";

export function isCloudinaryConfigured() {
  return Boolean(
    config.cloudinary.cloudName &&
      config.cloudinary.apiKey &&
      config.cloudinary.apiSecret,
  );
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
  });
}

async function uploadMenuAsset(
  source: string,
  params: { workspaceSlug: string; itemId: string },
) {
  if (!isCloudinaryConfigured()) {
    throw new ApiError({
      status: 503,
      code: "STORAGE_NOT_CONFIGURED",
      message: "Cloudinary no esta configurado en el API.",
    });
  }
  configureCloudinary();
  const folder = `${config.cloudinary.folder}/taku/menu/${slugify(params.workspaceSlug || "workspace")}`;
  const publicId = `${slugify(params.itemId)}__${Date.now()}`;
  const uploaded = await cloudinary.uploader.upload(source, {
    folder,
    public_id: publicId,
    resource_type: "image",
    overwrite: false,
    unique_filename: false,
  });
  return {
    publicId: uploaded.public_id,
    url: uploaded.secure_url,
  };
}

export async function uploadMenuImage(params: {
  dataUrl: string;
  workspaceSlug: string;
  itemId: string;
}) {
  if (!params.dataUrl.startsWith("data:image/")) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "La foto debe ser una imagen.",
    });
  }
  return uploadMenuAsset(params.dataUrl, params);
}

export async function copyMenuImage(params: {
  sourceUrl: string;
  workspaceSlug: string;
  itemId: string;
}) {
  if (!params.sourceUrl.startsWith("https://")) {
    throw new ApiError({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "La foto debe ser una imagen.",
    });
  }
  return uploadMenuAsset(params.sourceUrl, params);
}

export async function destroyMenuImage(publicId: string | null) {
  if (!publicId || !isCloudinaryConfigured()) return;
  configureCloudinary();
  await cloudinary.uploader
    .destroy(publicId, { resource_type: "image" })
    .catch(() => undefined);
}
