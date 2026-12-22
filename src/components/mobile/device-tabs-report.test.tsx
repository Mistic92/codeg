import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  acpReportDeviceTabs: vi.fn<
    (clientId: string, conversationIds: number[]) => Promise<void>
  >(async () => {}),
}))
vi.mock("@/lib/api", () => api)

import { useTabStore, type TabItem } from "@/stores/tab-store"

import { REPORT_EVERY_MS, startDeviceTabsReport } from "./device-tabs-report"

let stop: (() => void) | null = null

function setTabs(...conversationIds: (number | null)[]) {
  useTabStore.setState({
    tabs: conversationIds.map(
      (conversationId, i) => ({ id: `tab-${i}`, conversationId }) as TabItem
    ),
  })
}

const reports = () => api.acpReportDeviceTabs.mock.calls.map((c) => c[1])
const clients = () => api.acpReportDeviceTabs.mock.calls.map((c) => c[0])

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  api.acpReportDeviceTabs.mockClear()
  setTabs()
})

afterEach(() => {
  stop?.()
  stop = null
  setTabs()
  vi.useRealTimers()
})

describe("startDeviceTabsReport", () => {
  it("reports a conversation as soon as it opens or closes", () => {
    stop = startDeviceTabsReport()
    expect(reports()).toEqual([])
    setTabs(7)
    setTabs(7, 3)
    setTabs(3)
    setTabs()
    expect(reports()).toEqual([[7], [3, 7], [3], []])
  })

  it("leaves out drafts, and stays quiet when no conversation changed", () => {
    setTabs(7)
    stop = startDeviceTabsReport()
    setTabs(7, null)
    expect(reports()).toEqual([[7]])
  })

  it("repeats the list on a timer and survives a failed report", async () => {
    api.acpReportDeviceTabs.mockRejectedValueOnce(new Error("offline"))
    setTabs(7)
    stop = startDeviceTabsReport()
    await vi.advanceTimersByTimeAsync(REPORT_EVERY_MS)
    expect(reports()).toEqual([[7], [7]])
  })

  it("keeps its id over a reload", () => {
    setTabs(7)
    startDeviceTabsReport()()
    stop = startDeviceTabsReport()
    expect(clients()).toHaveLength(2)
    expect(clients()[0]).toBe(clients()[1])
  })

  it("stops with the page", async () => {
    setTabs(7)
    startDeviceTabsReport()()
    setTabs(8)
    await vi.advanceTimersByTimeAsync(REPORT_EVERY_MS)
    expect(reports()).toEqual([[7]])
  })
})
