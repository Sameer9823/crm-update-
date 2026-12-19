'use client'

import { useState, useRef, useEffect } from 'react'
import { Button } from './button'
import { Bold, Italic, Underline, Strikethrough, Code, List, ListOrdered, AlignLeft, AlignCenter, AlignRight, Link, Undo, Redo, Type } from 'lucide-react'
import styles from './rich-text-editor.module.css'

interface RichTextEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

export function RichTextEditor({ value, onChange, placeholder = 'Start typing...', disabled = false, className = '' }: RichTextEditorProps) {
  const [html, setHtml] = useState(value)
  const editorRef = useRef<HTMLDivElement>(null)

  // Sync internal state with props
  useEffect(() => {
    setHtml(value)
  }, [value])

  // Sync internal state to parent
  useEffect(() => {
    onChange(html)
  }, [html, onChange])

  const execCommand = (command: string, value?: string) => {
    if (disabled) return
    document.execCommand(command, false, value)
    editorRef.current?.focus()
    setTimeout(() => {
      setHtml(editorRef.current?.innerHTML ?? '')
    }, 0)
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    document.execCommand('insertText', false, text)
    setTimeout(() => {
      setHtml(editorRef.current?.innerHTML ?? '')
    }, 0)
  }

  const toolbarButtons = [
    { icon: Bold, command: 'bold', title: 'Bold (Ctrl+B)' },
    { icon: Italic, command: 'italic', title: 'Italic (Ctrl+I)' },
    { icon: Underline, command: 'underline', title: 'Underline (Ctrl+U)' },
    { icon: Strikethrough, command: 'strikeThrough', title: 'Strikethrough' },
    { icon: Code, command: 'formatBlock', value: 'pre', key: 'formatBlock-pre', title: 'Code Block' },
    { icon: Type, command: 'formatBlock', value: 'p', key: 'formatBlock-p', title: 'Paragraph' },
    { icon: List, command: 'insertUnorderedList', title: 'Bullet List' },
    { icon: ListOrdered, command: 'insertOrderedList', title: 'Numbered List' },
    { icon: AlignLeft, command: 'justifyLeft', title: 'Align Left' },
    { icon: AlignCenter, command: 'justifyCenter', title: 'Align Center' },
    { icon: AlignRight, command: 'justifyRight', title: 'Align Right' },
    { icon: Link, command: 'createLink', title: 'Insert Link' },
    { icon: Undo, command: 'undo', title: 'Undo (Ctrl+Z)' },
    { icon: Redo, command: 'redo', title: 'Redo (Ctrl+Y)' },
  ]

  return (
    <div className={`border border-[var(--color-border)] rounded-lg bg-[var(--color-bg-input)] ${disabled ? 'opacity-50' : ''} ${className}`}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 p-2 border-b border-[var(--color-border)] bg-[var(--color-bg-hover)]">
        {toolbarButtons.map(({ icon: Icon, command, value, key: buttonKey, title }) => (
          <Button
            key={buttonKey || command}
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => execCommand(command, value)}
            disabled={disabled}
            title={title}
          >
            <Icon className="h-4 w-4" />
          </Button>
        ))}
      </div>

      {/* Editor */}
      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        className={`${styles.editor} min-h-[200px] p-4 focus:outline-none`}
        onInput={(e) => setHtml(e.currentTarget.innerHTML)}
        onPaste={handlePaste}
        data-placeholder={placeholder}
        style={{ outline: 'none' }}
      >
        {html}
      </div>
    </div>
  )
}