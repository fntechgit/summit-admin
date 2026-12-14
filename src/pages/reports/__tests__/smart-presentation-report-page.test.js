import React from "react";
import { act, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import SmartPresentationReportPage from "../smart-presentation-report-page";
import {
  getSmartPresentationReport,
  getSmartPresentationTrackCounts
} from "../../../actions/report-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getSmartPresentationReport: jest.fn(() => () => Promise.resolve()),
  getSmartPresentationTrackCounts: jest.fn(() => () => Promise.resolve()),
  exportSmartPresentationReport: jest.fn(() => () => {})
}));

const initialState = (overrides = {}) => ({
  currentSummitState: {
    currentSummit: { id: 1, time_zone_id: "UTC", tracks: [] }
  },
  smartPresentationReportState: {
    events: [],
    term: "",
    trackIds: [],
    published: "",
    status: "",
    columns: ["track"],
    order: "id",
    orderDir: 1,
    currentPage: 1,
    perPage: 10,
    totalCount: 0,
    trackCounts: {},
    ...overrides
  }
});

describe("SmartPresentationReportPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads the track counts only after the list, as both use the global loading flag", async () => {
    let finishList;
    getSmartPresentationReport.mockImplementationOnce(
      () => () =>
        new Promise((resolve) => {
          finishList = resolve;
        })
    );

    renderWithRedux(
      <SmartPresentationReportPage
        match={{ url: "/app/summits/1/reports/presentation_report" }}
      />,
      { initialState: initialState() }
    );

    expect(getSmartPresentationReport).toHaveBeenCalledTimes(1);
    expect(getSmartPresentationTrackCounts).not.toHaveBeenCalled();
    await act(async () => finishList());
    expect(getSmartPresentationTrackCounts).toHaveBeenCalledTimes(1);
  });

  it("shows the chosen columns and the presentations per track", () => {
    renderWithRedux(
      <SmartPresentationReportPage
        match={{ url: "/app/summits/1/reports/presentation_report" }}
      />,
      {
        initialState: {
          currentSummitState: {
            currentSummit: {
              id: 1,
              time_zone_id: "UTC",
              tracks: [
                { id: 5, name: "Cloud" },
                { id: 6, name: "AI" },
                { id: 7, name: "Empty" }
              ]
            }
          },
          smartPresentationReportState: {
            events: [
              {
                id: 1,
                title: "Keynote",
                track: { name: "Cloud" },
                to_record: true
              }
            ],
            term: "",
            trackIds: [],
            published: "",
            status: "",
            columns: ["track", "to_record"],
            order: "id",
            orderDir: 1,
            currentPage: 1,
            perPage: 10,
            totalCount: 1,
            trackCounts: { 5: 3, 6: 1 }
          }
        }
      }
    );

    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("reports.columns.track");
    expect(table).toHaveTextContent("reports.columns.to_record");
    expect(table).not.toHaveTextContent("reports.columns.abstract");
    expect(table).toHaveTextContent("Keynote");
    expect(table).toHaveTextContent("Yes");
    expect(screen.getByText("Cloud: 3")).toBeInTheDocument();
    expect(screen.getByText("AI: 1")).toBeInTheDocument();
    expect(screen.queryByText(/Empty:/)).not.toBeInTheDocument();
  });
});
