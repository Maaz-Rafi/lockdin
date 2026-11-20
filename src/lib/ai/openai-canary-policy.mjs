export function isAuthorizedOpenAICanary({
  student, feature, actor, canaryRun, expectedRun, stagingProject, liveApproved, hasApiKey,
}) {
  return student === null && feature === 'evaluation' && actor === 'openai-academic' &&
    typeof expectedRun === 'string' && canaryRun === expectedRun && stagingProject === true &&
    liveApproved === true && hasApiKey === true;
}
