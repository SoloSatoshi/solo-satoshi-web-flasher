/*
 * Solo Satoshi Web Flasher
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE.md for upstream attribution.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, ExternalLink, FileUp, Menu, RefreshCw, ShieldCheck, Usb, X } from 'lucide-react'
import { siDiscord, siFacebook, siGithub, siInstagram, siReddit, siTiktok, siX, siYoutube } from 'simple-icons'
import './App.css'
import { FlashProgress } from './FlashProgress'
import { createFlashLog, isDiagnosticOrigin, downloadProgress, installProgress, POST_FLASH_PROGRESS } from './lib/flashProgress'
import type { FlashOperation } from './lib/flasher'
import BrowserLinks from './components/BrowserLinks'
import HeroBolt from './components/HeroBolt'
import LanguageSelector from './components/LanguageSelector'
import AnalyticsPreferences from './components/AnalyticsPreferences'
import IssueReportDialog from './components/IssueReportDialog'
import type { IssueReportHandle } from './components/IssueReportDialog'
import { bootloaderCopyKeys, displayModelName, familyHasSingleModel, familyLabels, orderModelChoices, TOUCH_BOARD, TOUCH_MODEL } from './deviceCatalog'
import { getChannelSources, getCompatibleReleaseSources, getLatestModelImages } from './lib/compatibility'
import { isMobileFlashingDevice, supportsWebSerial } from './lib/browserCompatibility'
import { downloadAndVerify, loadManifest, MAX_CUSTOM_FIRMWARE_SIZE, espSpeedTrial, prefetchFirmware, sha256, TOUCH_REPOSITORY, validateCustomFirmware } from './lib/firmware'
import { BootloaderConnectionError, flashFirmware, requestMinerPort } from './lib/flasher'
import { trackAnalyticsEvent } from './lib/analytics'
import type { FirmwareFamily, FirmwareImage, FirmwareManifest, FlashStatus, ReleaseChannel } from './types'

type FlasherTool = 'verified' | 'custom' | 'additional'
type AdditionalTool = {
  label: string
  Panel: ComponentType<{ localOpen: boolean; onLocalChange: (local: boolean) => void; onBusyChange: (busy: boolean) => void }>
  Tutorial: ComponentType
  Icon: ComponentType
}
const naja1202: FirmwareImage = {
  id: 'naja-1202-3d4f0115', family: 'bitaxe', channel: 'beta', model: 'Naja Duo', board: '1202',
  releaseTag: 'v2.15.2rc0-101-g3d4f0115', sourceRepository: 'benjamin-wilson/ESP-Miner',
  releaseUrl: 'https://github.com/bitaxeorg/ESP-Miner/pull/2162',
  assetName: 'esp-miner-factory-1202-v2.15.2rc0-101-g3d4f0115.bin',
  downloadUrl: 'https://firmware.solosatoshi.com/bitaxe/1202/3d4f0115/esp-miner-factory-1202-v2.15.2rc0-101-g3d4f0115.bin',
  size: 15802368, sha256: '7e2984795d569502980b7dd3982ed73045b3495e06bd042daa7c8b313cf6dde8',
}

type FlashSource = 'official' | 'custom'
type LocalFirmware = { name: string; bytes: Uint8Array; digest: string }
type PostFlashStage = 'written' | 'restarting' | 'disconnected' | 'complete'
type PageViewState = { scrollY?: number; activeTool?: FlasherTool; openFaqs?: number[] }

const postFlashStages: PostFlashStage[] = ['written', 'restarting', 'disconnected', 'complete']
const pageViewStateKey = 'soloSatoshiFlasherView'

function readPageViewState(): PageViewState {
  const state = window.history.state as Record<string, unknown> | null
  const view = state?.[pageViewStateKey]
  return view && typeof view === 'object' ? view as PageViewState : {}
}

function savePageViewState(next: Partial<PageViewState>) {
  const state = window.history.state as Record<string, unknown> | null
  const current = readPageViewState()
  const changed = Object.entries(next).some(([key, value]) => {
    const previous = current[key as keyof PageViewState]
    if (Array.isArray(previous) && Array.isArray(value)) {
      return previous.length !== value.length || previous.some((item, index) => item !== value[index])
    }
    return previous !== value
  })
  if (!changed) return

  try {
    window.history.replaceState({
      ...(state ?? {}),
      [pageViewStateKey]: { ...current, ...next },
    }, '')
  } catch (error) {
    // Safari rate-limits History API writes. Losing view restoration is safer
    // than surfacing an error that could interrupt the current interaction.
    if (!(error instanceof DOMException)) throw error
  }
}

const socialLinks = [
  { label: 'GitHub', href: 'https://github.com/SoloSatoshi', icon: siGithub },
  { label: 'YouTube', href: 'https://www.youtube.com/@solo.satoshi', icon: siYoutube },
  { label: 'X', href: 'https://twitter.com/SoloSatoshi', icon: siX },
  { label: 'TikTok', href: 'https://tiktok.com/@solo.satoshi', icon: siTiktok },
  { label: 'Facebook', href: 'https://www.facebook.com/people/Solo-Satoshi/61575323724787/', icon: siFacebook },
  { label: 'Instagram', href: 'https://www.instagram.com/solosatoshi_/', icon: siInstagram },
  { label: 'Reddit', href: 'https://www.reddit.com/r/SoloSatoshi/', icon: siReddit },
  { label: 'Discord', href: 'https://discord.gg/solosatoshi', icon: siDiscord },
]

const shopLinks = [
  { copyKey: 'navShopBitaxe', href: 'https://www.solosatoshi.com/product-category/bitcoin-miners/bitaxe/' },
  { copyKey: 'navShopNerdaxe', href: 'https://www.solosatoshi.com/product-category/bitcoin-miners/nerdaxe/' },
  { copyKey: 'navShopCanaan', href: 'https://www.solosatoshi.com/product-category/bitcoin-miners/canaan-avalon/' },
  { copyKey: 'navShopAll', href: 'https://www.solosatoshi.com/shop/' },
] as const


const siteContentBase = import.meta.env.MODE === 'standalone'
  ? 'https://flash.solosatoshi.com/'
  : import.meta.env.BASE_URL

function App({ additionalTool }: { additionalTool?: AdditionalTool }) {
  const { t, i18n } = useTranslation()
  const copy = (key: string) => t(`site.${key}`)
  const formatDate = (date: string) => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }).format(new Date(date))
  const initialStatus: FlashStatus = { stage: 'idle', message: copy('ready'), progress: 0 }
  const [manifest, setManifest] = useState<FirmwareManifest | null>(null)
  const [manifestError, setManifestError] = useState('')
  const [usingFallback, setUsingFallback] = useState(false)
  const [family, setFamily] = useState<FirmwareFamily>('bitaxe')
  const [familyConfirmed, setFamilyConfirmed] = useState(false)
  const [channel, setChannel] = useState<ReleaseChannel>('stable')
  const [channelConfirmed, setChannelConfirmed] = useState(false)
  const [minerPort, setMinerPort] = useState<SerialPort | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [selectedReleaseTag, setSelectedReleaseTag] = useState('')
  const [selectedBoard, setSelectedBoard] = useState('')
  const [keepSettings, setKeepSettings] = useState(false)
  const [settingsAdvanced, setSettingsAdvanced] = useState(false)
  const [status, setStatus] = useState<FlashStatus>(initialStatus)
  const [logs, setLogs] = useState<string[]>([])
  const [activeTool, setActiveTool] = useState<FlasherTool>(() => {
    if (additionalTool && new URLSearchParams(window.location.search).get('tool') === 'mujina') return 'additional'
    if (new URLSearchParams(window.location.search).get('tool') === '1202') return 'verified'
    const savedTool = readPageViewState().activeTool
    if (savedTool === 'additional' && additionalTool) return 'additional'
    return savedTool === 'custom' ? 'custom' : 'verified'
  })
  const [additionalLocal, setAdditionalLocal] = useState(false)
  const localMode = activeTool === 'custom' || (activeTool === 'additional' && additionalLocal)
  const [additionalBusy, setAdditionalBusy] = useState(false)
  const [activeFlashSource, setActiveFlashSource] = useState<FlashSource | null>(null)
  const [customFirmware, setCustomFirmware] = useState<LocalFirmware | null>(null)
  const [customFirmwareError, setCustomFirmwareError] = useState('')
  const [bootloaderRecovery, setBootloaderRecovery] = useState<false | BootloaderConnectionError['stage']>(false)
  const [postFlashStage, setPostFlashStage] = useState<PostFlashStage | null>(null)
  const issueReportRef = useRef<IssueReportHandle>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [shopMenuOpen, setShopMenuOpen] = useState(false)
  const [openFaqs, setOpenFaqs] = useState<number[]>(() => readPageViewState().openFaqs ?? [])
  const mobileNavRef = useRef<HTMLDivElement>(null)
  const shopMenuRef = useRef<HTMLDivElement>(null)
  const connectButtonRef = useRef<HTMLButtonElement>(null)
  const customSelectionRef = useRef(0)
  // React state updates are asynchronous. This lock closes the same-tick gap
  // between a click and the next render, across every USB/flash entry point.
  const operationRef = useRef<'idle' | 'connecting' | 'official' | 'custom'>('idle')

  useLayoutEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration
    const savedScrollY = readPageViewState().scrollY ?? 0
    let hashTarget: HTMLElement | null = null
    try {
      hashTarget = window.location.hash ? document.getElementById(decodeURIComponent(window.location.hash.slice(1))) : null
    } catch { /* Ignore malformed URL fragments and restore the saved position. */ }
    let saveTimer = 0

    window.history.scrollRestoration = 'manual'
    document.documentElement.classList.add('restoring-scroll')
    if (!hashTarget) window.scrollTo(0, savedScrollY)
    const restoreFrame = window.requestAnimationFrame(() => {
      if (hashTarget) hashTarget.scrollIntoView({ behavior: 'auto', block: 'start' })
      else window.scrollTo(0, savedScrollY)
      document.documentElement.classList.remove('restoring-scroll')
    })
    const saveScroll = () => {
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => savePageViewState({ scrollY: window.scrollY }), 300)
    }
    const saveScrollNow = () => {
      window.clearTimeout(saveTimer)
      savePageViewState({ scrollY: window.scrollY })
    }

    window.addEventListener('scroll', saveScroll, { passive: true })
    window.addEventListener('pagehide', saveScrollNow)
    return () => {
      window.cancelAnimationFrame(restoreFrame)
      window.clearTimeout(saveTimer)
      window.removeEventListener('scroll', saveScroll)
      window.removeEventListener('pagehide', saveScrollNow)
      document.documentElement.classList.remove('restoring-scroll')
      window.history.scrollRestoration = previousScrollRestoration
    }
  }, [])

  useEffect(() => savePageViewState({ activeTool }), [activeTool])
  useEffect(() => savePageViewState({ openFaqs }), [openFaqs])

  useEffect(() => {
    if (!shopMenuOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        const desktopTrigger = shopMenuRef.current?.querySelector<HTMLButtonElement>('button')
        const trigger = desktopTrigger?.getClientRects().length
          ? desktopTrigger
          : mobileNavRef.current?.querySelector<HTMLButtonElement>('[data-analytics="shop-menu"]')
        setShopMenuOpen(false)
        trigger?.focus({ preventScroll: true })
      }
    }

    function closeOutsideMenu(event: PointerEvent) {
      const target = event.target as Node
      if (!shopMenuRef.current?.contains(target) && !mobileNavRef.current?.contains(target)) setShopMenuOpen(false)
    }

    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutsideMenu)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOutsideMenu)
    }
  }, [shopMenuOpen])

  useEffect(() => {
    if (!mobileMenuOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
        setShopMenuOpen(false)
        mobileNavRef.current?.querySelector<HTMLButtonElement>('.mobile-menu-toggle')?.focus({ preventScroll: true })
      }
    }

    function closeOutsideMenu(event: PointerEvent) {
      if (!mobileNavRef.current?.contains(event.target as Node)) {
        setMobileMenuOpen(false)
        setShopMenuOpen(false)
      }
    }

    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutsideMenu)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOutsideMenu)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    loadManifest().then(({ manifest: value, fallback }) => {
      setManifest(value)
      setUsingFallback(fallback)
    }).catch((error: unknown) => {
      setManifestError(error instanceof Error ? error.message : copy('manifestLoadFailed'))
    })
  // The manifest is language-independent and should load only once.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setStatus((current) => current.stage === 'idle' ? initialStatus : current)
  // Refresh idle copy when the visitor changes language.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.resolvedLanguage])

  const channelSources = useMemo(() => getChannelSources(manifest, family, channel), [channel, family, manifest])
  const modelImages = useMemo(() => getLatestModelImages(manifest, family, channel, channelSources), [channel, channelSources, family, manifest])
  const modelOptions = useMemo(() => orderModelChoices(family, modelImages.filter((image, index, images) => images.findIndex((candidate) => candidate.model === image.model) === index)), [family, modelImages])
  const skipModelSelection = familyHasSingleModel(family) && modelOptions.length === 1
  // Temporary community image. An upstream stable 1202 takes precedence automatically.
  const offer1202 = family === 'bitaxe' && channel === 'stable' && selectedModel === naja1202.model &&
    modelImages.some(image => image.model === naja1202.model) &&
    !manifest?.firmware.some(image => image.family === 'bitaxe' && image.channel === 'stable' && image.board === naja1202.board)
  const boardOptions = modelImages.filter(image => image.model === selectedModel)
  if (offer1202) boardOptions.push(naja1202)
  const activeBoard = boardOptions.find(image => image.board === selectedBoard)?.board
  const communityBoard = offer1202 && activeBoard === naja1202.board
  const releaseSources = useMemo(() => getCompatibleReleaseSources(manifest, family, channel, activeBoard, channelSources), [activeBoard, channel, channelSources, family, manifest])
  const selectedSource = channel === 'beta' ? releaseSources[0] : releaseSources.find((item) => item.releaseTag === selectedReleaseTag)
  const sourceArchiveUrl = communityBoard && selectedReleaseTag === naja1202.releaseTag
    ? 'https://firmware.solosatoshi.com/bitaxe/1202/3d4f0115/ESP-Miner-1202-3d4f0115-source.tar.gz'
    : selectedSource?.sourceArchiveUrl
  const selected = communityBoard
    ? (selectedReleaseTag === naja1202.releaseTag ? naja1202 : undefined)
    : manifest?.firmware.find((image) =>
      image.family === family && image.channel === channel && image.board === activeBoard &&
      image.sourceRepository === selectedSource?.repository && image.releaseTag === selectedSource?.releaseTag
    )
  const isTouchDisplay = selectedModel === TOUCH_MODEL || selected?.sourceRepository === TOUCH_REPOSITORY
  const betaAvailable = manifest?.sources.some((item) => item.family === family && item.channel === 'beta') ?? false
  const showRecovery = !!bootloaderRecovery && status.stage === 'error'
  const isBusy = additionalBusy || ['downloading', 'connecting', 'flashing'].includes(status.stage)
  const serialAvailable = supportsWebSerial()
  const mobileDevice = isMobileFlashingDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)

  useEffect(() => {
    if (!isBusy) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [isBusy])

  useEffect(() => {
    if (!channelConfirmed || !skipModelSelection) return
    const onlyModel = modelOptions[0]
    if (selectedModel === onlyModel.model && selectedBoard === onlyModel.board) return
    setSelectedModel(onlyModel.model)
    setSelectedBoard(onlyModel.board)
    setSelectedReleaseTag('')
    setKeepSettings(false)
    setSettingsAdvanced(false)
  }, [channelConfirmed, family, modelOptions, selectedBoard, selectedModel, skipModelSelection])

  const supportedHardware = useMemo(() => {
    const stableImages = manifest?.firmware.filter((image) => image.channel === 'stable' && image.model !== TOUCH_MODEL) ?? []
    const summarize = (targetFamily: FirmwareFamily) => {
      const images = stableImages.filter((image) => image.family === targetFamily)
      return {
        boards: [...new Set(images.map((image) => image.board))],
      }
    }
    return {
      bitaxe: summarize('bitaxe'),
      bitforge: summarize('bitforge'),
      nerdaxe: summarize('nerdaxe'),
      nerdnos: summarize('nerdnos'),
    }
  }, [manifest])
  const latestStableRelease = useCallback((repository: string) => manifest?.sources
    .filter((source) => source.channel === 'stable' && source.repository === repository)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0], [manifest])

  useEffect(() => {
    if (!selected) return
    // Download and verify the exact selected image while the visitor reviews
    // the final settings. startFlash shares this in-flight or completed work.
    void prefetchFirmware(selected, espSpeedTrial(selected, window.location.origin)).catch(() => undefined)
  }, [selected])

  function clearMinerSession() {
    // flashFirmware has already released the serial transport before success.
    // Never retain a previous miner's handle or firmware choice for the next one.
    customSelectionRef.current++
    setMinerPort(null)
    setFamily('bitaxe')
    setFamilyConfirmed(false)
    setChannel('stable')
    setChannelConfirmed(false)
    setSelectedModel('')
    setSelectedBoard('')
    setSelectedReleaseTag('')
    setKeepSettings(false)
    setSettingsAdvanced(false)
    setCustomFirmware(null)
    setCustomFirmwareError('')
    setBootloaderRecovery(false)
  }

  function flashAnotherMiner() {
    if (isBusy) return
    if (operationRef.current !== 'idle') return
    clearMinerSession()
    setPostFlashStage(null)
    setActiveFlashSource(null)
    setStatus(initialStatus)
    const button = connectButtonRef.current
    button?.focus({ preventScroll: true })
    button?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })
  }

  async function connectMiner(source: FlashSource, reselect = false) {
    if (!serialAvailable || isBusy || operationRef.current !== 'idle') return
    if (minerPort && !reselect) {
      clearMinerSession()
      setPostFlashStage(null)
      setActiveFlashSource(null)
      setStatus(initialStatus)
      return
    }
    operationRef.current = 'connecting'
    try {
      setActiveFlashSource(source)
      setStatus({ stage: 'connecting', message: copy('chooseUsb'), progress: 0 })
      setMinerPort(await requestMinerPort())
      if (reselect) {
        setLogs([])
        if (bootloaderRecovery !== 'sync') setBootloaderRecovery(false)
      }
      trackAnalyticsEvent('Connection', 'Completed', source)
      setStatus(initialStatus)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        trackAnalyticsEvent('Connection', 'Cancelled', source)
        setStatus(reselect ? status : initialStatus)
        if (reselect) return
        window.requestAnimationFrame(() => connectButtonRef.current?.focus({ preventScroll: true }))
        return
      }
      trackAnalyticsEvent('Connection', 'Failed', source)
      setLogs([copy('usbFailed')])
      setStatus({ stage: 'error', message: copy('usbFailed'), progress: 0 })
    } finally {
      operationRef.current = 'idle'
    }
  }

  function connectionMessage(stage: BootloaderConnectionError['stage'], image?: FirmwareImage) {
    const touch = image && (image.model === TOUCH_MODEL || image.sourceRepository === TOUCH_REPOSITORY)
    if (stage === 'port' || stage === 'setup') {
      const message = copy(stage === 'port' ? 'portOpenFailed' : 'setupFailed')
      return touch ? message + ' ' + copy('touchRecovery') : message
    }
    if (touch) return copy('touchRecovery')
    if (!image) return copy('customRecovery')
    return copy(bootloaderCopyKeys(image.family).failure)
  }

  function renderPortChooser(source: FlashSource) {
    if (!showRecovery || activeFlashSource !== source) return null
    return <button data-analytics={source === 'official' ? 'verified-reselect' : 'advanced-reselect'} type="button" className="flash-button flash-another-button" disabled={!serialAvailable || isBusy}
      onClick={() => void connectMiner(source, true)}><RefreshCw size={18} /> {copy('choosePort')}</button>
  }

  function selectTool(tool: FlasherTool) {
    if (isBusy || operationRef.current !== 'idle') return
    if (tool !== 'additional') setAdditionalLocal(false)
    setActiveTool(tool)
    setActiveFlashSource(null)
    setLogs([])
    setBootloaderRecovery(false)
    setPostFlashStage(null)
    setStatus(initialStatus)
  }

  function flashOperationKey(operation: FlashOperation) {
    const keys: Record<FlashOperation, string> = { preparing: 'flashPreparing', erasing: 'flashErasing', writing: 'flashWriting', finishing: 'flashFinishing', verifying: 'flashChecking' }
    return keys[operation]
  }

  function showFlashOperation(operation: FlashOperation) {
    setStatus((current) => ({ ...current, stage: 'flashing', message: copy(flashOperationKey(operation)), indeterminate: operation !== 'writing' }))
  }

  function showWriteProgress(progress: number) {
    setStatus((current) => ({ ...current, stage: 'flashing', message: copy('flashWriting'), progress: Math.max(current.progress, installProgress(progress)), indeterminate: false }))
  }

  async function startFlash(image: FirmwareImage) {
    const analyticsSource = 'verified'
    if (!serialAvailable || !minerPort || isBusy || status.stage === 'complete') return
    if (operationRef.current !== 'idle') return
    operationRef.current = 'official'
    trackAnalyticsEvent('Flashing', 'Started', 'verified')
    setActiveFlashSource('official')
    setLogs([])
    setBootloaderRecovery(false)
    setPostFlashStage(null)
    let flashPhase: 'download' | 'install' = 'download'
    const speedTrial = espSpeedTrial(image, window.location.origin)
    const diagnostics = isDiagnosticOrigin(window.location.origin)
    const runStarted = performance.now()
    const appendLog = (line: string) => setLogs((current) => diagnostics ? [...current, line] : [...current.slice(-79), line])
    const log = createFlashLog(diagnostics, appendLog)
    if (diagnostics) appendLog(`[PERF] ESP firmware ${image.releaseTag}; timings include cache, SHA-256, connection, storage preparation, transfer, MD5 and restart.`)
    try {
      log.status(copy('downloading'))
      setStatus({ stage: 'downloading', message: copy('downloading'), progress: 0 })
      const firmware = await downloadAndVerify(image, (progress) => setStatus({ stage: 'downloading', message: copy('downloading'), progress: downloadProgress(progress) }), { persistentCache: speedTrial, onLog: diagnostics ? appendLog : undefined })
      if (diagnostics) appendLog(`[PERF] Selected firmware ready after ${((performance.now() - runStarted) / 1000).toFixed(3)} s from Start Flashing.`)
      flashPhase = 'install'
      await flashFirmware(minerPort, firmware, keepSettings, {
        expectedChip: 'ESP32-S3',
        probeBeforeReset: bootloaderRecovery === 'sync',
        speedTrial,
        performanceDiagnostics: diagnostics,
        onConnecting: () => {
          log.status(copy('connectingDevice'))
          setStatus({ stage: 'connecting', message: copy('connectingDevice'), progress: 15, indeterminate: true })
        },
        onOperation: (operation) => {
          trackAnalyticsEvent('FlashingStage', operation, analyticsSource)
          log.status(copy(flashOperationKey(operation)))
          showFlashOperation(operation)
        },
        onProgress: (progress) => {
          log.progress(copy('flashWriting'), progress)
          showWriteProgress(progress)
        },
        onWrittenAndVerified: () => {
          trackAnalyticsEvent('FlashingStage', 'Verified', analyticsSource)
          log.status(copy('firmwareWrittenVerified'))
          setPostFlashStage('written')
          setStatus({ stage: 'flashing', message: copy('firmwareWrittenVerified'), progress: POST_FLASH_PROGRESS.verified, indeterminate: true })
        },
        onRestarting: () => {
          trackAnalyticsEvent('FlashingStage', 'Restarting', analyticsSource)
          log.status(copy('restartingDevice'))
          setPostFlashStage('restarting')
          setStatus({ stage: 'flashing', message: copy('restartingDevice'), progress: POST_FLASH_PROGRESS.restarting, indeterminate: true })
        },
        onDisconnected: () => {
          trackAnalyticsEvent('FlashingStage', 'Disconnected', analyticsSource)
          log.status(copy('usbDisconnectDetected'))
          setPostFlashStage('disconnected')
          setStatus({ stage: 'flashing', message: copy('usbDisconnectDetected'), progress: POST_FLASH_PROGRESS.disconnected, indeterminate: true })
        },
        onRestartComplete: () => setPostFlashStage('complete'),
        onLog: log.raw,
      })
      log.status(copy('flashSuccess'))
      trackAnalyticsEvent('Flashing', 'Completed', analyticsSource)
      clearMinerSession()
      setStatus({ stage: 'complete', message: copy('flashSuccess'), progress: 100 })
      if (diagnostics) appendLog(`[PERF] End-to-end time from Start Flashing: ${((performance.now() - runStarted) / 1000).toFixed(3)} s.`)
    } catch (error) {
      if (diagnostics) appendLog(`[PERF] Failed after ${((performance.now() - runStarted) / 1000).toFixed(3)} s in ${flashPhase} phase.`)
      if (error instanceof Error) log.raw(error.message)
      const stage = error instanceof BootloaderConnectionError ? error.stage : false
      trackAnalyticsEvent('Flashing', 'Failed', `verified:${stage || flashPhase}`)
      setBootloaderRecovery(stage)
      const message = stage ? connectionMessage(stage, image) : copy('flashFailed')
      log.status(message)
      setStatus({ stage: 'error', message, progress: 0 })
    } finally {
      operationRef.current = 'idle'
    }
  }

  async function chooseCustomFirmware(file?: File) {
    if (isBusy || operationRef.current !== 'idle') return
    const selection = ++customSelectionRef.current
    setCustomFirmware(null)
    setCustomFirmwareError('')
    setActiveFlashSource(null)
    setBootloaderRecovery(false)
    setPostFlashStage(null)
    setStatus(initialStatus)
    if (!file) return
    try {
      if (!file.name.toLowerCase().endsWith('.bin')) throw new Error(copy('customFileTypeError'))
      // Reject before allocating a potentially multi-gigabyte local file.
      if (file.size > MAX_CUSTOM_FIRMWARE_SIZE) throw new Error(copy('customTooLargeError'))
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes.length === 0) throw new Error(copy('customEmptyError'))
      if (bytes.length > MAX_CUSTOM_FIRMWARE_SIZE) throw new Error(copy('customTooLargeError'))
      try {
        validateCustomFirmware(bytes)
      } catch {
        throw new Error(copy('customHeaderError'))
      }
      const digest = await sha256(bytes)
      if (selection !== customSelectionRef.current) return
      setCustomFirmware({ name: file.name, bytes, digest })
    } catch (error) {
      if (selection !== customSelectionRef.current) return
      setCustomFirmwareError(error instanceof Error ? error.message : copy('customInvalid'))
    }
  }

  async function startCustomFlash() {
    const analyticsSource = 'custom'
    if (!serialAvailable || !minerPort || !customFirmware || isBusy || status.stage === 'complete') return
    if (operationRef.current !== 'idle') return
    operationRef.current = 'custom'
    trackAnalyticsEvent('Flashing', 'Started', 'custom')
    setActiveFlashSource('custom')
    setLogs([])
    setBootloaderRecovery(false)
    setPostFlashStage(null)
    const diagnostics = isDiagnosticOrigin(window.location.origin)
    const runStarted = performance.now()
    const appendLog = (line: string) => setLogs((current) => diagnostics ? [...current, line] : [...current.slice(-79), line])
    const log = createFlashLog(diagnostics, appendLog)
    try {
      await flashFirmware(minerPort, customFirmware.bytes, false, {
        expectedChip: 'ESP32-S3',
        probeBeforeReset: bootloaderRecovery === 'sync',
        performanceDiagnostics: diagnostics,
        onConnecting: () => {
          log.status(copy('connectingDevice'))
          setStatus({ stage: 'connecting', message: copy('connectingDevice'), progress: 15, indeterminate: true })
        },
        onOperation: (operation) => {
          trackAnalyticsEvent('FlashingStage', operation, analyticsSource)
          log.status(copy(flashOperationKey(operation)))
          showFlashOperation(operation)
        },
        onProgress: (progress) => {
          log.progress(copy('flashWriting'), progress)
          showWriteProgress(progress)
        },
        onWrittenAndVerified: () => {
          trackAnalyticsEvent('FlashingStage', 'Verified', analyticsSource)
          log.status(copy('firmwareWrittenVerified'))
          setPostFlashStage('written')
          setStatus({ stage: 'flashing', message: copy('firmwareWrittenVerified'), progress: POST_FLASH_PROGRESS.verified, indeterminate: true })
        },
        onRestarting: () => {
          trackAnalyticsEvent('FlashingStage', 'Restarting', analyticsSource)
          log.status(copy('restartingDevice'))
          setPostFlashStage('restarting')
          setStatus({ stage: 'flashing', message: copy('restartingDevice'), progress: POST_FLASH_PROGRESS.restarting, indeterminate: true })
        },
        onDisconnected: () => {
          trackAnalyticsEvent('FlashingStage', 'Disconnected', analyticsSource)
          log.status(copy('usbDisconnectDetected'))
          setPostFlashStage('disconnected')
          setStatus({ stage: 'flashing', message: copy('usbDisconnectDetected'), progress: POST_FLASH_PROGRESS.disconnected, indeterminate: true })
        },
        onRestartComplete: () => setPostFlashStage('complete'),
        onLog: log.raw,
      })
      log.status(copy('flashSuccess'))
      trackAnalyticsEvent('Flashing', 'Completed', analyticsSource)
      clearMinerSession()
      setStatus({ stage: 'complete', message: copy('flashSuccess'), progress: 100 })
      if (diagnostics) appendLog(`[PERF] End-to-end time from Start Flashing: ${((performance.now() - runStarted) / 1000).toFixed(3)} s.`)
    } catch (error) {
      if (diagnostics) appendLog(`[PERF] Failed after ${((performance.now() - runStarted) / 1000).toFixed(3)} s during installation.`)
      if (error instanceof Error) log.raw(error.message)
      const stage = error instanceof BootloaderConnectionError ? error.stage : false
      trackAnalyticsEvent('Flashing', 'Failed', `custom:${stage || 'installation'}`)
      setBootloaderRecovery(stage)
      const message = stage ? connectionMessage(stage) : copy('flashFailed')
      log.status(message)
      setStatus({ stage: 'error', message, progress: 0 })
    } finally {
      operationRef.current = 'idle'
    }
  }

  function handleToolKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (isBusy || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const tools: FlasherTool[] = additionalTool ? ['verified', 'custom', 'additional'] : ['verified', 'custom']
    const index = tools.indexOf(activeTool)
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    const next = event.key === 'Home' ? tools[0] : event.key === 'End' ? tools[tools.length - 1]
      : tools[(index + direction + tools.length) % tools.length]
    selectTool(next)
    document.getElementById(`tool-tab-${next}`)?.focus()
  }

  function renderPostFlashVerification() {
    if (!postFlashStage) return null
    const completedSteps = postFlashStage === 'written' ? 1 : postFlashStage === 'restarting' ? 1 : postFlashStage === 'disconnected' ? 3 : 4
    return (
      <ol className="post-flash-verification" aria-label={copy('postFlashVerification')}>
        {postFlashStages.map((step, index) => {
          const complete = index < completedSteps
          const active = !complete && index === completedSteps
          return (
            <li className={complete ? 'complete' : active ? 'active' : ''} key={step}>
              <span aria-hidden="true">{complete ? <CheckCircle2 size={17} /> : active ? <RefreshCw className="spin" size={16} /> : index + 1}</span>
              <strong>{copy(`postFlash${step[0].toUpperCase()}${step.slice(1)}`)}</strong>
            </li>
          )
        })}
      </ol>
    )
  }

  function openIssueReport() {
    issueReportRef.current?.open()
  }

  return (
    <div className="site-shell">
      <header className="topbar">
        <a data-analytics="store-home" className="brand" href="https://www.solosatoshi.com" target="_blank" rel="noopener noreferrer" aria-label={copy('homeNewTab')}>
          <img className="brand-logo" src={`${import.meta.env.BASE_URL}solo-satoshi-logo.webp`} alt="" width="34" height="34" />
          <span className="brand-name" translate="no">SOLO SATOSHI<sup aria-hidden="true">®</sup></span>
        </a>
        <nav className="desktop-nav" aria-label={copy('pageNavigation')}>
          <div className="shop-menu" ref={shopMenuRef}>
            <button data-analytics="shop-menu" className="shop-hardware-link" type="button" aria-expanded={shopMenuOpen} aria-controls="desktop-shop-menu" onClick={() => setShopMenuOpen((open) => !open)}>
              {copy('navShop')} <ChevronDown size={15} />
            </button>
            {shopMenuOpen && <div className="shop-menu-panel" id="desktop-shop-menu">
              {shopLinks.map((link) => <a data-analytics={`shop-${link.copyKey}`} key={link.copyKey} href={link.href} target="_blank" rel="noopener noreferrer" onClick={() => {
                setShopMenuOpen(false)
              }}>{copy(link.copyKey)} <ExternalLink size={14} /></a>)}
            </div>}
          </div>
          <a data-analytics="guide" href={`${siteContentBase}guides/`}>{copy('navGuide')}</a>
          <button data-analytics="report-issue-header" className="report-issue-link" type="button" onClick={openIssueReport}>{copy('reportIssue')}</button>
          <LanguageSelector />
        </nav>
        <div className="mobile-nav" ref={mobileNavRef}>
          <button data-analytics="mobile-menu"
            className="mobile-menu-toggle"
            type="button"
            aria-label={copy('pageNavigation')}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileMenuOpen((open) => {
              if (open) setShopMenuOpen(false)
              return !open
            })}
          >
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          {mobileMenuOpen && <nav className="mobile-menu-panel" id="mobile-navigation" aria-label={copy('pageNavigation')}>
            <div className="mobile-shop-menu">
              <button data-analytics="shop-menu" className="shop-hardware-link" type="button" aria-expanded={shopMenuOpen} aria-controls="mobile-shop-links" onClick={() => setShopMenuOpen((open) => !open)}>
                {copy('navShop')} <ChevronDown size={15} />
              </button>
              {shopMenuOpen && <div className="mobile-shop-links" id="mobile-shop-links">
                {shopLinks.map((link) => <a data-analytics={`shop-${link.copyKey}`} key={link.copyKey} href={link.href} target="_blank" rel="noopener noreferrer" onClick={() => {
                  setShopMenuOpen(false)
                  setMobileMenuOpen(false)
                }}>{copy(link.copyKey)} <ExternalLink size={14} /></a>)}
              </div>}
            </div>
            <a data-analytics="guide" href={`${siteContentBase}guides/`} onClick={() => setMobileMenuOpen(false)}>{copy('navGuide')}</a>
            <button data-analytics="report-issue-header" className="report-issue-link" type="button" onClick={() => {
              setMobileMenuOpen(false)
              openIssueReport()
            }}>{copy('reportIssue')}</button>
            <LanguageSelector onLanguageChange={() => setMobileMenuOpen(false)} />
          </nav>}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <h1><span className="headline-line">{copy('heroLineOne')}</span>{' '}<span className="headline-line"><span>{copy('heroWith')} </span><br className="headline-browser-break" aria-hidden="true" /><span className="headline-accent">{copy('heroVerified')}</span></span></h1>
            <p className="hero-summary">{copy('heroSummary')}{additionalTool && <> {copy('nanoSupportText')}</>}</p>
          </div>

          <HeroBolt />
        </section>

        <section className="installer" id="installer" aria-labelledby="installer-title">
          <div className="installer-heading">
            <div>
              <p className="section-label">{copy('installerLabel')}</p>
              <h2 id="installer-title">{copy('installerTitle')}</h2>
            </div>
            <div className="verified-mark">
              {localMode ? <FileUp size={17} /> : <ShieldCheck size={17} />}
              <span>{localMode ? copy('customLocalBadge') : activeTool === 'verified' && communityBoard ? 'SHA-256' : copy('verifiedFiles')}</span>
            </div>
          </div>

          {!serialAvailable ? (
            <section className="compatibility-panel" role="alert" aria-labelledby="compatibility-title">
              <div className="compatibility-icon"><CircleAlert size={22} /></div>
              <div className="compatibility-copy">
                <h3 id="compatibility-title">{t(`errors.${mobileDevice ? 'mobileCompatibility' : 'browserCompatibility'}.title`)}</h3>
                <p>{t(`errors.${mobileDevice ? 'mobileCompatibility' : 'browserCompatibility'}.description`)}</p>
                {!mobileDevice && <BrowserLinks />}
              </div>
            </section>
          ) : (<>
          <div onKeyDown={handleToolKeyDown} className="tool-tabs" role="tablist" aria-label={copy('toolNavigation')}>
            <button id="tool-tab-verified" aria-controls="tool-panel-verified" tabIndex={activeTool === 'verified' ? 0 : -1} data-analytics="tool-verified" type="button" role="tab" aria-selected={activeTool === 'verified'} className={activeTool === 'verified' ? 'active' : ''} disabled={isBusy} onClick={() => selectTool('verified')}><ShieldCheck size={17} />{copy('verifiedTab')}</button>
            <button id="tool-tab-custom" aria-controls="tool-panel-custom" tabIndex={activeTool === 'custom' ? 0 : -1} data-analytics="tool-advanced" type="button" role="tab" aria-selected={activeTool === 'custom'} className={activeTool === 'custom' ? 'active' : ''} disabled={isBusy} onClick={() => selectTool('custom')}><FileUp size={17} />{copy('advancedTab')}</button>
            {additionalTool && <button id="tool-tab-additional" data-analytics="tool-additional" aria-controls="tool-panel-additional" tabIndex={activeTool === 'additional' ? 0 : -1} type="button" role="tab" aria-selected={activeTool === 'additional'} className={activeTool === 'additional' ? 'active' : ''} disabled={isBusy} onClick={() => selectTool('additional')}><additionalTool.Icon />{additionalTool.label}</button>}
          </div>

          {activeTool === 'verified' ? <div id="tool-panel-verified" aria-labelledby="tool-tab-verified" className="installer-layout" role="tabpanel">
            <aside className="process-rail" aria-label={copy('processLabel')}>
              <ol>
                <li className={minerPort ? 'complete' : 'active'} aria-current={!minerPort ? 'step' : undefined}><span>1</span><div><strong>{copy('stepsConnect')}</strong><small>{copy('stepsConnectNote')}</small></div></li>
                <li className={!minerPort ? 'locked' : familyConfirmed ? 'complete' : 'active'} aria-current={minerPort && !familyConfirmed ? 'step' : undefined}><span>2</span><div><strong>{copy('stepsFamily')}</strong><small>{copy('stepsFamilyNote')}</small></div></li>
                <li className={!familyConfirmed ? 'locked' : channelConfirmed ? 'complete' : 'active'} aria-current={familyConfirmed && !channelConfirmed ? 'step' : undefined}><span>3</span><div><strong>{copy('stepsChannel')}</strong><small>{copy('stepsChannelNote')}</small></div></li>
                {!skipModelSelection && <li className={!channelConfirmed ? 'locked' : selectedModel ? 'complete' : 'active'} aria-current={channelConfirmed && !selectedModel ? 'step' : undefined}><span>4</span><div><strong>{copy('stepsModel')}</strong><small>{copy('stepsModelNote')}</small></div></li>}
                <li className={!selectedModel ? 'locked' : activeBoard ? 'complete' : 'active'} aria-current={selectedModel && !activeBoard ? 'step' : undefined}><span>{skipModelSelection ? 4 : 5}</span><div><strong>{copy('stepsBoard')}</strong><small>{copy('stepsBoardNote')}</small></div></li>
                <li className={!activeBoard ? 'locked' : selected ? 'complete' : 'active'} aria-current={activeBoard && !selected ? 'step' : undefined}><span>{skipModelSelection ? 5 : 6}</span><div><strong>{copy('stepsVersion')}</strong><small>{copy('stepsVersionNote')}</small></div></li>
                <li className={!selected ? 'locked' : settingsAdvanced || status.stage !== 'idle' ? 'complete' : 'active'} aria-current={selected && !settingsAdvanced && status.stage === 'idle' ? 'step' : undefined}><span>{skipModelSelection ? 6 : 7}</span><div><strong>{copy('stepsSettings')}</strong><small>{copy('stepsSettingsNote')}</small></div></li>
                <li className={!selected || (!settingsAdvanced && status.stage === 'idle') ? 'locked' : 'active'} aria-current={selected && (settingsAdvanced || status.stage !== 'idle') ? 'step' : undefined}><span>{skipModelSelection ? 7 : 8}</span><div><strong>{copy('stepsInstall')}</strong><small>{copy('stepsInstallNote')}</small></div></li>
              </ol>
            </aside>

            <div className="flasher-panel">
              <section className="flow-stage connect-stage" aria-label={copy('connectLabel')}>
                <button data-analytics={minerPort ? 'verified-disconnect' : 'verified-connect'} ref={connectButtonRef} className={`connect-button ${minerPort ? 'connected' : ''}`} type="button" disabled={!serialAvailable || isBusy} onClick={() => void connectMiner('official')}>
                  {minerPort ? <CheckCircle2 size={18} /> : <Usb size={18} />}
                  {minerPort ? t('hero.disconnect') : t('hero.connect')}
                </button>
                <p className="stage-note">{copy('connectNote')}</p>
              </section>

              <section className={`flow-stage family-stage ${!minerPort ? 'locked' : ''}`} aria-label={copy('familyLabel')} aria-disabled={!minerPort}>
                {manifestError ? (
                  <div className="browser-warning"><CircleAlert size={20} /><div><strong>{copy('firmwareUnavailable')}</strong><span>{copy('manifestLoadFailed')}</span></div></div>
                ) : (
                  <fieldset className="field-group">
                    <legend>{copy('stepsFamily')}</legend>
                    <div className="family-tabs">
                      {(Object.keys(familyLabels) as FirmwareFamily[]).map((key) => (
                        <button data-analytics={`family-${key}`} type="button" className={`${familyConfirmed && family === key ? 'active' : ''} family-${key}`} aria-pressed={familyConfirmed && family === key} onClick={() => { const hasPrerelease = manifest?.sources.some((item) => item.family === key && item.channel === 'beta') ?? true; setFamily(key); setFamilyConfirmed(true); setChannel('stable'); setChannelConfirmed(!hasPrerelease); setSelectedModel(''); setSelectedReleaseTag(''); setSelectedBoard(''); setKeepSettings(false); setSettingsAdvanced(false); setBootloaderRecovery(false); setStatus(initialStatus); }} disabled={!minerPort || isBusy} key={key}>
                          <img className="family-wordmark" src={`${import.meta.env.BASE_URL}device-logos/${key}-wordmark.webp`} alt={familyLabels[key]} width="720" height="220" decoding="async" />
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
              </section>

              <section className={`flow-stage channel-stage ${!familyConfirmed ? 'locked' : ''}`} aria-label={copy('channelLabel')} aria-disabled={!familyConfirmed}>
                  <fieldset className="field-group">
                    <legend>{copy('stepsChannel')}</legend>
                    <div className="channel-tabs">
                      <button data-analytics="channel-stable" type="button" className={channelConfirmed && channel === 'stable' ? 'active' : ''} aria-pressed={channelConfirmed && channel === 'stable'} onClick={() => { setChannel('stable'); setChannelConfirmed(true); setSelectedModel(''); setSelectedReleaseTag(''); setSelectedBoard(''); setKeepSettings(false); setSettingsAdvanced(false); setBootloaderRecovery(false); setStatus(initialStatus); }} disabled={!familyConfirmed || isBusy}>{copy('latestReleases')} <small>{copy('recommended')}</small></button>
                      {betaAvailable ? <button data-analytics="channel-beta" type="button" className={channelConfirmed && channel === 'beta' ? 'active beta' : 'beta'} aria-pressed={channelConfirmed && channel === 'beta'} onClick={() => { setChannel('beta'); setChannelConfirmed(true); setSelectedModel(''); setSelectedReleaseTag(''); setSelectedBoard(''); setKeepSettings(false); setSettingsAdvanced(false); setBootloaderRecovery(false); setStatus(initialStatus); }} disabled={!familyConfirmed || isBusy}>{copy('prereleases')} <small>{copy('betaReleases')}</small></button> : <button data-analytics="channel-unavailable" type="button" className="unavailable" disabled>{copy('noPrereleases')}</button>}
                    </div>
                  </fieldset>
                  {channel === 'beta' && <div className="beta-warning"><CircleAlert size={20} /><div><strong>{copy('prereleaseTitle')}</strong><span>{copy('prereleaseWarning')}</span></div></div>}
              </section>

              {!skipModelSelection && <section className={`flow-stage model-stage ${!channelConfirmed ? 'locked' : ''}`} aria-label={copy('modelLabel')} aria-disabled={!channelConfirmed}>
                    <div className="field-group">
                      <label htmlFor="model">{copy('stepsModel')}</label>
                      <select data-analytics="model" id="model" value={selectedModel} onChange={(event) => {
                        const model = event.target.value
                        setSelectedModel(model)
                        setSelectedBoard(family !== 'bitaxe' ? modelImages.find((image) => image.model === model)?.board ?? '' : '')
                        setSelectedReleaseTag('')
                        setKeepSettings(false)
                        setSettingsAdvanced(false)
                        setBootloaderRecovery(false)
                        setStatus(initialStatus)
                      }} disabled={!manifest || !channelConfirmed || isBusy}>
                        <option value="" disabled>{t('hero.selectDevice')}</option>
                        {modelOptions.map((image) => <option value={image.model} key={image.model}>{displayModelName(family, image.model)}</option>)}
                      </select>
                      {isTouchDisplay && <div className="screen-only-warning"><CircleAlert size={19} /><div><strong>{copy('touchScreenOnlyTitle')}</strong><span>{copy('touchScreenOnlyWarning')}</span></div></div>}
                    </div>
              </section>}

              <section className={`flow-stage board-stage ${!selectedModel ? 'locked' : ''}`} aria-label={copy('boardLabel')} aria-disabled={!selectedModel}>
                    {family === 'bitaxe' ? (
                      <div className="field-group">
                        <label htmlFor="board">{copy('boardVersion')}</label>
                        <select data-analytics="board" id="board" value={selectedBoard} onChange={(event) => { setSelectedBoard(event.target.value); setSelectedReleaseTag(''); setKeepSettings(false); setSettingsAdvanced(false); setBootloaderRecovery(false); setStatus(initialStatus); }} disabled={!selectedModel || isBusy}>
                          <option value="" disabled>{t('hero.selectBoard')}</option>
                          {boardOptions.map((image) => <option value={image.board} key={image.board}>{image.board === TOUCH_BOARD ? copy('touchBoardVersion') : image.board}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div className={`firmware-detail ${!selectedModel ? 'disabled' : ''}`}><span>{copy('boardMatch')}</span><strong>{selectedBoard || copy('selectModelFirst')}</strong><small>{copy('boardAuto')}</small></div>
                    )}
              </section>

              <section className={`flow-stage version-stage ${!activeBoard ? 'locked' : ''}`} aria-label={copy('versionLabel')} aria-disabled={!activeBoard}>
                    {channel === 'stable' ? (
                      <div className="field-group">
                        <label htmlFor="version">{copy('stepsVersion')}</label>
                        <select data-analytics="firmware" id="version" value={selectedReleaseTag} onChange={(event) => { setSelectedReleaseTag(event.target.value); setKeepSettings(false); setSettingsAdvanced(false); setBootloaderRecovery(false); setStatus(initialStatus); }} disabled={!activeBoard || isBusy}>
                          <option value="" disabled>{t('hero.selectFirmware')}</option>
                          {communityBoard ? (
                            <option value={naja1202.releaseTag}>{naja1202.releaseTag}</option>
                          ) : releaseSources.map((item, index) => <option value={item.releaseTag} key={item.releaseTag}>{item.releaseTag}{index === 0 ? `  •  ${copy('latest')}` : ''}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div className={`firmware-detail ${!activeBoard ? 'disabled' : ''}`}><span>{copy('stepsVersion')}</span><strong>{selected?.releaseTag ?? copy('selectModel')}</strong>{selectedSource && <small>{formatDate(selectedSource.publishedAt)}</small>}</div>
                    )}
              </section>

              <section className={`flow-stage settings-stage ${!selected ? 'locked' : ''}`} aria-label={copy('settingsLabel')} aria-disabled={!selected}>
                  <label className={`settings-row ${!selected ? 'disabled' : ''}`}>
                    <span className="settings-copy"><strong>{isTouchDisplay ? copy('preserveTouchSettings') : t('hero.keepConfig')}</strong><small>{isTouchDisplay ? copy('preserveTouchSettingsNote') : copy('keepSettingsNote')}</small></span>
                    <span className="switch"><input data-analytics="preserve-settings" type="checkbox" checked={keepSettings} onChange={(event) => { setKeepSettings(event.target.checked); if (event.target.checked) setSettingsAdvanced(true); }} disabled={!selected || isBusy} /><i /></span>
                  </label>
              </section>

              <section className={`flow-stage install-stage ${!selected && status.stage !== 'complete' ? 'locked' : ''}`} aria-label={copy('installLabel')}>
                  {activeFlashSource === 'official' && status.stage !== 'idle' && (
                    <div className={`status-panel ${status.stage}`} role="status">

                      <FlashProgress status={status} copy={copy} />
                      {renderPostFlashVerification()}
                      {status.stage === 'complete' && <p>{copy(isTouchDisplay ? 'disconnectTouchAfterRestart' : 'disconnectAfterRestart')}</p>}
                    </div>
                  )}

                  <div className="flash-actions">
                    {renderPortChooser('official')}
                    <button data-analytics={showRecovery ? 'verified-retry' : 'verified-flash'} className="flash-button" type="button" disabled={!minerPort || !selected || !serialAvailable || isBusy || status.stage === 'complete'} onClick={() => selected && startFlash(selected)}><Usb size={19} /> {isBusy ? t('hero.flashing') : showRecovery ? copy('retryFlashing') : isTouchDisplay ? copy('flashTouchFirmware') : t('hero.startFlashing')} <ChevronRight size={18} /></button>
                    {status.stage === 'complete' && activeFlashSource === 'official' && <button data-analytics="flash-another-miner" className="flash-button flash-another-button" type="button" onClick={flashAnotherMiner}><RefreshCw size={18} /> {copy('flashAnotherMiner')}</button>}
                  </div>
                  {!showRecovery && <p className="button-note">{!minerPort ? copy('connectToUnlock') : !selected ? copy('completeSelections') : copy(isTouchDisplay ? 'keepTouchConnected' : 'keepConnected')}</p>}
                  {usingFallback && <p className="fallback-note">{copy('fallbackManifest')}</p>}
                  {activeFlashSource === 'official' && logs.length > 0 && <details className="logs"><summary data-analytics="update-log">{copy(isDiagnosticOrigin(window.location.origin) ? 'technicalLog' : 'updateLog')}</summary><pre>{logs.join('\n')}</pre></details>}
              </section>
            </div>
          </div> : <div id="tool-panel-verified" role="tabpanel" aria-labelledby="tool-tab-verified" hidden />}

          {activeTool === 'custom' ? <section id="tool-panel-custom" className="custom-firmware" role="tabpanel" aria-labelledby="tool-tab-custom">
            <div className="custom-firmware-copy">
              <p className="section-label">{copy('customLabel')}</p>
              <h3 id="custom-firmware-title">{copy('customTitle')}</h3>
              <p>{copy('customDescription')}</p>
              <div className="custom-warning"><CircleAlert size={19} /><span>{copy('customWarning')}</span></div>
            </div>
            <div className="custom-firmware-controls">
              <button data-analytics={minerPort ? 'advanced-disconnect' : 'advanced-connect'} ref={connectButtonRef} className={`connect-button ${minerPort ? 'connected' : ''}`} type="button" disabled={!serialAvailable || isBusy} onClick={() => void connectMiner('custom')}>
                {minerPort ? <CheckCircle2 size={18} /> : <Usb size={18} />}
                {minerPort ? t('hero.disconnect') : t('hero.connect')}
              </button>
              <p className="stage-note">{copy('connectNote')}</p>
              <label className={`custom-file-button ${!minerPort || isBusy ? 'disabled' : ''}`}>
                <FileUp size={18} />
                <span>{customFirmware ? copy('customReplace') : copy('customChoose')}</span>
                <input data-analytics="custom-file-choose" type="file" accept=".bin,application/octet-stream" disabled={!minerPort || isBusy} onChange={(event) => { void chooseCustomFirmware(event.target.files?.[0]); event.target.value = '' }} />
              </label>
              {customFirmware && (
                <div className="custom-file-details">
                  <strong>{customFirmware.name}</strong>
                  <span>{(customFirmware.bytes.length / 1024 / 1024).toFixed(2)} MB</span>
                  <code>SHA-256 {customFirmware.digest}</code>
                </div>
              )}
              {customFirmwareError && <p className="custom-file-error" role="alert">{customFirmwareError}</p>}
              {activeFlashSource === 'custom' && status.stage !== 'idle' && (
                <div className={`status-panel ${status.stage}`} role="status">

                      <FlashProgress status={status} copy={copy} />
                  {renderPostFlashVerification()}
                  {status.stage === 'complete' && <p>{copy('disconnectAfterRestart')}</p>}
                </div>
              )}
              <div className="flash-actions">
                {renderPortChooser('custom')}
                <button data-analytics={showRecovery ? 'advanced-retry' : 'advanced-flash'} className="flash-button custom-flash-button" type="button" disabled={!minerPort || !customFirmware || !serialAvailable || isBusy || status.stage === 'complete'} onClick={() => void startCustomFlash()}><Usb size={19} /> {isBusy ? t('hero.flashing') : showRecovery ? copy('retryFlashing') : t('hero.startFlashing')} <ChevronRight size={18} /></button>
                {status.stage === 'complete' && activeFlashSource === 'custom' && <button data-analytics="flash-another-miner" className="flash-button flash-another-button" type="button" onClick={flashAnotherMiner}><RefreshCw size={18} /> {copy('flashAnotherMiner')}</button>}
              </div>
              <p className="button-note">{!minerPort ? copy('customConnectFirst') : copy('customLocalOnly')}</p>
              {activeFlashSource === 'custom' && logs.length > 0 && <details className="logs"><summary data-analytics="update-log">{copy(isDiagnosticOrigin(window.location.origin) ? 'technicalLog' : 'updateLog')}</summary><pre>{logs.join('\n')}</pre></details>}
            </div>
          </section> : <div id="tool-panel-custom" role="tabpanel" aria-labelledby="tool-tab-custom" hidden />}
          {additionalTool && (activeTool === 'additional'
            ? <additionalTool.Panel localOpen={additionalLocal} onLocalChange={setAdditionalLocal} onBusyChange={setAdditionalBusy} />
            : <div id="tool-panel-additional" role="tabpanel" aria-labelledby="tool-tab-additional" hidden />)}
          </>)}
          {additionalTool && activeTool === 'additional' && <additionalTool.Tutorial />}
        </section>

        <section className="preflight" id="how-it-works">
          <div className="preflight-intro">
            <p className="section-label">{copy('beforeConnecting')}</p>
            <h2>{copy('threeChecks')}</h2>
            <p>{copy('checksIntro')}</p>
          </div>
          <ol className="preflight-list">
            <li><span>1</span><div><strong>{copy('dataCable')}</strong><p>{copy('dataCableNote')}</p></div></li>
            <li><span>2</span><div><strong>{copy('matchBoard')}</strong><p>{copy('matchBoardNote')}</p></div></li>
            <li><span>3</span><div><strong>{copy('stablePower')}</strong><p>{copy('stablePowerNote')}</p></div></li>
          </ol>
        </section>

        <section className="provenance">
          <div className="provenance-icon"><ShieldCheck size={23} /></div>
          <div><p className="section-label">{copy('verifiable')}</p><h2>{copy('provenanceTitle')}</h2><p style={{ overflowWrap: 'anywhere' }}>{communityBoard ? `SHA-256 · ${naja1202.sha256}` : copy('provenanceText')}</p></div>
          <div className="source-links">{selected && <a data-analytics="selected-release" href={selected.releaseUrl} target="_blank" rel="noopener noreferrer">{communityBoard ? 'ESP-Miner #2162' : copy('viewRelease')}<ExternalLink size={14} /></a>}{sourceArchiveUrl && <a data-analytics="firmware-source-download" href={sourceArchiveUrl} target="_blank" rel="noopener noreferrer">{copy('downloadSource')}<ExternalLink size={14} /></a>}{sourceArchiveUrl && <a data-analytics="firmware-notices" href={communityBoard ? './licenses.html#naja1202' : './licenses.html#firmware'} target="_blank" rel="noopener noreferrer">Licenses<ExternalLink size={14} /></a>}</div>
        </section>

        <section className="device-support" id="supported-devices" aria-labelledby="support-title">
          <div className="support-heading"><p className="section-label">{copy('deviceSupport')}</p><h2 id="support-title">{copy('supportTitle')}</h2><p>{copy('supportText')}</p><a data-analytics="support-esp-guide" className="support-release" href={`${siteContentBase}guides/bitaxe-firmware-update/`}>{copy('espReadGuide')}</a></div>
          <div className="support-list">
            {additionalTool && <article><h3>Avalon Nano 3S</h3><div className="support-copy"><p>{copy('nanoSupportText')}</p><a data-analytics="support-nano-guide" className="support-release" href={`${siteContentBase}guides/flash-mujina-avalon-nano-3s/`}>{copy('nanoReadGuide')}</a></div></article>}
            <article><h3>Bitaxe</h3><div className="support-copy"><p>{copy('bitaxeModels')}</p>{supportedHardware.bitaxe.boards.length > 0 && <p className="support-board-list"><strong>{copy('boardVersion')}:</strong> {supportedHardware.bitaxe.boards.join(', ')}</p>}{latestStableRelease('bitaxeorg/ESP-Miner') && <a data-analytics="release-bitaxe" className="support-release" href={latestStableRelease('bitaxeorg/ESP-Miner')!.releaseUrl} target="_blank" rel="noopener noreferrer"><span>{copy('latest')}: {latestStableRelease('bitaxeorg/ESP-Miner')!.releaseTag}</span><time dateTime={latestStableRelease('bitaxeorg/ESP-Miner')!.publishedAt}>{formatDate(latestStableRelease('bitaxeorg/ESP-Miner')!.publishedAt)}</time><ExternalLink size={13} /></a>}</div></article>
            <article><h3>BitForge</h3><div className="support-copy"><p>BitForge Nano.</p>{supportedHardware.bitforge.boards.length > 0 && <p className="support-board-list"><strong>{copy('boardVersion')}:</strong> {supportedHardware.bitforge.boards.join(', ')}</p>}{latestStableRelease('WantClue/forge-os') && <a data-analytics="release-bitforge" className="support-release" href={latestStableRelease('WantClue/forge-os')!.releaseUrl} target="_blank" rel="noopener noreferrer"><span>{copy('latest')}: {latestStableRelease('WantClue/forge-os')!.releaseTag}</span><time dateTime={latestStableRelease('WantClue/forge-os')!.publishedAt}>{formatDate(latestStableRelease('WantClue/forge-os')!.publishedAt)}</time><ExternalLink size={13} /></a>}</div></article>
            <article><h3>NerdAxe</h3><div className="support-copy"><p>{copy('nerdaxeModels')}</p>{supportedHardware.nerdaxe.boards.length > 0 && <p className="support-board-list"><strong>{copy('boardVersion')}:</strong> {supportedHardware.nerdaxe.boards.join(', ')}</p>}{latestStableRelease('shufps/ESP-Miner-NerdQAxePlus') && <a data-analytics="release-nerdaxe" className="support-release" href={latestStableRelease('shufps/ESP-Miner-NerdQAxePlus')!.releaseUrl} target="_blank" rel="noopener noreferrer"><span>{copy('latest')}: {latestStableRelease('shufps/ESP-Miner-NerdQAxePlus')!.releaseTag}</span><time dateTime={latestStableRelease('shufps/ESP-Miner-NerdQAxePlus')!.publishedAt}>{formatDate(latestStableRelease('shufps/ESP-Miner-NerdQAxePlus')!.publishedAt)}</time><ExternalLink size={13} /></a>}</div></article>
            <article><h3>NerdNOS</h3><div className="support-copy"><p>NerdNOS board 100.</p>{supportedHardware.nerdnos.boards.length > 0 && <p className="support-board-list"><strong>{copy('boardVersion')}:</strong> {supportedHardware.nerdnos.boards.join(', ')}</p>}{latestStableRelease('WantClue/NerdMiner_v2') && <a data-analytics="release-nerdnos" className="support-release" href={latestStableRelease('WantClue/NerdMiner_v2')!.releaseUrl} target="_blank" rel="noopener noreferrer"><span>{copy('latest')}: {latestStableRelease('WantClue/NerdMiner_v2')!.releaseTag}</span><time dateTime={latestStableRelease('WantClue/NerdMiner_v2')!.publishedAt}>{formatDate(latestStableRelease('WantClue/NerdMiner_v2')!.publishedAt)}</time><ExternalLink size={13} /></a>}</div></article>
            <article><h3>{copy('touchSupportTitle')}</h3><div className="support-copy"><p>{copy('touchSupportText')}</p>{latestStableRelease('bitaxeorg/BAP-GT-TOUCH') && <a data-analytics="release-touch" className="support-release" href={latestStableRelease('bitaxeorg/BAP-GT-TOUCH')!.releaseUrl} target="_blank" rel="noopener noreferrer"><span>{copy('latest')}: {latestStableRelease('bitaxeorg/BAP-GT-TOUCH')!.releaseTag}</span><time dateTime={latestStableRelease('bitaxeorg/BAP-GT-TOUCH')!.publishedAt}>{formatDate(latestStableRelease('bitaxeorg/BAP-GT-TOUCH')!.publishedAt)}</time><ExternalLink size={13} /></a>}</div></article>
          </div>
        </section>

        <section className="faq" id="faq" aria-labelledby="faq-title">
          <div><p className="section-label">{copy('questions')}</p><h2 id="faq-title">{copy('faqTitle')}</h2></div>
          <div className="faq-list">
            {[4, 7, 8, 9, 10, ...(additionalTool ? [11] : []), 12, 13, 14].map((faqNumber) => (
              <details
                id={`faq-${faqNumber}`}
                open={openFaqs.includes(faqNumber)}
                onToggle={(event) => {
                  const isOpen = event.currentTarget.open
                  setOpenFaqs((current) => isOpen
                    ? current.includes(faqNumber) ? current : [...current, faqNumber]
                    : current.filter((number) => number !== faqNumber))
                }}
                key={faqNumber}
              >
                <summary data-analytics={`faq-${faqNumber}`}>{copy(`faq${faqNumber}q`)}</summary>
                <p>{copy(`faq${faqNumber}a`)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="legal-notice" aria-labelledby="legal-title">
          <div>
            <p className="section-label">{copy('policies')}</p>
            <h2 id="legal-title">{copy('legalTitle')}</h2>
          </div>
          <div className="legal-copy">
            <p>{copy('legalText')}</p>
            <nav aria-label={copy('policies')}>
              <a data-analytics="privacy-policy" href={`${siteContentBase}privacy.html`}>{copy('privacyPolicy')}</a>
              <a data-analytics="terms" href={`${siteContentBase}terms.html`}>{copy('termsService')}</a>
              <a data-analytics="licenses-source" href={`${siteContentBase}licenses.html`}>{copy('licensesSource')}</a>
            </nav>
          </div>
        </section>

      </main>

      <footer className="site-footer">
        <div className="footer-row">
          <a data-analytics="store-home" className="brand footer-brand" href="https://www.solosatoshi.com" target="_blank" rel="noopener noreferrer" aria-label={copy('homeNewTab')}><img className="brand-logo" src={`${import.meta.env.BASE_URL}solo-satoshi-logo.webp`} alt="" width="34" height="34" /><span className="brand-name" translate="no">SOLO SATOSHI<sup aria-hidden="true">®</sup></span></a>
          <span className="footer-copyright">Solo Satoshi® © {new Date().getUTCFullYear()}. {copy('rights')}</span>
          <nav className="social-links" aria-label={copy('socialLabel')}>
            {socialLinks.map(({ label, href, icon }) => (
              <a data-analytics={`social-${label}`} href={href} target="_blank" rel="me noopener noreferrer" aria-label={`${label} (${copy('opensNewTab')})`} title={label} key={label}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon.path} /></svg>
              </a>
            ))}
          </nav>
          <nav className="footer-policies" aria-label={copy('footerPolicies')}><button data-analytics="report-issue-footer" type="button" onClick={openIssueReport}>{copy('reportIssue')}</button><a data-analytics="privacy-policy" href={`${siteContentBase}privacy.html`}>{copy('privacy')}</a><a data-analytics="terms" href={`${siteContentBase}terms.html`}>{copy('terms')}</a><a data-analytics="licenses-source" href={`${siteContentBase}licenses.html`}>{copy('licenses')}</a></nav>
        </div>
      </footer>
      <AnalyticsPreferences />
      <IssueReportDialog ref={issueReportRef} />
    </div>
  )
}

export default App
