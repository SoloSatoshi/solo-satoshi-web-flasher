/*
 * Solo Satoshi Web Flasher
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE.md for upstream attribution.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { i18nReady } from './i18n/config'
import App from './App.tsx'
import MujinaTool, { MujinaTutorial } from './features/MujinaTool'

function MujinaMark() {
  return <svg width="21" height="17" viewBox="0 0 32 26" fill="currentColor" aria-hidden="true" focusable="false">
    <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M2 9.5 6.7 6.8Q6.8 3 8.6 2q2.5.4 5.3 4l4.8.9 3.5-2 .2 4.8q2.5 2.1 4.2 6.4l3.7 4.1q-.4 3.4-5.2 3.7l-7.4-1.7-3.4 1.6-6-.7-2.9-4.2.9-.4-3.7-4.1 1.4-.3Z"/>
    <path d="M8.2 9.7q-.6-3.1.5-5.4 2.2 1.4 3.7 4.9Zm11.1-2.1 2-1.1-.1 2.9ZM4.9 11.4q7.1-.9 14 2.1 3 1.4 5.8 5.5l-5.4-1.8-2-.1-4.3-3.2 1.6 2.1q-4.4-1.7-9.7-4.6Zm21.7 8.3 3.6.2-1.8 2.2-1.9-.8Z"/>
  </svg>
}

void i18nReady.then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App additionalTool={{ label: 'Mujina', badge: 'Nano 3S firmware', Panel: MujinaTool, Tutorial: MujinaTutorial, Icon: MujinaMark }} />
  </StrictMode>,
))
