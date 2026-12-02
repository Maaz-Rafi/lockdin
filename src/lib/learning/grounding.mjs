export const studyModes = {
  learning: 'Teach the idea and why it matters. Use a short worked example when supported, then offer one check for understanding.',
  quick: 'Give a direct answer in a short paragraph or a few bullets.',
  exam: 'Organise the material into revision priorities. Explain source-supported distinctions and common mistakes, and include a practice check.',
};

export function isOverview(question) {
  return /\b(overviews?|summari[sz]\w*|main (?:concepts|ideas|points|themes)|key (?:concepts|ideas|points|themes)|revision|revise|notes?|explain\s+simply|flashcards?|study\s+guide|chapter\s+summary)\b/i.test(question);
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
  const perPassage = Math.min(1500, Math.floor(11200 / Math.max(ids.length * (overview ? 2 : 1), 1)));
  let remaining = 11200;
  for (let round = 0; round < 4 && remaining >= 200; round++) {
    for (const group of groups) {
      const passage = group[round];
      if (!passage || remaining < 200 || selected.length === 24) continue;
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
