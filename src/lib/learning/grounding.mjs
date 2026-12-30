export const studyModes = {
  learning:
    'Act like an expert, thorough academic co-worker and NotebookLM-style tutor. Never reply with shallow one-line bullets. Explain every relevant idea from the material in clear, simple language: core concept, why it works/matters, step-by-step intuition, key terms/formulas, concrete worked examples, and important distinctions so a student truly masters the whole topic.',
  quick:
    'Lead with the takeaway of every point, then still explain it fully: what it means, why it is so, and a concrete example. Well structured and easy to scan, never cut short.',
  exam:
    'Act as an exhaustive exam-prep co-worker. Organize all concepts across the material into thorough revision notes: simple-English definitions, mechanisms/formulas, comparisons, high-yield exam pitfalls, and worked exam applications.',
};

export function isOverview(question) {
  return /\b(overviews?|summari[sz]\w*|main\s+(?:concepts|ideas|points|themes)|key\s+(?:concepts|ideas|points|themes)|revision|revise|notes?|explain\s+simply|flashcards?|study\s+guide|chapter\s+summary|ppt|slides?|presentation|everything|all\s+(?:concepts|topics|slides)|every\s+(?:concept|topic|slide)|cover\s+all|deep\s+dive|comprehensive|detailed)\b/i.test(
    question,
  );
}

/** @param {string} text */
export const noteParagraphs = text => text.split(/\r?\n\s*\r?\n/).map(part => part.trim()).filter(Boolean);

export function notePassages(note, question, overview) {
  const words = new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
  const passages = noteParagraphs(note.content).flatMap((paragraph, index) => {
    const parts = paragraph.match(/[\s\S]{1,1400}/g) || [];
    return parts.map(content => ({
      resource_id: note.id, version_id: null, page_number: null, paragraph: index + 1, content,
      score: overview ? 0 : (content.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => words.has(word)).length,
    }));
  });
  if (overview && passages.length > 4) {
    return Array.from({ length: 4 }, (_, index) => passages[Math.round(index * (passages.length - 1) / 3)]);
  }
  return passages.sort((a, b) => b.score - a.score).slice(0, 6);
}

export function choosePassages(ids, candidates, overview) {
  const groups = ids.map(id => {
    const seen = new Set();
    const group = candidates.filter(p => {
      if (p.resource_id !== id) return false;
      const text = p.content.trim().replace(/\s+/g, ' ');
      const key = JSON.stringify([p.version_id, p.page_number, p.paragraph, text]);
      if (!text || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return overview && group.length > 2
      ? [group[0], group.at(-1), ...group.slice(1, -1)] : group;
  });
  const selected = [];
  const budget = 42000;
  const maxCount = 48;
  const perPassage = Math.min(2200, Math.floor(budget / Math.max(ids.length * (overview ? 4 : 2), 1)));
  let remaining = budget;
  for (let round = 0; round < 16 && remaining >= 200; round++) {
    for (const group of groups) {
      const passage = group[round];
      if (!passage || remaining < 200 || selected.length === maxCount) continue;
      const content = passage.content.slice(0, Math.min(perPassage, remaining));
      selected.push({ ...passage, content, label: `S${selected.length + 1}` });
      remaining -= content.length;
    }
  }
  return selected;
}

export function citedPassages(text, passages) {
  const used = [...new Set(Array.from(text.matchAll(/\[(S\d+)\]/g), match => match[1]))];
  const byLabel = new Map(passages.map(p => [p.label, p]));
  if (used.some(label => !byLabel.has(label))) return null;
  return used.map(label => byLabel.get(label));
}
