'use client'

export function PublicLightPage({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const style: React.CSSProperties = {
    colorScheme: 'light',
    ['--color-bg-page' as any]: '#FFFFFF',
    ['--color-bg-card' as any]: '#FFFFFF',
    ['--color-bg-input' as any]: '#FFFFFF',
    ['--color-bg-hover' as any]: '#F5F1EA',
    ['--color-text-main' as any]: '#1a1a1a',
    ['--color-text-muted' as any]: '#6B5D50',
    ['--color-border' as any]: '#E7DED2',
    ['--color-primary' as any]: '#8B6F47',
    backgroundColor: 'var(--color-bg-page)',
    color: 'var(--color-text-main)',
    minHeight: '100vh',
  }
  return (
    <div style={style} className={className}>
      {children}
    </div>
  )
}