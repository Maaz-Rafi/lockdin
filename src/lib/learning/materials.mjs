export const materialLabels = {
  professor: 'Professor’s Notes',
  premium_lockdin: 'Premium LOCKD.IN Notes',
  short_written: 'Short Written Notes',
};

export const materialFormats = {
  pdf: 'application/pdf',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export function isMaterialCategory(value) {
  return typeof value === 'string' && Object.hasOwn(materialLabels, value);
}

export function materialGroup(category) {
  return isMaterialCategory(category)
    ? category
    : category === 'teacher'
      ? 'professor'
      : 'legacy';
}

export function allowedMaterialFormat(category, kind) {
  if (!isMaterialCategory(category)) return false;
  return category === 'premium_lockdin'
    ? ['pdf', 'ppt', 'pptx', 'docx', 'xlsx', 'jpeg', 'png'].includes(kind)
    : ['pdf', 'ppt', 'pptx', 'docx', 'xlsx'].includes(kind);
}

export function materialFormat(fileName) {
  const extension = String(fileName).split('.').at(-1)?.toLowerCase();
  const kind = extension === 'jpg' ? 'jpeg' : extension;
  return kind && fileName.includes('.') && Object.hasOwn(materialFormats, kind)
    ? kind
    : null;
}

export function canDownloadProfessor(resource, version) {
  return (
    resource?.category === 'professor' &&
    resource.status === 'published' &&
    resource.preview_enabled &&
    resource.distribution_approved &&
    Boolean(resource.distribution_permission?.trim()) &&
    allowedMaterialFormat('professor', resource.file_kind) &&
    Boolean(version?.id && version.id === resource.active_version_id) &&
    version.status === 'ready' &&
    version.permission?.approved === true &&
    version.permission.download === true &&
    Boolean(version.permission.recorded_at && version.permission.actor)
  );
}

/**
 * Canonical download permission check (Stage 1 Revised Policy):
 * - All uploaded non-link published files are downloadable by default (`download_enabled !== false`).
 * - Admin can disable downloads per-file (`download_enabled === false`).
 * - Premium/Launch Pass gating still applies (`paid` required when `requires_subscription` or premium category).
 */
export function canDownloadResource(resource, paid) {
  if (!resource || resource.status !== 'published') return false;
  if (resource.file_kind === 'link') return false;
  if (!resource.active_version_id) return false;
  if (resource.download_enabled === false) return false;
  const requiresPaid =
    Boolean(resource.requires_subscription) ||
    resource.category === 'premium' ||
    resource.category === 'premium_lockdin';
  if (requiresPaid && !paid) return false;
  if (isMaterialCategory(resource.category)) {
    return Boolean(
      resource.distribution_approved &&
        allowedMaterialFormat(resource.category, resource.file_kind),
    );
  }
  return Boolean(resource.distribution_approved && (paid || !resource.requires_subscription));
}
