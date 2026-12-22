"use client"

/**
 * Tells the server which conversations the phone UI has open. Its tabs stay
 * on this page (see `localMode` in the tab store), so the shared tab set does
 * not name them, and the server would end their idle agents a few minutes
 * after the phone locks and the page stops running.
 *
 * The list goes out as soon as it changes: a page about to be frozen gets no
 * later chance. It goes out again every minute and when the page is shown, in
 * case a report was lost or the server restarted.
 */

import { useEffect } from "react"

import { acpReportDeviceTabs } from "@/lib/api"
import { randomUUID } from "@/lib/utils"
import { useTabStore } from "@/stores/tab-store"

export const REPORT_EVERY_MS = 60_000

const CLIENT_ID_KEY = "codeg:device-tabs-client"

/** One id per browser tab, kept over a reload so the reloaded page replaces
 *  its own report instead of leaving the old one behind. */
function clientId(): string {
  try {
    const kept = sessionStorage.getItem(CLIENT_ID_KEY)
    if (kept) return kept
    const id = randomUUID()
    sessionStorage.setItem(CLIENT_ID_KEY, id)
    return id
  } catch {
    return randomUUID()
  }
}

function openConversationIds(): number[] {
  const ids = new Set<number>()
  for (const tab of useTabStore.getState().tabs) {
    if (tab.conversationId != null) ids.add(tab.conversationId)
  }
  return [...ids].sort((a, b) => a - b)
}

/** Start reporting for this page; returns the stop. */
export function startDeviceTabsReport(): () => void {
  const client = clientId()
  let last = openConversationIds()

  const report = () => {
    acpReportDeviceTabs(client, last).catch(() => {
      // The next report says the same.
    })
  }
  const onTabs = () => {
    const now = openConversationIds()
    if (now.join() === last.join()) return
    last = now
    report()
  }
  const onVisibility = () => {
    if (document.visibilityState === "visible") report()
  }

  // A reloaded page starts empty and opens its conversation a moment later;
  // saying "nothing open" in between would expose that agent to the sweep.
  if (last.length > 0) report()
  const offTabs = useTabStore.subscribe(onTabs)
  const timer = window.setInterval(report, REPORT_EVERY_MS)
  document.addEventListener("visibilitychange", onVisibility)

  return () => {
    offTabs()
    window.clearInterval(timer)
    document.removeEventListener("visibilitychange", onVisibility)
  }
}

export function DeviceTabsReport() {
  useEffect(() => startDeviceTabsReport(), [])
  return null
}
