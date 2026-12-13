import React, { useState } from 'react';

interface DropZoneProps {
  onFiles: (files: FileList) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  activeClassName?: string;
  children: React.ReactNode;
}

function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true;
  const tokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return tokens.some((tok) => {
    if (tok.startsWith('.')) return name.endsWith(tok);
    if (tok.endsWith('/*')) return type.startsWith(tok.slice(0, -1));
    return type === tok;
  });
}

export const DropZone: React.FC<DropZoneProps> = ({
  onFiles,
  accept,
  multiple = false,
  disabled = false,
  className = '',
  activeClassName = 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-500/10',
  children,
}) => {
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (!dragging) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer?.files;
    if (!dropped || dropped.length === 0) return;

    const dt = new DataTransfer();
    const limit = multiple ? dropped.length : 1;
    let count = 0;
    for (let i = 0; i < dropped.length && count < limit; i++) {
      const f = dropped[i];
      if (matchesAccept(f, accept)) {
        dt.items.add(f);
        count++;
      }
    }
    if (dt.files.length > 0) {
      onFiles(dt.files);
    }
  };

  return (
    <div
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`${className} ${dragging ? activeClassName : ''}`}
    >
      {children}
    </div>
  );
};
