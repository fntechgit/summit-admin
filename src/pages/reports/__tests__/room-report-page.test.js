import React from "react";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import RoomReportPage from "../room-report-page";
import { getMembersForEventCSV } from "../../../actions/member-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getRoomReport: jest.fn(() => () => Promise.resolve()),
  exportRoomReport: jest.fn(() => () => {})
}));

jest.mock("../../../actions/member-actions", () => ({
  getMembersForEventCSV: jest.fn(() => () => {})
}));

const keynote = {
  id: 1,
  title: "Keynote",
  day: "Tuesday 13th",
  start_date: 1791903600,
  scheduled: 12,
  attendance_count: 30
};
const panel = {
  id: 2,
  title: "Panel",
  day: "Wednesday 14th",
  start_date: 1791988200,
  scheduled: 4,
  attendance_count: 7
};

describe("RoomReportPage", () => {
  it("shows one table per day and downloads the attendee list of the clicked event", async () => {
    renderWithRedux(
      <RoomReportPage
        match={{ url: "/app/summits/1/reports/room_metrics_report" }}
      />,
      {
        initialState: {
          currentSummitState: {
            currentSummit: { id: 1, tracks: [], locations: [], event_types: [] }
          },
          roomReportState: {
            events: [keynote, panel],
            term: "",
            trackIds: [],
            roomIds: [],
            typeIds: [],
            order: "start_date",
            orderDir: 1
          }
        }
      }
    );

    expect(screen.getAllByRole("table")).toHaveLength(2);
    const wednesday = screen.getByText("Wednesday 14th").parentElement;
    expect(within(wednesday).getByText("Panel")).toBeInTheDocument();
    expect(within(wednesday).queryByText("Keynote")).not.toBeInTheDocument();

    await userEvent.click(
      within(wednesday).getByRole("button", {
        name: "reports.download_attendees"
      })
    );

    expect(getMembersForEventCSV).toHaveBeenCalledWith(panel);
  });
});
