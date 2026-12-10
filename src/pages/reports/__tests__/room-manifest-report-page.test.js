import React from "react";
import { screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import RoomManifestReportPage from "../room-manifest-report-page";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getRoomManifestReport: jest.fn(() => () => Promise.resolve()),
  exportRoomManifestReport: jest.fn(() => () => {})
}));

describe("RoomManifestReportPage", () => {
  it("shows one table per day with a column per speaker of the largest session", () => {
    renderWithRedux(
      <RoomManifestReportPage
        match={{ url: "/app/summits/1/reports/room_manifest_report" }}
      />,
      {
        initialState: {
          currentSummitState: {
            currentSummit: { id: 1, tracks: [], locations: [] }
          },
          roomManifestReportState: {
            events: [
              {
                id: 1,
                title: "Keynote",
                day: "Tuesday 13th",
                start_date: 1791903600,
                speakers: [
                  { first_name: "Ann", last_name: "Lee" },
                  { first_name: "Bo", last_name: "Kim" }
                ]
              },
              {
                id: 2,
                title: "Panel",
                day: "Wednesday 14th",
                start_date: 1791988200,
                speakers: []
              }
            ],
            speakerTotal: 2,
            term: "",
            trackIds: [],
            roomIds: [],
            order: "start_date",
            orderDir: 1,
            totalCount: 2
          }
        }
      }
    );

    expect(screen.getAllByRole("table")).toHaveLength(2);
    const tuesday = screen.getByText("Tuesday 13th").parentElement;
    const wednesday = screen.getByText("Wednesday 14th").parentElement;
    expect(within(tuesday).getByText("Keynote")).toBeInTheDocument();
    expect(within(tuesday).queryByText("Panel")).not.toBeInTheDocument();
    expect(within(wednesday).getByText("Panel")).toBeInTheDocument();
    expect(
      within(tuesday).getAllByText("reports.columns.speaker")
    ).toHaveLength(2);
    expect(within(tuesday).getByText("Bo Kim")).toBeInTheDocument();
  });
});
