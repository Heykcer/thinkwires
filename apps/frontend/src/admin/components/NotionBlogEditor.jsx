import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import Youtube from '@tiptap/extension-youtube';
import './notionEditor.css';

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Convert legacy Markdown/plain-text article content into clean HTML for TipTap
 * while passing existing HTML content through untouched.
 */
export const normalizeBodyToHtml = (raw = '') => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) return trimmed;

  const blocks = trimmed.split(/\n\n+/);
  return blocks
    .map((block) => {
      const line = block.trim();
      if (!line) return '';

      const imgMatch = line.match(/^!\[(.*?)\]\((.*?)\)$/);
      if (imgMatch) {
        const [, alt, src] = imgMatch;
        return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />`;
      }
      if (line.startsWith('### ')) return `<h3>${escapeHtml(line.slice(4))}</h3>`;
      if (line.startsWith('## ')) return `<h2>${escapeHtml(line.slice(3))}</h2>`;
      if (line.startsWith('# ')) return `<h1>${escapeHtml(line.slice(2))}</h1>`;
      if (line === '---' || line === '***') return '<hr />';
      if (line.startsWith('> ')) {
        return `<blockquote><p>${escapeHtml(line.slice(2))}</p></blockquote>`;
      }
      if (line.split('\n').every((l) => l.trim().startsWith('- '))) {
        const items = line
          .split('\n')
          .map((l) => `<li><p>${escapeHtml(l.trim().slice(2))}</p></li>`)
          .join('');
        return `<ul>${items}</ul>`;
      }
      return `<p>${escapeHtml(line).replace(/\n/g, '<br />')}</p>`;
    })
    .filter(Boolean)
    .join('');
};

const NotionBlogEditor = forwardRef(({
  value = '',
  onChange,
  onUploadImageFile,
  onInsertImageUrl,
  uploadingImage = false,
  placeholder = "Type '/' for commands, or start writing your article...",
  inputId = 'blog-body-input',
}, ref) => {
  const [mode, setMode] = useState('visual'); // 'visual' | 'source'
  const [slashState, setSlashState] = useState({
    open: false,
    query: '',
    range: null,
    coords: { top: 48, left: 24 },
    selectedIndex: 0,
  });
  const [bubbleState, setBubbleState] = useState({
    open: false,
    coords: { top: 0, left: 0 },
  });
  const [urlPrompt, setUrlPrompt] = useState({
    open: false,
    type: null, // 'video' | 'image' | 'link'
    value: '',
  });

  const wrapperRef = useRef(null);
  const surfaceRef = useRef(null);
  const lastEmittedRef = useRef(value);
  const uploadHandlerRef = useRef(onUploadImageFile);
  uploadHandlerRef.current = onUploadImageFile;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
      }),
      Placeholder.configure({ placeholder }),
      Image.configure({ inline: false, allowBase64: false }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Youtube.configure({
        width: 640,
        height: 360,
        nocookie: true,
      }),
    ],
    content: normalizeBodyToHtml(value),
    editorProps: {
      attributes: {
        class: 'NotionEditor-prose',
        'aria-label': 'Notion article editor',
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files || []).filter((f) =>
          f.type.startsWith('image/')
        );
        if (!files.length || !uploadHandlerRef.current) return false;
        event.preventDefault();
        files.forEach(async (file) => {
          const url = await uploadHandlerRef.current(file);
          if (url && editor) {
            editor.chain().focus().setImage({ src: url, alt: file.name }).run();
          }
        });
        return true;
      },
      handlePaste: (view, event) => {
        const files = Array.from(event.clipboardData?.files || []).filter((f) =>
          f.type.startsWith('image/')
        );
        if (!files.length || !uploadHandlerRef.current) return false;
        event.preventDefault();
        files.forEach(async (file) => {
          const url = await uploadHandlerRef.current(file);
          if (url && editor) {
            editor.chain().focus().setImage({ src: url, alt: file.name }).run();
          }
        });
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.isEmpty ? '' : ed.getHTML();
      lastEmittedRef.current = html;
      onChange?.(html);

      // Detect slash command trigger ("/" at start of block or after space)
      const { state } = ed;
      const { from, empty } = state.selection;
      if (!empty) {
        setSlashState((prev) => (prev.open ? { ...prev, open: false } : prev));
        return;
      }

      const $from = state.selection.$from;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
      const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9 ]*)$/);

      if (match) {
        const query = match[1] || '';
        const matchStartOffset = textBefore.length - query.length - 1;
        const fromPos = $from.start() + matchStartOffset;
        let coords = { top: 48, left: 24 };
        try {
          const viewCoords = ed.view.coordsAtPos(from);
          const surfaceRect = surfaceRef.current?.getBoundingClientRect();
          if (surfaceRect) {
            coords = {
              top: viewCoords.bottom - surfaceRect.top + (surfaceRef.current?.scrollTop || 0) + 6,
              left: Math.max(12, Math.min(viewCoords.left - surfaceRect.left, surfaceRect.width - 275)),
            };
          }
        } catch {
          // jsdom fallback
        }
        setSlashState({
          open: true,
          query,
          range: { from: fromPos, to: from },
          coords,
          selectedIndex: 0,
        });
      } else {
        setSlashState((prev) => (prev.open ? { ...prev, open: false } : prev));
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty || from === to) {
        setBubbleState((prev) => (prev.open ? { ...prev, open: false } : prev));
        return;
      }
      try {
        const startCoords = ed.view.coordsAtPos(from);
        const endCoords = ed.view.coordsAtPos(to);
        const surfaceRect = surfaceRef.current?.getBoundingClientRect();
        if (surfaceRect) {
          const midLeft = (startCoords.left + endCoords.left) / 2 - surfaceRect.left;
          const topPos =
            Math.min(startCoords.top, endCoords.top) -
            surfaceRect.top +
            (surfaceRef.current?.scrollTop || 0) -
            8;
          setBubbleState({
            open: true,
            coords: {
              top: Math.max(36, topPos),
              left: Math.max(110, Math.min(midLeft, surfaceRect.width - 110)),
            },
          });
        }
      } catch {
        // jsdom fallback
      }
    },
  });

  // Expose insertImage at current cursor position for external upload buttons
  useImperativeHandle(
    ref,
    () => ({
      insertImage: (src, alt = 'Article Visual') => {
        if (!editor || mode !== 'visual' || !src) return false;
        editor.chain().focus().setImage({ src, alt }).run();
        return true;
      },
    }),
    [editor, mode]
  );

  // Sync external value changes into TipTap only in visual mode
  useEffect(() => {
    if (!editor || mode !== 'visual') return;
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    const normalized = normalizeBodyToHtml(value);
    if (editor.getHTML() !== normalized) {
      editor.commands.setContent(normalized || '', { emitUpdate: false });
    }
  }, [value, editor, mode]);

  const slashCommands = useMemo(
    () => [
      {
        id: 'paragraph',
        icon: 'T',
        title: 'Text',
        desc: 'Plain paragraph block',
        keywords: 'text paragraph plain',
        action: (ed) => ed.chain().focus().setParagraph().run(),
      },
      {
        id: 'h1',
        icon: 'H1',
        title: 'Heading 1',
        desc: 'Large section heading',
        keywords: 'h1 heading title',
        action: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
      },
      {
        id: 'h2',
        icon: 'H2',
        title: 'Heading 2',
        desc: 'Medium section heading',
        keywords: 'h2 heading subtitle',
        action: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        id: 'h3',
        icon: 'H3',
        title: 'Heading 3',
        desc: 'Small subsection heading',
        keywords: 'h3 heading',
        action: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
      },
      {
        id: 'bulletList',
        icon: '•',
        title: 'Bullet List',
        desc: 'Unordered bulleted list',
        keywords: 'ul bullet list',
        action: (ed) => ed.chain().focus().toggleBulletList().run(),
      },
      {
        id: 'orderedList',
        icon: '1.',
        title: 'Numbered List',
        desc: 'Ordered numbered steps',
        keywords: 'ol numbered list',
        action: (ed) => ed.chain().focus().toggleOrderedList().run(),
      },
      {
        id: 'blockquote',
        icon: '“',
        title: 'Quote / Callout',
        desc: 'Highlight key insight or quote',
        keywords: 'quote callout blockquote',
        action: (ed) => ed.chain().focus().toggleBlockquote().run(),
      },
      {
        id: 'codeBlock',
        icon: '</>',
        title: 'Code Block',
        desc: 'Formatted code snippet',
        keywords: 'code pre snippet',
        action: (ed) => ed.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: 'table',
        icon: '⊞',
        title: 'Table (3×3)',
        desc: 'Structured comparison table',
        keywords: 'table grid rows columns',
        action: (ed) =>
          ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        id: 'video',
        icon: '▶',
        title: 'Video Embed',
        desc: 'Embed YouTube video by URL',
        keywords: 'video youtube embed',
        action: () => setUrlPrompt({ open: true, type: 'video', value: '' }),
      },
      {
        id: 'imageUpload',
        icon: 'IMG',
        title: 'Upload Image',
        desc: 'Insert image from your computer',
        keywords: 'image photo upload picture',
        action: () => {
          if (onInsertImageUrl) {
            onInsertImageUrl('upload');
          }
        },
      },
      {
        id: 'imageLink',
        icon: 'URL',
        title: 'Image via Link',
        desc: 'Embed external image URL',
        keywords: 'image url link photo',
        action: () => setUrlPrompt({ open: true, type: 'image', value: '' }),
      },
      {
        id: 'divider',
        icon: '—',
        title: 'Divider',
        desc: 'Horizontal section separator',
        keywords: 'divider hr line separator',
        action: (ed) => ed.chain().focus().setHorizontalRule().run(),
      },
    ],
    [onInsertImageUrl]
  );

  const filteredCommands = useMemo(() => {
    const q = slashState.query.trim().toLowerCase();
    if (!q) return slashCommands;
    return slashCommands.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(q) ||
        cmd.keywords.includes(q) ||
        cmd.desc.toLowerCase().includes(q)
    );
  }, [slashCommands, slashState.query]);

  const executeSlashCommand = (cmd) => {
    if (!editor || !cmd) return;
    if (slashState.range) {
      editor.chain().focus().deleteRange(slashState.range).run();
    }
    setSlashState((prev) => ({ ...prev, open: false }));
    cmd.action(editor);
  };

  const handleKeyDown = (e) => {
    if (!slashState.open || filteredCommands.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSlashState((prev) => ({
        ...prev,
        selectedIndex: (prev.selectedIndex + 1) % filteredCommands.length,
      }));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSlashState((prev) => ({
        ...prev,
        selectedIndex:
          (prev.selectedIndex - 1 + filteredCommands.length) % filteredCommands.length,
      }));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeSlashCommand(filteredCommands[slashState.selectedIndex] || filteredCommands[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSlashState((prev) => ({ ...prev, open: false }));
    }
  };

  const handleToggleLink = () => {
    if (!editor) return;
    const previousUrl = editor.getAttributes('link').href || '';
    setUrlPrompt({ open: true, type: 'link', value: previousUrl });
  };

  const handleConfirmUrlPrompt = () => {
    if (!editor) return;
    const trimmed = urlPrompt.value.trim();
    if (urlPrompt.type === 'video' && trimmed) {
      editor.chain().focus().setYoutubeVideo({ src: trimmed }).run();
    } else if (urlPrompt.type === 'image' && trimmed) {
      editor.chain().focus().setImage({ src: trimmed, alt: 'Article visual' }).run();
    } else if (urlPrompt.type === 'link') {
      if (!trimmed) {
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
      } else {
        editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
      }
    }
    setUrlPrompt({ open: false, type: null, value: '' });
  };

  const isInTable = editor?.isActive('table');

  return (
    <div className="NotionEditor-wrapper" ref={wrapperRef} onKeyDown={handleKeyDown}>
      {/* Compact Notion Toolbar */}
      <div className="NotionEditor-toolbar">
        <div className="NotionEditor-toolbarLeft">
          {mode === 'visual' && (
            <>
              <button
                type="button"
                className="NotionEditor-toolBtn"
                onClick={() =>
                  setSlashState((prev) => ({
                    ...prev,
                    open: !prev.open,
                    query: '',
                    range: null,
                    coords: { top: 12, left: 16 },
                    selectedIndex: 0,
                  }))
                }
              >
                + Insert Block
              </button>
              <button
                type="button"
                className={`NotionEditor-toolBtn ${editor?.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
                onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
              >
                H2
              </button>
              <button
                type="button"
                className={`NotionEditor-toolBtn ${editor?.isActive('bulletList') ? 'is-active' : ''}`}
                onClick={() => editor?.chain().focus().toggleBulletList().run()}
              >
                • List
              </button>
              <button
                type="button"
                className={`NotionEditor-toolBtn ${editor?.isActive('blockquote') ? 'is-active' : ''}`}
                onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              >
                Quote
              </button>
              <button
                type="button"
                className="NotionEditor-toolBtn"
                onClick={() =>
                  editor
                    ?.chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run()
                }
              >
                Table
              </button>
              <button
                type="button"
                className="NotionEditor-toolBtn"
                onClick={() => setUrlPrompt({ open: true, type: 'video', value: '' })}
              >
                Video
              </button>
              {isInTable && (
                <>
                  <button
                    type="button"
                    className="NotionEditor-toolBtn"
                    onClick={() => editor?.chain().focus().addRowAfter().run()}
                  >
                    + Row
                  </button>
                  <button
                    type="button"
                    className="NotionEditor-toolBtn"
                    onClick={() => editor?.chain().focus().addColumnAfter().run()}
                  >
                    + Col
                  </button>
                  <button
                    type="button"
                    className="NotionEditor-toolBtn is-danger"
                    onClick={() => editor?.chain().focus().deleteTable().run()}
                  >
                    Del Table
                  </button>
                </>
              )}
              {uploadingImage && (
                <span style={{ fontSize: '0.72rem', color: '#2563EB', fontWeight: 600 }}>
                  Uploading image...
                </span>
              )}
            </>
          )}
        </div>

        <div className="NotionEditor-toolbarRight">
          <div className="NotionEditor-modeSwitch" role="group" aria-label="Editor mode">
            <button
              type="button"
              className={`NotionEditor-modeBtn ${mode === 'visual' ? 'is-active' : ''}`}
              onClick={() => setMode('visual')}
            >
              Visual
            </button>
            <button
              type="button"
              className={`NotionEditor-modeBtn ${mode === 'source' ? 'is-active' : ''}`}
              onClick={() => setMode('source')}
            >
              Source
            </button>
          </div>
        </div>
      </div>

      {/* Inline URL Bar (replaces browser window.prompt for Video, Image URL, Link) */}
      {urlPrompt.open && mode === 'visual' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 0.75rem',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
          }}
        >
          <input
            type="url"
            className="tw-form-input"
            style={{ flex: 1, padding: '0.35rem 0.65rem', fontSize: '0.82rem' }}
            placeholder={
              urlPrompt.type === 'video'
                ? 'Paste YouTube URL (https://www.youtube.com/watch?v=...)'
                : urlPrompt.type === 'image'
                  ? 'Paste image URL (https://...)'
                  : 'Paste link URL (leave empty to remove link)'
            }
            value={urlPrompt.value}
            onChange={(e) => setUrlPrompt((p) => ({ ...p, value: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleConfirmUrlPrompt();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setUrlPrompt({ open: false, type: null, value: '' });
              }
            }}
            autoFocus
          />
          <button
            type="button"
            className="NotionEditor-toolBtn is-active"
            onClick={handleConfirmUrlPrompt}
          >
            Apply
          </button>
          <button
            type="button"
            className="NotionEditor-toolBtn"
            onClick={() => setUrlPrompt({ open: false, type: null, value: '' })}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Visual Canvas or Raw Source Textarea */}
      {mode === 'visual' ? (
        <div className="NotionEditor-surface" ref={surfaceRef}>
          {bubbleState.open && editor && (
            <div
              className="NotionEditor-bubbleMenu"
              style={{ top: bubbleState.coords.top, left: bubbleState.coords.left }}
              onMouseDown={(e) => e.preventDefault()}
            >
              <button
                type="button"
                className={`NotionEditor-bubbleBtn ${editor.isActive('bold') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                B
              </button>
              <button
                type="button"
                className={`NotionEditor-bubbleBtn ${editor.isActive('italic') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                I
              </button>
              <button
                type="button"
                className={`NotionEditor-bubbleBtn ${editor.isActive('strike') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                S
              </button>
              <button
                type="button"
                className={`NotionEditor-bubbleBtn ${editor.isActive('code') ? 'is-active' : ''}`}
                onClick={() => editor.chain().focus().toggleCode().run()}
              >
                {'</>'}
              </button>
              <button
                type="button"
                className={`NotionEditor-bubbleBtn ${editor.isActive('link') ? 'is-active' : ''}`}
                onClick={handleToggleLink}
              >
                Link
              </button>
            </div>
          )}

          {slashState.open && filteredCommands.length > 0 && (
            <div
              className="NotionEditor-slashMenu"
              style={{ top: slashState.coords.top, left: slashState.coords.left }}
              role="listbox"
              aria-label="Slash commands"
            >
              <div className="NotionEditor-slashHeader">Basic &amp; Media Blocks</div>
              {filteredCommands.map((cmd, idx) => (
                <button
                  key={cmd.id}
                  type="button"
                  role="option"
                  aria-selected={idx === slashState.selectedIndex}
                  className={`NotionEditor-slashItem ${idx === slashState.selectedIndex ? 'is-selected' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    executeSlashCommand(cmd);
                  }}
                >
                  <span className="NotionEditor-slashIcon">{cmd.icon}</span>
                  <div>
                    <div className="NotionEditor-slashTitle">{cmd.title}</div>
                    <div className="NotionEditor-slashDesc">{cmd.desc}</div>
                  </div>
                </button>
              ))}
            </div>
          )}

          <EditorContent editor={editor} />
        </div>
      ) : (
        <div style={{ padding: '0.75rem' }}>
          <textarea
            id={inputId}
            aria-label="Full Article Content"
            className="tw-form-textarea"
            rows="14"
            style={{ minHeight: '300px', border: 'none', boxShadow: 'none' }}
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder}
          />
        </div>
      )}
    </div>
  );
});

NotionBlogEditor.displayName = 'NotionBlogEditor';

export default NotionBlogEditor;
