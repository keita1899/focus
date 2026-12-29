"use client";

import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

type DeleteRequest = { message: string; remove: () => void };
const DeleteContext = createContext<(request: DeleteRequest) => void>(() => {});

function DeleteDialog({ request, onClose }: { request: DeleteRequest; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => dialog?.close();
  }, []);
  return <dialog className="studyDeleteDialog" ref={dialogRef} aria-labelledby="study-delete-title" aria-describedby="study-delete-message"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h2 id="study-delete-title">削除の確認</h2>
    <p id="study-delete-message">{request.message}</p>
    <div className="studyReportModalActions">
      <button type="button" ref={cancelRef} onClick={onClose}>キャンセル</button>
      <button type="button" className="studyDeleteConfirm" onClick={() => { onClose(); request.remove(); }}>削除</button>
    </div>
  </dialog>;
}

export function StudyDeleteConfirmation({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<DeleteRequest | null>(null);
  return <DeleteContext.Provider value={setRequest}>
    {children}
    {request && <DeleteDialog request={request} onClose={() => setRequest(null)} />}
  </DeleteContext.Provider>;
}

export function StudyDeleteButton({ message, onDelete, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  message: string;
  onDelete: () => void;
}) {
  const confirm = useContext(DeleteContext);
  return <button {...props} type="button" onClick={() => confirm({ message, remove: onDelete })} />;
}
