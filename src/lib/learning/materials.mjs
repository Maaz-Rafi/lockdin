export const materialLabels = {
  professor: 'Professor’s Notes',
  brief_ai: 'Brief AI Notes',
  handwritten: 'Premium Handwritten Notes',
  short_written: 'Short Written Notes',
};

export const materialFormats = {
  pdf: 'application/pdf',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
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
  return category === 'handwritten'
    ? ['pdf', 'jpeg', 'png'].includes(kind)
    : ['pdf', 'ppt', 'pptx'].includes(kind);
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
