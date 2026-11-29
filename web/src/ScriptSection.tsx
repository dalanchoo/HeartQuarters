import { DocumentEditor } from './DocumentEditor';

export function ScriptSection({ piece, onSaved }: { piece: string; onSaved?: () => void }) {
  return (
    <DocumentEditor
      label="Script"
      reviewLabel="YouTube Script"
      windowTitle={`Script — ${piece.split(/[\\/]/)[0]}`}
      endpoint="/api/script"
      idField="piece"
      documentId={piece}
      onSaved={onSaved}
    />
  );
}
