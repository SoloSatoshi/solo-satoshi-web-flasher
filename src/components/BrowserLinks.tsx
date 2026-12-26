/*
 * Solo Satoshi Web Flasher
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE.md for upstream attribution.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { flasherLink, supportsBrowserLinks } from '../lib/browserCompatibility'

const browsers = [
  { id: 'chrome', name: 'Chrome', scheme: 'google-chrome:', download: 'https://www.google.com/chrome/' },
  { id: 'edge', name: 'Edge', scheme: 'microsoft-edge:', download: 'https://www.microsoft.com/edge/download' },
  { id: 'brave', name: 'Brave', scheme: null, download: 'https://brave.com/download/' },
]

export default function BrowserLinks() {
  const { t } = useTranslation()
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const link = flasherLink(new URL(window.location.href))
  const direct = supportsBrowserLinks(navigator.userAgent)

  function selectLink(field: HTMLInputElement) {
    // WebKit can move the caret after the click handler returns.
    requestAnimationFrame(() => {
      if (document.activeElement === field) field.select()
    })
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }

  return <>
    <div className="browser-links">
      {direct && browsers.map(({ id, name, scheme }) => scheme &&
        <a key={id} data-analytics={`open-${id}`} href={scheme + link} rel="noreferrer">
          {t('errors.browserCompatibility.open', { browser: name })} <ExternalLink size={15} aria-hidden="true" />
        </a>
      )}
      <button type="button" data-analytics="copy-flasher-link" onClick={copyLink}>
        {copyState === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {t('errors.browserCompatibility.copy')}
      </button>
    </div>
    <p className="browser-help" role="status">
      {copyState === 'copied' ? t('errors.browserCompatibility.copied')
        : copyState === 'manual' ? t('errors.browserCompatibility.manual')
        : direct ? t('errors.browserCompatibility.fallback') : t('errors.browserCompatibility.paste')}
    </p>
    {copyState === 'manual' && <input className="browser-url" readOnly value={link}
      aria-label={t('errors.browserCompatibility.manual')} onFocus={event => selectLink(event.currentTarget)}
      onClick={event => selectLink(event.currentTarget)} />}
    <div className="browser-downloads">
      <span>{t('errors.browserCompatibility.need')}</span>
      {browsers.map(({ id, name, download }) =>
        <a key={id} data-analytics={`download-${id}`} href={download} target="_blank" rel="noopener noreferrer">
          {t('errors.browserCompatibility.download', { browser: name })} <ExternalLink size={13} aria-hidden="true" />
        </a>
      )}
    </div>
  </>
}
