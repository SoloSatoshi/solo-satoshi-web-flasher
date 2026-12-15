/*
 * Mujina firmware installer.
 * Copyright (C) 2026 Solo Satoshi LLC
 * SPDX-License-Identifier: GPL-3.0-only
 */

import { readNanoBackup, restoreBenchBackup, saveNanoBackup, supportsWebUsb, verifyBenchDevice, verifyNanoBackupFile } from '../lib/k230'
import { inspectNanoLocalImage, type NanoLocalImage } from '../lib/nanoLocalImage'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, FileUp, Play } from 'lucide-react'
import type { K230FlashStage, KdImage } from '../lib/mujinaTypes'
import type { FlashStatus } from '../types'
import { flashNano3s, inspectK230Device, parseKdImage, requestK230Device, verifyKdImage } from '#mujina'
import { currentNanoRelease, downloadNano3sRelease, nano3sRelease, prepareNano3sImage } from '../lib/mujinaRelease'

const tutorialUrl = 'https://www.youtube.com/watch?v=GbJEdxtvyls'
const tutorialPoster = `${import.meta.env.BASE_URL}guides/flash-mujina-avalon-nano-3s/images/flash-mujina-nano-3s-video`

export function MujinaTutorial() {
  const [playing, setPlaying] = useState(false)

  return (
    <section className="nano-guide nano-tutorial" aria-labelledby="mujina-tutorial-title">
      <h3 id="mujina-tutorial-title">Watch the Mujina installation and setup</h3>
      <p>If you need to reconnect your Nano 3S to Wi-Fi after flashing, open the Avalon Family app on your phone and select the nearby miner over Bluetooth.</p>
      {playing ? (
        <iframe
          id="mujina-tutorial-player"
          className="nano-tutorial-player"
          title="How to Flash Mujina Firmware on the Avalon Nano 3S"
          src="https://www.youtube-nocookie.com/embed/GbJEdxtvyls?autoplay=1&amp;start=20"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          ref={(player) => player?.focus({ preventScroll: true })}
        />
      ) : (
        <button id="mujina-tutorial-player" className="nano-tutorial-player nano-tutorial-play" type="button" onClick={() => setPlaying(true)}>
          <img
            src={`${tutorialPoster}-768.webp`}
            srcSet={`${tutorialPoster}-768.webp 768w, ${tutorialPoster}-1280.webp 1280w`}
            sizes="(max-width: 900px) 90vw, 752px"
            width={1280}
            height={720}
            loading="lazy"
            decoding="async"
            alt=""
          />
          <span><Play aria-hidden="true" size={18} /> Play the Mujina tutorial on YouTube (3:35)</span>
        </button>
      )}
      <p className="nano-tutorial-links">
        <a href={`${tutorialUrl}&t=163s`} target="_blank" rel="noopener noreferrer">Watch Avalon Family Wi-Fi setup at 2:43</a>
        <a href={tutorialUrl} target="_blank" rel="noopener noreferrer">Watch the full video on YouTube</a>
      </p>
    </section>
  )
}

export default function MujinaTool({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const [localOpen,setLocalOpen] = useState(false)
  const [selection,setSelection] = useState<NanoLocalImage | null>(null)
  const [checking,setChecking] = useState(false)
  const [fileError,setFileError] = useState('')
  const [busy,setBusy] = useState(false)
  const restoreAvailable = window.location.origin === 'http://127.0.0.1:4183' && import.meta.env.VITE_BENCH_RESTORE === 'true'
  useEffect(() => { onBusyChange(busy || checking) }, [busy,checking,onBusyChange])
  async function chooseFile(file?: File) {
    setSelection(null)
    setFileError('')
    if (!file) return
    setChecking(true)
    try { setSelection(await inspectNanoLocalImage(file,restoreAvailable ? import.meta.env.VITE_BENCH_BACKUP_SHA256 : undefined)) }
    catch (error) { setFileError(error instanceof Error ? error.message : 'Could not read this file.') }
    finally { setChecking(false) }
  }
  return <section className="nano-guide" id="tool-panel-additional" role="tabpanel" aria-labelledby="tool-tab-additional">
    <div className="mujina-model-tabs" role="tablist" aria-label="Miner model">
      <button type="button" role="tab" id="mujina-model-nano3s" aria-selected="true" aria-controls="mujina-panel-nano3s">Nano 3S</button>
    </div>
    <div id="mujina-panel-nano3s" role="tabpanel" aria-labelledby="mujina-model-nano3s">
    <h3>Avalon Nano 3S</h3>
    {!localOpen && <NanoSteps operation="install" onBusyChange={setBusy} />}
    <section className="nano-recovery"><h4>Flash a local file</h4>
      <p>Install your own Nano 3S firmware image (.kdimg){restoreAvailable ? ' or restore this miner’s original factory backup (.bin)' : ''}.</p>
      <button type="button" className="connect-button" aria-expanded={localOpen} disabled={busy || checking} onClick={() => {setLocalOpen(!localOpen);setSelection(null);setFileError('')}}>{localOpen ? 'Back to the listed release' : 'Open local file installer'}</button>
      {localOpen && <div className="nano-action"><label>Select a Nano 3S file
        <input type="file" accept={restoreAvailable ? '.kdimg,.bin' : '.kdimg'} disabled={busy || checking} onChange={event => void chooseFile(event.target.files?.[0])} /></label>
        {checking && <span role="status">Checking file and partition checksums…</span>}
        {fileError && <span role="alert">{fileError}</span>}
        {selection && <><strong>{selection.kind === 'restore' ? 'Factory backup matched' : 'Custom firmware · partition checksums verified'}</strong>
          <span>{selection.file.name}</span><div className="nano-digest"><span>File SHA-256</span><code>{selection.digest}</code></div>
          <NanoSteps key={selection.digest} operation={selection.kind} selected={selection} onBusyChange={setBusy} /></>}
      </div>}
    </section>
    </div>
  </section>
}

function NanoSteps({ onBusyChange,operation,selected }: { onBusyChange: (busy: boolean) => void; operation: 'install'|'restore'|'custom'; selected?: NanoLocalImage }) {
  const { t } = useTranslation()
  const copy = (key: string) => t(`site.${key}`)
  const initialStatus: FlashStatus = { stage: 'idle', message: copy('ready'), progress: 0 }
  const [device, setDevice] = useState<USBDevice | null>(null)
  const [firmware, setFirmware] = useState<KdImage | null>(selected?.kind === 'custom' ? selected.image : null)
  const [release, setRelease] = useState(nano3sRelease)
  const activeRelease = useRef(nano3sRelease)
  const [preloadAttempt, setPreloadAttempt] = useState(0)
  const [localFile, setLocalFile] = useState<File | null>(null)
  const [downloadProgress, setDownloadProgress] = useState(0)
  const pendingOperation = useRef(false)
  const [firmwareError, setFirmwareError] = useState('')
  const [hardwareConfirmed, setHardwareConfirmed] = useState(false)
  const [status, setStatus] = useState<FlashStatus>(initialStatus)
  const [logs, setLogs] = useState<{level: 'info' | 'error'; event: string; details?: {bytes?: number; percentage?: number; stage?: K230FlashStage}}[]>([])
  const [logsCopied, setLogsCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const lastProgressLogged = useRef(-1)
  const usbPolicy = (document as Document & {featurePolicy?: {allowsFeature: (name: string) => boolean}}).featurePolicy
  const browserProblem = !window.isSecureContext ? 'Open the flasher over HTTPS or on localhost to enable USB access.'
    : !supportsWebUsb() || usbPolicy?.allowsFeature('usb') === false ? 'USB access is unavailable here. Open the flasher directly in a desktop browser with WebUSB enabled, such as Chrome or Edge.'
    : !window.crypto?.subtle ? 'This browser cannot verify firmware checksums. Use a current desktop browser.' : ''
  const webUsbAvailable = !browserProblem
  const [downloadStarted,setDownloadStarted] = useState(false)
  const [pendingCopy, setPendingCopy] = useState<Awaited<ReturnType<typeof readNanoBackup>> | null>(null)
  const [writerReady, setWriterReady] = useState(false)
  const [verifiedWriter, setVerifiedWriter] = useState(false)
  const savedNano = useRef<USBDevice | null>(null)
  const [authorize, setAuthorize] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [backupNote, setBackupNote] = useState('')
  const [backupHash, setBackupHash] = useState('')
  const benchHash = window.location.origin === 'http://127.0.0.1:4183' ? import.meta.env.VITE_BENCH_BACKUP_SHA256 : ''
  const benchEnabled = /^[a-f0-9]{64}$/.test(benchHash || '')
  const [restored,setRestored] = useState(false)
  const [repairStatus, setRepairStatus] = useState('')
  const restoreEnabled = benchEnabled && import.meta.env.VITE_BENCH_RESTORE === 'true'
  const checkpoint = useRef<Awaited<ReturnType<typeof readNanoBackup>> | null>(null)
  const [factoryFile,setFactoryFile] = useState<File | null>(null)
  async function restoreStock() {
    if (!restoreEnabled || !factoryFile || !checkpoint.current || pendingOperation.current || isBusy) return
    pendingOperation.current = true
    setBackingUp(true)
    try {
      record('info', 'restore.started')
      await restoreBenchBackup(factoryFile,checkpoint.current,setRepairStatus)
      record('info', 'restore.completed')
      setRestored(true)
      checkpoint.current = null
    } catch (error) {
      record('error', 'restore.failed')
      checkpoint.current = null
      setBackupHash('')
      setFactoryFile(null)
      setAuthorize(true)
      setRepairStatus((error instanceof Error ? error.message : 'Restore interrupted.') + ' Read and save the current device state before retrying.')
    } finally { pendingOperation.current = false; setBackingUp(false) }
  }

  const isBusy = backingUp || ['connecting', 'downloading', 'flashing'].includes(status.stage)

  useEffect(() => {
    if (!webUsbAvailable) return
    function disconnected(event: USBConnectionEvent) {
      if (savedNano.current === event.device) savedNano.current = null
      if (device !== event.device || pendingOperation.current) return
      setDevice(null)
      setWriterReady(false)
      setVerifiedWriter(false)
    }
    navigator.usb.addEventListener('disconnect', disconnected)
    return () => navigator.usb.removeEventListener('disconnect', disconnected)
  }, [device, webUsbAvailable])

  useEffect(() => {
    onBusyChange(isBusy)
    return () => onBusyChange(false)
  }, [isBusy, onBusyChange])

  const record = (level: 'info' | 'error', event: string, details?: {bytes?: number; percentage?: number; stage?: K230FlashStage}) => {
    setLogs((current) => [...current.slice(-399), { level, event, details }])
  }

  useEffect(() => {
    if (!webUsbAvailable || operation !== 'install') return
    const controller = new AbortController()
    const { signal } = controller
    setFirmware(null)
    setHardwareConfirmed(false)
    setFirmwareError('')
    setDownloadProgress(0)

    async function prepareFirmware() {
      try {
        const selectedRelease = localFile ? activeRelease.current : await currentNanoRelease(signal)
        if (signal.aborted) return
        activeRelease.current = selectedRelease
        setRelease(selectedRelease)
        const file = localFile ?? await downloadNano3sRelease(signal, setDownloadProgress, selectedRelease)
        const prepared = await prepareNano3sImage(file, selectedRelease)
        if (signal.aborted) return
        const image = await parseKdImage(prepared.file)
        if (!image.chipInfo.toLowerCase().includes('k230') || !image.boardInfo.toLowerCase().includes('nano3')) {
          throw new Error('The KDIMG metadata does not identify an Avalon Nano 3S K230 image.')
        }
        await verifyKdImage(image, () => {})
        if (signal.aborted) return
        setFirmware(image)
      } catch (error) {
        if (signal.aborted) return
        record('error', 'firmware.verification_failed')
        setFirmwareError(error instanceof Error ? error.message : 'Firmware verification failed.')
      }
    }

    void prepareFirmware()
    return () => controller.abort()
  }, [localFile, preloadAttempt, webUsbAvailable, operation])

  async function connectAndRead() {
    if (pendingOperation.current || isBusy || pendingCopy || backupHash || (operation !== 'restore' && !firmware)) return
    pendingOperation.current = true
    setBackingUp(true)
    setHardwareConfirmed(false)
    setStatus(initialStatus)
    setBackupNote(authorize ? 'Select USB download gadget in Chrome.' : 'Select K230 USB Boot Device in Chrome.')
    try {
      const selected = await requestK230Device()
      const devices = (await navigator.usb.getDevices()).filter(d => d.vendorId === selected.vendorId && d.productId === selected.productId)
      if (devices.length !== 1 || devices[0] !== selected) throw new Error('Connect only one Nano 3S.')
      const mode = await inspectK230Device(selected)
      if (mode === 'uboot' && !authorize) throw new Error('The previous reader is still running. Restart in USB mode to load the new reader.')
      setDevice(selected)
      setBackupNote('Checking storage…')
      const result = await readNanoBackup(selected,setBackupNote)
      setDevice(result.device)
      setPendingCopy(result)
      setAuthorize(false)
      setBackupNote('Both reads match. Save the copy before leaving this page.')
      record('info','backup.read_verified',{bytes: result.capacity})
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        setBackupNote('Selection canceled. Try again when ready.')
        return
      }
      const reconnect = error instanceof Error && error.name === 'K230ReconnectionError'
      setAuthorize(reconnect)
      const message = reconnect ? 'Keep the miner plugged in. Choose USB download gadget in Chrome to continue.' :
        (error instanceof Error ? error.message : 'Check the USB connection.')
      setBackupNote(message)
      record(reconnect ? 'info' : 'error', reconnect ? 'backup.permission_needed' : 'backup.read_failed')
    } finally {
      pendingOperation.current = false
      setBackingUp(false)
    }
  }

  async function saveBackup(downloaded?: File) {
    if (!pendingCopy || isBusy || pendingOperation.current) return
    const picker = window as unknown as {showSaveFilePicker?: (options: {suggestedName:string}) => Promise<FileSystemFileHandle>}
    const suggestedName = 'Nano3S-' + new Date().toISOString().replace(/[:.]/g,'-') + '.bin'
    if (!downloaded && typeof picker.showSaveFilePicker !== 'function') {
      const url = URL.createObjectURL(pendingCopy.data)
      const link = document.createElement('a')
      link.href = url
      link.download = suggestedName
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url),60000)
      setDownloadStarted(true)
      setBackupNote('When the download finishes, select the saved file to verify it.')
      return
    }
    pendingOperation.current = true
    setBackingUp(true)
    try {
      setBackupNote('Checking the saved backup…')
      const result = downloaded ? await verifyNanoBackupFile(downloaded,pendingCopy.capacity,pendingCopy.digest)
        : await saveNanoBackup(pendingCopy,await picker.showSaveFilePicker!({suggestedName}))
      if (restoreEnabled) checkpoint.current = pendingCopy
      savedNano.current = pendingCopy.device
      setDevice(null)
      setBackupHash(result.digest)
      setPendingCopy(null)
      setBackupNote(result.name + ' verified against both device reads.')
      record('info','backup.file_verified',{bytes:result.capacity})
    } catch (error) {
      record(error instanceof DOMException && error.name === 'AbortError' ? 'info' : 'error', error instanceof DOMException && error.name === 'AbortError' ? 'backup.save_canceled' : 'backup.save_failed')
      setBackupNote(error instanceof DOMException && error.name === 'AbortError'
        ? 'Save canceled. Your copy is ready to save again.'
        : (error instanceof Error ? error.message : 'Save failed.') + ' Try saving to a new file.')
    } finally {
      pendingOperation.current = false
      setBackingUp(false)
    }
  }

  function stageMessage(stage: K230FlashStage) {
    const messages: Record<K230FlashStage, string> = {
      loading: 'mujinaLoadingTool',
      'starting-loader': 'mujinaStartingLoader',
      'waiting-loader': 'mujinaWaitingLoader',
      probing: 'mujinaProbingStorage',
      flashing: 'mujinaWritingFirmware',
      restarting: 'restartingDevice',
    }
    return copy(messages[stage])
  }

  async function prepareWriter() {
    if (!backupHash || pendingOperation.current || !hardwareConfirmed) return
    pendingOperation.current = true
    setStatus({stage:'connecting',message:'Checking the Nano connection…',progress:0})
    try {
      const selected = savedNano.current ?? await requestK230Device()
      const mode = await inspectK230Device(selected)
      if (mode !== 'uboot') throw new Error('Reconnect the Nano used to create this backup and read its storage again.')
      setStatus({stage:'connecting',message:'Matching connected Nano storage against your saved backup…',progress:0})
      await verifyBenchDevice(selected, backupHash)
      setVerifiedWriter(true)
      setDevice(selected)
      setWriterReady(true)
      setStatus(initialStatus)
    } catch (err) {
      record('error', 'device.verification_failed')
      savedNano.current = null
      setStatus({stage:'error',message:err instanceof DOMException && err.name === 'NotFoundError'
        ? 'Leave the cable connected. If the Nano is missing from the list, hold its recessed button while powering it on, then try again.'
        : err instanceof Error ? err.message : 'Could not connect.',progress:0})
    } finally {
      pendingOperation.current = false
    }
  }

  async function startFlash() {
    if (!writerReady || !backupHash || !device || !hardwareConfirmed || !firmware || pendingOperation.current) return
    pendingOperation.current = true
    setStatus({ stage: 'flashing', message: copy('mujinaLoadingTool'), progress: 0 })
    record('info', 'flash.started', { bytes: firmware.file.size })
    lastProgressLogged.current = -1
    try {
      await flashNano3s(device, firmware, {
        onStage: (stage) => {
          setStatus({ stage: stage === 'loading' ? 'downloading' : 'flashing', message: stageMessage(stage), progress: stage === 'restarting' ? 100 : 0 })
          record('info', 'flash.stage', { stage })
        },
        onProgress: (progress) => {
          setStatus((current) => ({ ...current, progress }))
          const checkpoint = Math.floor(progress / 5) * 5
          if (checkpoint !== lastProgressLogged.current) {
            lastProgressLogged.current = checkpoint
            record('info', 'flash.progress', { percentage: progress })
          }
        },
        onLog: () => {},
      }, verifiedWriter)
      setDevice(null)
      record('info', 'flash.completed')
      setStatus({ stage: 'complete', message: operation === 'custom' ? 'Custom firmware written and verified.' : copy('mujinaFlashSuccess'), progress: 100 })
    } catch (error) {
      record('error', 'flash.failed')
      const needsReconnect = error instanceof Error && error.name === 'K230ReconnectionError'
      if (needsReconnect) {
        setDevice(null)
      }
      setStatus({ stage: 'error', message: copy(needsReconnect ? 'mujinaReconnect' : 'mujinaFlashFailed'), progress: 0 })
    } finally {
      setHardwareConfirmed(false)
      pendingOperation.current = false
    }
  }

  function troubleshootingReport() {
    return JSON.stringify({
      report: 'Solo Satoshi Nano 3S troubleshooting log',
      operation,
      stage: status.stage,
      entries: logs,
    }, null, 2)
  }

  async function copyLogs() {
    try {
      await navigator.clipboard.writeText(troubleshootingReport())
      setCopyFailed(false)
      setLogsCopied(true)
      window.setTimeout(() => setLogsCopied(false), 2_500)
    } catch {
      setCopyFailed(true)
    }
  }

  function downloadLogs() {
    const url = URL.createObjectURL(new Blob([troubleshootingReport()], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'nano-3s-troubleshooting.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  const installing = operation !== 'restore'
  const custom = operation === 'custom'
  const steps = installing
    ? ['Connect the Nano', 'Save your backup', 'Review Canaan’s warranty', 'Verify the connected Nano', custom ? 'Install custom firmware' : 'Install IxTech Mujina']
    : ['Connect the Nano', 'Save your backup', 'Review the factory backup', 'Restore stock firmware']
  const checks = installing
    ? [Boolean(pendingCopy || backupHash), Boolean(backupHash), hardwareConfirmed, Boolean(device && writerReady), status.stage === 'complete']
    : [Boolean(pendingCopy || backupHash), Boolean(backupHash), Boolean(factoryFile), restored]
  const firstPending = checks.indexOf(false)
  const finished = installing ? status.stage === 'complete' : restored
  const active = finished || firstPending === -1 ? steps.length : firstPending
  const percent = Number(backupNote.match(/(\d+)%$/)?.[1] ?? 0)

  return <div>
    <header>
      {operation === 'install' && <div className="nano-release"><strong>IxTech Mujina {release.tag}</strong>
        <span role="status">{firmware ? 'Verified release' : firmwareError || (downloadProgress === 100 ? 'Verifying firmware…' : `Loading firmware… ${downloadProgress}%`)}</span>
        <a href={release.releaseUrl} target="_blank" rel="noopener noreferrer">Release notes</a>
        <a href={release.sourceArchiveUrl} target="_blank" rel="noopener noreferrer">Project source</a>
        <a href="./licenses/Mujina-5.3.0.txt" target="_blank" rel="noopener noreferrer">Firmware licenses</a>
        <p>This image was released as Mujina {release.tag} by IxTech. IxTech now calls its fork of <a href="https://github.com/256foundation/mujina" target="_blank" rel="noopener noreferrer">Mujina</a> <a href="https://github.com/IxTechCrypto/ixtech-web-flasher" target="_blank" rel="noopener noreferrer">ixOS</a>. The Nano port builds on <a href="https://github.com/aadhi1014/nano-mujina" target="_blank" rel="noopener noreferrer">Aadhi’s Nano 3S work</a>.</p>
        <div className="nano-digest"><span>Image SHA-256</span><code>{release.imageSha256}</code></div>
        {firmwareError && <>
          <p className="custom-file-error" role="alert">{firmwareError}</p>
          <button type="button" className="connect-button" disabled={isBusy} onClick={() => {
            setLocalFile(null)
            setPreloadAttempt((attempt) => attempt + 1)
          }}>Retry firmware download</button>
          <details className="troubleshooting-logs">
            <summary>Load a firmware file instead</summary>
            <div><a href={release.downloadUrl} target="_blank" rel="noopener noreferrer">Download from GitHub</a></div>
            <label className="custom-file-button"><FileUp size={18} /><span>Choose firmware file</span>
              <input type="file" accept=".kdimg" disabled={isBusy} onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) setLocalFile(file)
              }} />
            </label>
          </details>
        </>}
      </div>}
    </header>
    {browserProblem && <p role="alert">{browserProblem}</p>}
    <ol className="nano-steps">{steps.map((title,index) => {
      const current = index === active
      const done = index < active
      return <li key={title} className={current ? 'current' : done ? 'done' : 'locked'} aria-current={current ? 'step' : undefined}>
        <div className="nano-step-heading"><span className="nano-number">{index + 1}</span><h4>{title}</h4><small>{done ? 'Complete' : current ? 'Current step' : 'Locked'}</small></div>
        {current && <div className="nano-action">
          {index === 0 && <><p>{backingUp ? 'Keep power and USB connected while the flasher reads your Nano.' : authorize ? 'Keep the cable connected. Select USB download gadget when Chrome asks.' : 'Power off the Nano. Remove the Wi-Fi dongle and connect that port to your computer with a USB-A to USB-A data cable. Hold the recessed button as you power on the Nano. In Chrome, select K230 USB Boot Device.'}</p>
            <button className="connect-button" type="button" disabled={!webUsbAvailable || isBusy || (installing && !firmware)} onClick={() => void connectAndRead()}>{backingUp ? 'Reading storage…' : authorize ? 'Allow USB reader' : 'Connect Nano 3S'}</button>
            {backingUp && /\d+%$/.test(backupNote) && <progress max="100" value={percent} aria-label="Backup read progress" />}</>}
          {index === 0 && !backingUp && webUsbAvailable && <details className="nano-usb-help">
            <summary>Need help?</summary>
            <button className="nano-tutorial-jump" type="button" onClick={() => {
              const player = document.getElementById('mujina-tutorial-player')
              player?.scrollIntoView({ block: 'center' })
              player?.focus({ preventScroll: true })
            }}>Watch the setup video</button>
            <p>Use a USB data cable and close other flashing tools.</p>
            {authorize ? <p><strong>Windows</strong> requires a WinUSB-compatible driver for the Nano.</p> : <>
              <p><strong>Windows</strong> may need a USB driver. <a href="https://zadig.akeo.ie/" target="_blank" rel="noopener noreferrer">Download Zadig for Windows</a> and open it. In the <strong>Options</strong> menu, select <strong>List All Devices</strong>.</p>
              <p>Select <strong>K230 USB Boot Device</strong> only if the USB ID matches <strong>29F1:0230</strong>. If the driver is missing, choose <strong>WinUSB</strong> and click <strong>Install Driver</strong>. Then return here and click <strong>Connect Nano 3S</strong> again.</p>
            </>}
            <p><strong>Linux</strong> users need permission to access the Nano’s USB device.</p>
          </details>}
          {index === 1 && <><p>Save a private copy before changing the miner. It can contain Wi-Fi and pool credentials.</p>
            {downloadStarted && <label>Verify downloaded backup<input type="file" accept=".bin" disabled={isBusy} onChange={event => {const file = event.target.files?.[0]; event.target.value=''; if (file) void saveBackup(file)}} /></label>}
            <button className="connect-button" type="button" disabled={isBusy} onClick={() => void saveBackup()}>{isBusy ? 'Verifying saved file…' : 'Save backup to computer'}</button></>}
        {index <= 1 && backupNote && <span role="status">{backupNote}</span>}
          {index === 2 && (installing ? <><p>Your backup is saved and verified. {custom ? 'Only install an image you built or trust. Flashing can replace firmware, calibration and settings.' : 'Installing IxTech Mujina replaces the factory firmware, calibration and settings.'}</p>
            <a href="https://support.canaan.io/en-us/knowledgebase/article/KA-01199" target="_blank" rel="noopener noreferrer">Read Canaan’s warranty terms</a>
            <label className="mujina-device-confirmation"><input type="checkbox" checked={hardwareConfirmed} disabled={isBusy} onChange={event => {setHardwareConfirmed(event.target.checked);setStatus(initialStatus)}} />
              <span>I understand that installing {custom ? 'custom firmware' : 'IxTech Mujina'} voids Canaan’s limited warranty for this Nano 3S.</span></label></> :
            <><p>Return this Nano to the factory state saved in {selected?.file.name}.</p><button type="button" className="connect-button" disabled={isBusy} onClick={() => setFactoryFile(selected?.file ?? null)}>Use this factory backup</button></>)}
          {index === 3 && installing && <><p>Keep the cable connected while the flasher checks that the Nano matches your saved backup.</p>
            <button className="connect-button" type="button" disabled={isBusy} onClick={() => void prepareWriter()}>Verify Nano for installation</button></>}
          {index === 3 && !installing && <><p>Restore {factoryFile?.name} to the connected Nano. This replaces its current firmware and settings.</p>
            <button className="flash-button" type="button" disabled={isBusy || !checkpoint.current} onClick={() => void restoreStock()}>Restore this Nano to stock</button></>}
          {index === 4 && installing && <><p>{custom && <>Selected image: {selected?.file.name}. </>}Keep power and USB connected until verification finishes.</p><button className="flash-button" type="button" disabled={isBusy || !firmware || !hardwareConfirmed} onClick={() => void startFlash()}>{custom ? 'Install custom firmware' : 'Install IxTech Mujina ' + release.tag}</button></>}
          {installing && status.stage !== 'idle' && <span role="status">{status.message}</span>}
          {installing && ['downloading','flashing'].includes(status.stage) && <progress max="100" value={status.progress} aria-label="Firmware update progress" />}
          {!installing && repairStatus && <span role="status">{repairStatus}</span>}
        </div>}
      </li>
    })}</ol>
    {finished && <div className="status-panel complete" role="status">
      <strong>{restored ? 'Factory backup restored and verified.' : 'Firmware installed and verified.'}</strong>
      <p>Power off, swap the USB cable for the Wi-Fi dongle, and power on normally.</p>
    </div>}
      {logs.length > 0 && <details className="troubleshooting-logs"><summary>Troubleshooting logs</summary><div><button type="button" onClick={() => void copyLogs()}>{logsCopied ? <Check size={16} /> : <Copy size={16} />} {logsCopied ? 'Logs copied' : 'Copy troubleshooting logs'}</button><button type="button" onClick={downloadLogs}>Download log</button>{copyFailed && <p role="status">Clipboard unavailable. Download the log or select and copy the text below.</p>}</div><pre aria-label="Current Mujina troubleshooting log">{troubleshootingReport()}</pre></details>}
  </div>
}
