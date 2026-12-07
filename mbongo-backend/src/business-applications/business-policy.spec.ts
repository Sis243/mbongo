import { sameBusinessRequirements, validateBusinessPolicy } from './business-applications.service';

describe('existing business dossiers after saving conditions', () => {
  const snapshot = validateBusinessPolicy({ enabled: true, conditions: 'Conditions approuvées par la direction.', documents: [{ id: 'identity', label: 'Identité' }, { id: 'address', label: 'Adresse' }] });
  it('accepts regenerated identifiers while preserving the original attachment requirements', () => {
    expect(sameBusinessRequirements({ ...snapshot, documents: snapshot.documents.map((doc, index) => ({ ...doc, id: `doc_${index + 1}` })) }, snapshot)).toBe(true);
  });
  it('still rejects changed conditions, changed documents, extra documents and a disabled policy', () => {
    expect(sameBusinessRequirements({ ...snapshot, conditions: 'De nouvelles conditions obligatoires.' }, snapshot)).toBe(false);
    expect(sameBusinessRequirements({ ...snapshot, documents: [{ id: 'identity', label: 'Autre pièce' }, snapshot.documents[1]] }, snapshot)).toBe(false);
    expect(sameBusinessRequirements({ ...snapshot, documents: [...snapshot.documents, { id: 'extra', label: 'Pièce supplémentaire' }] }, snapshot)).toBe(false);
    expect(sameBusinessRequirements({ ...snapshot, enabled: false }, snapshot)).toBe(false);
  });
  it('does not infer equivalence for ambiguous repeated labels with different identifiers', () => {
    const ambiguous = { ...snapshot, documents: [{ id: 'one', label: 'Pièce' }, { id: 'two', label: 'Pièce' }] };
    expect(sameBusinessRequirements({ ...ambiguous, documents: [{ id: 'new-one', label: 'Pièce' }, { id: 'new-two', label: 'Pièce' }] }, ambiguous)).toBe(false);
  });
});
