'use client';

import { useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { Archive, Folder, FolderPlus, RotateCcw, MoreHorizontal } from 'lucide-react';
import { organizeFlow } from './flows-actions';

export type FlowFolderOption = { id: string; name: string };
type Scope = { connectionId: string; workspaceId: string };
type FlowReference = { id: string; updatedAt: string; folderId: string | null; archived: boolean };

const button = 'inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50';
const input = 'min-w-0 rounded-md border border-slate-700 bg-[#10121d] px-3 py-2 text-xs text-white';

function OrganizationForm({ scope, data, children, className }: { scope: Scope; data: Record<string, string>; children: (pending: boolean) => ReactNode; className?: string }) {
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    Object.entries({ ...scope, ...data }).forEach(([key, value]) => form.set(key, value));
    startTransition(async () => {
      const result = await organizeFlow(form);
      setMessage(result.message);
    });
  }
  return <form onSubmit={submit} className={className}>{children(pending)}{message && <span role="status" className="basis-full text-xs text-slate-300">{message}</span>}</form>;
}

export function FlowOrganizationControls({ scope, flow, folders }: { scope: Scope; flow: FlowReference; folders: FlowFolderOption[] }) {
  const data = { id: flow.id, updatedAt: flow.updatedAt };
  return <details className="border-t border-white/10 pt-3"><summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-400"><MoreHorizontal size={16}/> Más acciones</summary><div className="mt-3 flex flex-wrap items-start gap-2">
    <OrganizationForm scope={scope} data={{ ...data, operation: flow.archived ? 'restore' : 'archive' }} className="flex flex-wrap gap-2">
      {pending => <button type="submit" disabled={pending} className={button}>{flow.archived ? <RotateCcw size={13}/> : <Archive size={13}/>} {flow.archived ? 'Restaurar' : 'Archivar'}</button>}
    </OrganizationForm>
    {!flow.archived && folders.length > 0 && <OrganizationForm key={flow.folderId ?? ''} scope={scope} data={{ ...data, operation: 'move' }} className="flex flex-wrap gap-2">
      {pending => <><select name="folderId" aria-label="Carpeta de destino" defaultValue={flow.folderId ?? ''} className={input} disabled={pending}><option value="">Sin carpeta</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select><button type="submit" disabled={pending} className={button}>Mover</button></>}
    </OrganizationForm>}
  </div></details>;
}

export function FlowFolderControls({ scope, folder }: { scope: Scope; folder?: FlowFolderOption }) {
  const [expanded, setExpanded] = useState(false);
  return <div className="space-y-2"><button type="button" className={button} onClick={() => setExpanded(value => !value)}>{folder ? <Folder size={15}/> : <FolderPlus size={15}/>} {folder ? 'Administrar carpeta' : 'Nueva carpeta'}</button>
    {expanded && <div className="space-y-3 rounded-lg border border-slate-700 p-3">
      <OrganizationForm scope={scope} data={{ operation: folder ? 'rename-folder' : 'create-folder', ...(folder ? { folderId: folder.id } : {}) }} className="flex flex-wrap items-center gap-2">
        {pending => <><input name="name" className={input} aria-label="Nombre de carpeta" placeholder="Nombre de carpeta" maxLength={60} required defaultValue={folder?.name ?? ''}/><button type="submit" disabled={pending} className={button}>{folder ? 'Renombrar' : 'Crear carpeta'}</button></>}
      </OrganizationForm>
      {folder && <OrganizationForm scope={scope} data={{ operation: 'remove-folder', folderId: folder.id }} className="flex flex-wrap items-center gap-2">
        {pending => <><span className="text-xs text-slate-400">Al quitar la carpeta, sus flujos pasan a Sin carpeta.</span><button type="submit" disabled={pending} className={button}>Quitar carpeta</button></>}
      </OrganizationForm>}
    </div>}
  </div>;
}
