/*
 * Solo Satoshi Web Flasher
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE.md for upstream attribution.
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Usb } from 'lucide-react'
import './index.css'
import { i18nReady } from './i18n/config'
import App from './App.tsx'
import MujinaTool, { MujinaTutorial } from './features/MujinaTool'

void i18nReady.then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App additionalTool={{ label: 'Nano 3S', badge: 'Nano 3S firmware', Panel: MujinaTool, Tutorial: MujinaTutorial, Icon: Usb }} />
  </StrictMode>,
))
