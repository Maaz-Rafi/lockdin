export function normalizeUsage(value) {
  const token = number => Number.isSafeInteger(number) && number >= 0 && number <= 2_000_000_000 ? number : null;
  const input = token(value?.promptTokenCount);
  const visible = token(value?.candidatesTokenCount);
  const thinking = token(value?.thoughtsTokenCount);
  const cached = token(value?.cachedContentTokenCount);
  const total = token(value?.totalTokenCount);
  const exact = input !== null && visible !== null && total !== null &&
    total === input + visible + (thinking ?? 0) && (cached ?? 0) <= input &&
    (value?.toolUsePromptTokenCount == null || value.toolUsePromptTokenCount === 0);
  return { input, visible, thinking, cached, total, exact };
}
